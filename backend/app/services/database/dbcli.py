import argparse
import json
import os
import sys
import time
from pathlib import Path

USAGE = """./formchem db create TITLE [--path FILE.fcdb]
./formchem db info DB
./formchem db import DB FILE [--format FMT] [--mode new|append|merge] [--key structure|FIELD] [--dry-run] [--errors report.csv]
./formchem db search DB (--substructure SMILES | --similarity SMILES [--threshold T] | --exact SMILES | --formula F | --query JSON) [--show N]
./formchem db export DB OUT [--format sdf|smiles|csv] [--hitlist ID] [--fields a,b] [--v3000] [--inchi]"""
SHOWN = 20


def _path(p: str) -> str:
    q = Path(p).expanduser()
    if not q.is_absolute():
        q = Path(os.environ.get("FORMCHEM_CALLER_DIR") or os.getcwd()) / q
    return str(q)


def _open(path: str):
    from app.services.database import info
    return info.open_database(_path(path))


def _close(db) -> None:
    from app.services.database import info
    info.close_database(db.handle)


def create(title: str, path: str | None = None) -> dict:
    from app.services.database import info
    db = info.create_database(title, _path(path) if path else None)
    try:
        return info.describe(db)
    finally:
        _close(db)


def describe(path: str) -> dict:
    from app.services.database import info
    db = _open(path)
    try:
        return info.describe(db)
    finally:
        _close(db)


def import_file(path: str, source: str, fmt: str | None = None, mode: str = "new", key: str | None = None, dry_run: bool = False,
                progress=None) -> dict:
    from app.services.database import imports
    db = _open(path)
    try:
        job = imports.start(db, _path(source), fmt, mode, key, None, dry_run, actor="import")
        while True:
            found = imports.wait(job["job"], 1.0)
            if progress is not None:
                progress(found)
            if found["state"] != "running":
                return found
    except KeyboardInterrupt:
        imports.cancel(job["job"])
        return imports.wait(job["job"], 30)
    finally:
        _close(db)


def _query(args) -> dict:
    if args.query:
        try:
            found = json.loads(args.query)
        except ValueError as exc:
            raise ValueError(f"--query is not JSON: {exc}")
        return found
    if args.substructure:
        return {"kind": "substructure", "structure": {"smiles": args.substructure}}
    if args.similarity:
        return {"kind": "similarity", "structure": {"smiles": args.similarity}, "threshold": args.threshold}
    if args.exact:
        return {"kind": "exact", "structure": {"smiles": args.exact}}
    if args.formula:
        return {"kind": "formula", "formula": args.formula, "mode": "contains"}
    raise ValueError("give a query: --substructure, --similarity, --exact, --formula or --query")


def search(path: str, query: dict, show: int = SHOWN) -> dict:
    from app.services.database import records
    from app.services.database import search as searching
    db = _open(path)
    try:
        result = searching.run(db, query, actor="person")
        rows = records.page(db, hitlist=result["id"], limit=max(1, min(show, records.MAX_LIMIT)))["rows"] if show else []
        return {**result, "rows": rows}
    finally:
        _close(db)


def export(path: str, out: str, fmt: str | None = None, hitlist: int | None = None, fields: list[str] | None = None, v3000: bool = False,
           structure_as: str = "smiles") -> dict:
    from app.services.database import exports
    target = _path(out)
    kind = fmt or {".sdf": "sdf", ".sd": "sdf", ".smi": "smiles", ".smiles": "smiles", ".csv": "csv"}.get(Path(target).suffix.lower(), "sdf")
    db = _open(path)
    try:
        return exports.export(db, kind, target, hitlist, None, fields, v3000, structure_as)
    finally:
        _close(db)


def add_parser(sub) -> argparse.ArgumentParser:
    d = sub.add_parser("db", usage=USAGE, help="structure databases (.fcdb): create, info, import, search, export")
    dsub = d.add_subparsers(dest="db_command", required=True)
    c = dsub.add_parser("create", usage=USAGE.splitlines()[0])
    c.add_argument("title")
    c.add_argument("--path", help="where the .fcdb file goes (default: the Databases folder)")
    i = dsub.add_parser("info", usage=USAGE.splitlines()[1])
    i.add_argument("db")
    m = dsub.add_parser("import", usage=USAGE.splitlines()[2])
    m.add_argument("db")
    m.add_argument("file")
    m.add_argument("--format", help="sdf, rdf, smiles, csv, tsv, fchem, molfile or inchi when the extension does not say it")
    m.add_argument("--mode", choices=("new", "append", "merge"), default="new")
    m.add_argument("--key", help="merge key: structure (the duplicate rules) or a field name")
    m.add_argument("--dry-run", action="store_true", help="count what would be added, updated and failed without writing")
    m.add_argument("--errors", metavar="FILE", help="write every failed record (record number, reason) to this CSV file")
    s = dsub.add_parser("search", usage=USAGE.splitlines()[3])
    s.add_argument("db")
    s.add_argument("--substructure", metavar="SMILES")
    s.add_argument("--similarity", metavar="SMILES")
    s.add_argument("--threshold", type=float, default=0.7)
    s.add_argument("--exact", metavar="SMILES")
    s.add_argument("--formula", metavar="F", help="element counts or ranges, such as C6-8N1")
    s.add_argument("--query", metavar="JSON", help="a query node as in docs/DATABASE.md")
    s.add_argument("--show", type=int, default=SHOWN, help="how many hits to print (default 20)")
    e = dsub.add_parser("export", usage=USAGE.splitlines()[4])
    e.add_argument("db")
    e.add_argument("out")
    e.add_argument("--format", choices=("sdf", "smiles", "csv"))
    e.add_argument("--hitlist", type=int)
    e.add_argument("--fields", help="comma-separated field names (default: every scalar field)")
    e.add_argument("--v3000", action="store_true")
    e.add_argument("--inchi", action="store_true", help="CSV structures as InChI instead of SMILES")
    for p in (c, i, m, s, e):
        p.add_argument("--json", action="store_true", help="print the result as JSON")
    return d


def _print_info(found: dict) -> None:
    print(f"{found['title']}: {found['count']:,} records, {found['entries']:,} notebook entries" + (" (read-only)" if found["readonly"] else ""))
    print(f"  file   {found['path']}")
    rules = found["rules"]
    print(f"  rules  stereo {rules['stereo']}, salts {rules['salts']}, on duplicate {rules['on_duplicate']}")
    for f in found["fields"]:
        extra = f" ({f['unit']})" if f.get("unit") else ""
        method = f", {f['method']}" if f.get("method") else ""
        print(f"  field  {f['name']:<20} {f['type']:<11} {f['label']}{extra}{method}")


def _errors_csv(target: str, report: list[dict]) -> None:
    import csv
    with open(_path(target), "w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["record", "reason"])
        for r in report:
            w.writerow([r["record"], r["reason"]])


def run(args) -> int:
    from app.services.database.store import DatabaseError
    as_json = getattr(args, "json", False)
    try:
        if args.db_command == "create":
            found = create(args.title, args.path)
            print(json.dumps(found, indent=2) if as_json else f"created {found['path']}")
            return 0
        if args.db_command == "info":
            found = describe(args.db)
            if as_json:
                print(json.dumps(found, indent=2))
            else:
                _print_info(found)
            return 0
        if args.db_command == "import":
            started = time.perf_counter()

            def progress(job: dict) -> None:
                if not as_json and sys.stderr.isatty() and job.get("total"):
                    print(f"\r  {job['read']:,} of {job['total']:,} records", end="", file=sys.stderr)

            job = import_file(args.db, args.file, args.format, args.mode, args.key, args.dry_run, progress)
            if not as_json and sys.stderr.isatty():
                print(file=sys.stderr)
            if args.errors:
                _errors_csv(args.errors, job["report"])
            if as_json:
                print(json.dumps(job, indent=2))
            else:
                verb = "would add" if job["dry_run"] else "added"
                print(f"{job['state']}: read {job['read']:,}, {verb} {job['added']:,}, updated {job['updated']:,}, failed {job['failed']:,}"
                      f" in {time.perf_counter() - started:.1f} s")
                for r in job["report"][:SHOWN]:
                    print(f"  record {r['record']}: {r['reason']}")
                if len(job["report"]) > SHOWN and not args.errors:
                    print(f"  ... {len(job['report']) - SHOWN} more; give --errors FILE to list them all")
                for r in job["notes"][:SHOWN]:
                    print(f"  record {r['record']}: {r['reason']}" if r["record"] else f"  {r['reason']}")
                if len(job["notes"]) > SHOWN:
                    print(f"  ... {len(job['notes']) - SHOWN} more notes; give --json to list them all")
                if job.get("error"):
                    print(f"  {job['error']}", file=sys.stderr)
            return 0 if job["state"] == "done" else 1
        if args.db_command == "search":
            found = search(args.db, _query(args), args.show)
            if as_json:
                print(json.dumps(found, indent=2))
            else:
                print(f"{found['name']}: {found['count']:,} hits in {found.get('took_ms', 0):,.0f} ms (hit list {found['id']})")
                for r in found["rows"]:
                    score = f"  {r['score']:.3f}" if r.get("score") is not None else ""
                    print(f"  {r['number']:>7}-{r['batch']}  {r['uid']}  {r['formula']:<14} {r['smiles']}{score}")
            return 0
        found = export(args.db, args.out, args.format, args.hitlist, args.fields.split(",") if args.fields else None, args.v3000,
                       "inchi" if args.inchi else "smiles")
        print(json.dumps(found, indent=2) if as_json else f"wrote {found['written']:,} records to {found['path']}" +
              (f"; {found['skipped']:,} skipped" if found["skipped"] else ""))
        return 0
    except (DatabaseError, ValueError) as exc:
        print(f"formchem db {args.db_command}: {exc}", file=sys.stderr)
        return 2
    except ImportError as exc:
        print(f"formchem db {args.db_command}: this FormChem has no database search yet ({exc})", file=sys.stderr)
        return 2


def main(argv: list[str] | None = None) -> int:
    top = argparse.ArgumentParser(prog="./formchem")
    add_parser(top.add_subparsers(dest="command", required=True))
    args = top.parse_args(["db", *(sys.argv[1:] if argv is None else argv)])
    return run(args)


if __name__ == "__main__":
    sys.exit(main())

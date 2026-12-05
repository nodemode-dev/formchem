import argparse
import os
import signal
import sys
from pathlib import Path

USAGE = """./formchem convert IN OUT [--from FMT] [--to FMT] [--standardise [STEPS]] [--errors report.csv] [--jobs N] [--v3000]
./formchem batch DIR --to FMT [--out DIR] [--jobs N] [--standardise [STEPS]] [--recursive] [--errors report.csv]
./formchem descriptors IN --csv OUT [--props LIST] [--standardise [STEPS]] [--jobs N] [--errors report.csv]
./formchem render IN --out DIR [--format svg|png] [--size W[xH]] [--transparent] [--standardise [STEPS]] [--jobs N]
./formchem convert --formats | --steps        ./formchem descriptors --list
./formchem db create|info|import|search|export ...   (./formchem db --help)
./formchem edit-live ID | --object FILE [--from APP]"""
SHOWN = 20


def _path(p: str) -> str:
    if p == "-":
        return p
    q = Path(p).expanduser()
    if not q.is_absolute():
        q = Path(os.environ.get("FORMCHEM_CALLER_DIR") or os.getcwd()) / q
    return str(q)


def _jobs(v: str) -> int:
    try:
        n = int(v)
    except ValueError:
        raise argparse.ArgumentTypeError("jobs must be a whole number (0 means one per CPU)")
    if n < 0:
        raise argparse.ArgumentTypeError("jobs must be 0 or more")
    return n or (os.cpu_count() or 1)


def _common(p: argparse.ArgumentParser) -> None:
    p.add_argument("--from", dest="source", metavar="FMT", help="input format when the extension does not say it")
    p.add_argument("--standardise", "--standardize", dest="steps", nargs="?", const="default", metavar="STEPS",
                   help="standardise each record first: default, all, or steps such as salts,neutralise,tautomer (see convert --steps)")
    p.add_argument("--errors", metavar="FILE", help="write every failed record (record number, name, error) to this CSV file")
    p.add_argument("--jobs", type=_jobs, default=1, metavar="N", help="worker processes for large inputs (0: one per CPU)")
    p.add_argument("-q", "--quiet", action="store_true", help="print nothing but errors")


def parser() -> argparse.ArgumentParser:
    top = argparse.ArgumentParser(prog="./formchem", usage=USAGE, description="FormChem's chemistry from a terminal, without the window or the engine server.")
    sub = top.add_subparsers(dest="command", required=True)
    c = sub.add_parser("convert", usage=USAGE.splitlines()[0], help="convert one structure file to another format")
    c.add_argument("input", nargs="?")
    c.add_argument("output", nargs="?", help="the output file, or - for the terminal")
    c.add_argument("--to", metavar="FMT", help="output format when the extension does not say it")
    c.add_argument("--v3000", action="store_true", help="write molfiles and SD files as V3000")
    c.add_argument("--formats", action="store_true", help="list the formats")
    c.add_argument("--steps", dest="list_steps", action="store_true", help="list the standardise steps")
    _common(c)
    b = sub.add_parser("batch", usage=USAGE.splitlines()[1], help="convert every structure file in a folder")
    b.add_argument("folder")
    b.add_argument("--to", metavar="FMT", required=True)
    b.add_argument("--out", metavar="DIR", help="where the converted files go (default: DIR/converted)")
    b.add_argument("--recursive", action="store_true", help="also convert files in subfolders")
    b.add_argument("--v3000", action="store_true")
    _common(b)
    d = sub.add_parser("descriptors", usage=USAGE.splitlines()[2], help="calculated properties of every record as CSV")
    d.add_argument("input", nargs="?")
    d.add_argument("--csv", metavar="OUT", help="the CSV file, or - for the terminal")
    d.add_argument("--props", metavar="LIST", help="comma-separated columns (default: every 0.6.0 property; all adds InChI, InChIKey and rule counts)")
    d.add_argument("--list", action="store_true", help="list the columns with their methods")
    _common(d)
    r = sub.add_parser("render", usage=USAGE.splitlines()[3], help="one image per record in a folder")
    r.add_argument("input")
    r.add_argument("--out", metavar="DIR", required=True)
    r.add_argument("--format", choices=("svg", "png"), default="svg")
    r.add_argument("--size", metavar="W[xH]", help="fit each drawing into this many pixels (default: the journal scale, 14.4 pt bonds; PNG at 300 dpi)")
    r.add_argument("--transparent", action="store_true", help="no white background")
    _common(r)
    e = sub.add_parser("edit-live", usage=USAGE.splitlines()[6], help="open a live structure from the shared library for editing")
    e.add_argument("id", nargs="?")
    e.add_argument("--object", metavar="FILE", help="a live structure object (JSON) saved by a sibling app")
    e.add_argument("--from", dest="sibling", metavar="APP", help="the sibling app asking, shown in the title bar")
    from app.services.database import dbcli
    dbcli.add_parser(sub)
    return top


def _say(quiet: bool, text: str) -> None:
    if not quiet:
        print(text, file=sys.stderr)


def _report(args, summaries: list, default: str | None = None) -> None:
    from app.services import batch
    rows = [r for s in summaries for r in s.rows]
    target = _path(args.errors) if args.errors else default
    if target and (rows or args.errors):
        batch.write_report(target, rows)
        _say(args.quiet, f"report: {target} ({len(rows)} rows)")
        return
    failed = [r for r in rows if r["status"] == "failed"]
    for r in failed[:SHOWN]:
        where = f"record {r['record']}" if r["record"] != "" else "file"
        print(f"  {r['file']} {where}" + (f" ({r['name']})" if r["name"] else "") + f": {r['message']}", file=sys.stderr)
    if len(failed) > SHOWN:
        print(f"  ... {len(failed) - SHOWN} more; give --errors FILE to list them all", file=sys.stderr)


def _line(s, verb: str) -> str:
    from app.services.chem import records
    rate = f", {s.records / s.seconds:,.0f} per second" if s.seconds > 0 and s.records > 99 else ""
    jobs = f" with {s.jobs} processes" if s.jobs > 1 else ""
    out = (f"{verb} {s.written:,} of {s.records:,} records from {records.NAMES.get(s.format_in, s.format_in)} to "
           f"{records.NAMES.get(s.format_out, s.format_out.upper())} in {s.seconds:.2f} s{jobs}{rate}")
    if s.failed:
        out += f"; {s.failed:,} failed"
    if s.changed:
        out += "; standardise changed " + ", ".join(f"{n:,} by {k}" for k, n in sorted(s.changed.items()))
    return out


def _steps(args) -> list[str]:
    from app.services.batch import BadArguments
    from app.services.chem import standardise
    if not args.steps:
        return []
    try:
        steps = standardise.parse_steps(args.steps)
    except ValueError as exc:
        raise BadArguments(str(exc))
    if not steps:
        raise BadArguments("--standardise chose no steps")
    return steps


def _list_formats() -> int:
    from app.services.batch import EXT
    from app.services.chem import records
    for f in sorted(set(records.READ) | set(records.WRITE)):
        mode = ("read" if f in records.READ else "    ") + (" write" if f in records.WRITE else "")
        exts = ", ".join(sorted(e for e, k in records.EXTENSIONS.items() if k == f)) or EXT.get(f, "")
        print(f"{f:<10} {mode:<11} {records.NAMES.get(f, f):<26} {exts}")
    print("\nAny input may also be gzip-compressed (.sdf.gz, .smi.gz).")
    return 0


def _list_steps() -> int:
    from app.services.chem import standardise
    for k, label, method in standardise.STEPS:
        print(f"{k:<11}{'*' if k in standardise.DEFAULT else ' '} {label}: {method}")
    print("\n* in the default set. Steps always run in this order. Examples: --standardise (the default set),"
          " --standardise all, --standardise default,tautomer,-strip_h")
    return 0


def _list_columns() -> int:
    from app.services import batch
    for k, label, unit, method in batch.descriptor_columns():
        print(f"{k:<24} {label + (f' ({unit})' if unit else ''):<34} {method}")
    print("\nrecord, name and smiles are always written. --props all adds every column above.")
    return 0


def run(args) -> int:
    if args.command == "db":
        from app.services.database import dbcli
        return dbcli.run(args)
    if args.command == "edit-live":
        from app.services.live_structures import edit_live
        return edit_live(_path(args.object) if args.object else (args.id or ""), args.sibling)
    from app.services import batch
    from app.services.chem import depict
    quiet = args.quiet
    steps = _steps(args)
    if args.command == "convert":
        if args.formats:
            return _list_formats()
        if args.list_steps:
            return _list_steps()
        if not args.input or not args.output:
            raise batch.BadArguments("give an input and an output file: ./formchem convert IN OUT")
        s = batch.convert_file(_path(args.input), _path(args.output),
                               batch.Options(args.to or "", args.source, steps, args.v3000, args.jobs))
        _say(quiet, _line(s, "converted"))
        if len(s.outputs) > 1:
            _say(quiet, f"wrote {len(s.outputs)} files: {s.outputs[0]} ... {s.outputs[-1]}")
        _report(args, [s])
        return 0 if s.written else 1
    if args.command == "batch":
        out = _path(args.out) if args.out else None
        target, _files = batch.batch_files(_path(args.folder), out, args.recursive)
        found = batch.batch(_path(args.folder), batch.Options(args.to, None, steps, args.v3000, args.jobs), out, args.recursive)
        if not found:
            raise batch.BadArguments(f"no structure files in {args.folder}")
        for s in found:
            _say(quiet, f"{Path(s.source).name} -> {s.target}: {s.written:,} of {s.records:,}" + (f", {s.failed:,} failed" if s.failed else ""))
        total = sum(s.written for s in found)
        _say(quiet, f"batch: {len(found)} files, {total:,} of {sum(s.records for s in found):,} records written to {target} "
                    f"({sum(s.seconds for s in found):.2f} s of work" + (f", {args.jobs} processes)" if args.jobs > 1 else ")"))
        _report(args, found, str(target / "formchem-batch-report.csv") if any(s.rows for s in found) else None)
        return 0 if total else 1
    if args.command == "descriptors":
        if args.list:
            return _list_columns()
        if not args.input or not args.csv:
            raise batch.BadArguments("give an input and --csv OUT: ./formchem descriptors IN --csv OUT")
        s = batch.descriptors_file(_path(args.input), _path(args.csv), batch.Options("csv", args.source, steps, jobs=args.jobs, keys=batch.parse_props(args.props)))
        _say(quiet, _line(s, "described"))
        _report(args, [s])
        return 0 if s.written else 1
    try:
        size = depict.parse_size(args.size)
    except ValueError as exc:
        raise batch.BadArguments(str(exc))
    s = batch.render_file(_path(args.input), _path(args.out), batch.Options(args.format, args.source, steps, jobs=args.jobs, size=size, transparent=args.transparent))
    _say(quiet, _line(s, "rendered") + f"; images in {_path(args.out)}")
    _report(args, [s])
    return 0 if s.written else 1


def main(argv: list[str] | None = None) -> int:
    if hasattr(signal, "SIGPIPE"):
        signal.signal(signal.SIGPIPE, signal.SIG_DFL)
    args = parser().parse_args(sys.argv[1:] if argv is None else argv)
    from app.services.batch import BadArguments
    try:
        return run(args)
    except BadArguments as exc:
        print(f"formchem {args.command}: {exc}", file=sys.stderr)
        return 2
    except KeyboardInterrupt:
        print(f"formchem {args.command}: stopped", file=sys.stderr)
        return 130


if __name__ == "__main__":
    sys.exit(main())

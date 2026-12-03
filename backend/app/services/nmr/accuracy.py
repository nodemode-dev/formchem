import json
import sys

from rdkit import Chem

from app.services.chem import convert
from app.services.nmr import METHOD, VERSION, predict
from app.services.nmr.reference import HOLDOUT, HOLDOUT_NOTE, NOTE, REFERENCE


def fragment(smiles: str) -> dict:
    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        raise ValueError(f"bad SMILES {smiles}")
    frag = convert.from_mol(mol)
    rename = {old: f"a{n:03d}" for n, old in enumerate(frag["atoms"])}
    frag["atoms"] = {rename[k]: {**a, "id": rename[k]} for k, a in frag["atoms"].items()}
    frag["bonds"] = {k: {**b, "a": rename[b["a"]], "b": rename[b["b"]]} for k, b in frag["bonds"].items()}
    frag["id"] = "fref"
    return frag


def _signal(result: dict, sid: str) -> dict:
    return next(s for s in result["signals"] if s["id"] == sid)


def _rows(entry: dict, nucleus: str, result: dict, key: str) -> list[dict]:
    rows = []
    for idx, expected in (entry.get(key) or {}).items():
        aid = f"a{idx:03d}"
        found = result["atoms"].get(aid)
        if found is None:
            rows.append({"molecule": entry["name"], "nucleus": nucleus, "atom": idx, "expected": expected, "predicted": None,
                         "error": None, "class": "missing", "confidence": "low"})
            continue
        sigs = [_signal(result, s) for s in found["signals"]]
        if isinstance(expected, list):
            pairs = zip(sorted(expected), sorted(found["shifts"]) if len(found["shifts"]) == len(expected) else [found["shift"]] * len(expected))
        else:
            pairs = [(expected, found["shift"])]
        for exp, got in pairs:
            rows.append({"molecule": entry["name"], "nucleus": nucleus, "atom": idx, "expected": exp, "predicted": got,
                         "error": round(got - exp, 2), "class": "exchangeable" if key == "x" else sigs[0]["class"],
                         "confidence": found["confidence"]})
    return rows


SETS = {"calibration": (REFERENCE, NOTE), "holdout": (HOLDOUT, HOLDOUT_NOTE)}


def evaluate(name: str = "calibration") -> dict:
    entries, note = SETS[name]
    rows: list[dict] = []
    for entry in entries:
        frag = fragment(entry["smiles"])
        for nucleus, keys in (("13C", ("c",)), ("1H", ("h", "x"))):
            result = predict.predict(frag, nucleus)
            for key in keys:
                rows.extend(_rows(entry, nucleus, result, key))

    def mae(selected: list[dict]) -> dict:
        errs = [abs(r["error"]) for r in selected if r["error"] is not None]
        return {"n": len(errs), "mae": round(sum(errs) / len(errs), 3) if errs else None, "max": round(max(errs), 2) if errs else None}

    summary: dict = {"set": name, "method": METHOD, "version": VERSION, "note": note, "molecules": len(entries)}
    for nucleus in ("1H", "13C"):
        mine = [r for r in rows if r["nucleus"] == nucleus and r["class"] != "exchangeable"]
        summary[nucleus] = {
            "overall": mae(mine),
            "classes": {c: mae([r for r in mine if r["class"] == c]) for c in sorted({r["class"] for r in mine})},
            "confidence": {c: mae([r for r in mine if r["confidence"] == c]) for c in ("high", "medium", "low")},
            "molecules": {e["name"]: mae([r for r in mine if r["molecule"] == e["name"]]) for e in entries},
            "worst": sorted((r for r in mine if r["error"] is not None), key=lambda r: -abs(r["error"]))[:10],
        }
    summary["exchangeable"] = mae([r for r in rows if r["class"] == "exchangeable"])
    summary["rows"] = rows
    return summary


def report(summary: dict) -> str:
    out = [f"{summary['method']} {summary['version']}, {summary['set']} set of {summary['molecules']} molecules", ""]
    for nucleus in ("1H", "13C"):
        part = summary[nucleus]
        out.append(f"{nucleus}: MAE {part['overall']['mae']} ppm over {part['overall']['n']} shifts (max {part['overall']['max']})")
        out.append("| Class | n | MAE | max |")
        out.append("| --- | --- | --- | --- |")
        for name, m in part["classes"].items():
            out.append(f"| {name} | {m['n']} | {m['mae']} | {m['max']} |")
        out.append("")
        out.append("| Confidence | n | MAE |")
        out.append("| --- | --- | --- |")
        for name, m in part["confidence"].items():
            out.append(f"| {name} | {m['n']} | {m['mae']} |")
        out.append("")
        out.append("Largest errors: " + "; ".join(f"{r['molecule']} {r['atom']} {r['expected']} vs {r['predicted']}" for r in part["worst"]))
        out.append("")
    ex = summary["exchangeable"]
    out.append(f"Exchangeable 1H (reported apart): MAE {ex['mae']} ppm over {ex['n']}")
    return "\n".join(out)


def main(argv: list[str]) -> int:
    names = [n for n in SETS if f"--{n}" in argv] or list(SETS)
    for name in names:
        summary = evaluate(name)
        if "--json" in argv:
            print(json.dumps({k: v for k, v in summary.items() if k != "rows" or "--rows" in argv}, indent=1))
            continue
        print(report(summary))
        if "--molecules" in argv:
            for nucleus in ("1H", "13C"):
                print(nucleus, ", ".join(f"{k} {v['mae']}" for k, v in summary[nucleus]["molecules"].items()))
        print()
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

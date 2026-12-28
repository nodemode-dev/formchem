import csv
import html
import json
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
SRC = REPO / "frontend" / "src"
I18N = SRC / "i18n"
KEYS = I18N / "keys"
LOCALES = I18N / "locales"
REVIEW = "part99"
SKIP = {"i18n", "data", "dock", "chem", "engine"}
USAGE = """usage: ./formchem i18n check | scan [--write] | export LANG FILE.csv | import LANG FILE.csv
  check    every English string has a translation in every language, and no string in the code is missing from the keys
  scan     list strings in the code that are not in the keys yet; --write adds them as the next keys part
  export   a language's strings as CSV for a native reviewer (english, current, corrected, note)
  import   the reviewer's corrected column back in, as keys/part99.json and locales/LANG/part99.json"""

NOT_TEXT = {
    "), s.getPropertyValue(", ": still ? '' :",
    "Separator", "Services", "Quit", "Minimize", "Maximize", "Fullscreen", "Plus",
    "Antigravity", "Grok", "Grok Build", "OpenCode", "Ollama", "Termux", "Claude Code, Codex, OpenCode, Grok Build, Cursor, Antigravity",
    "North", "South", "East", "West", "FORM-DARK", "Apache License 2.0", "Apache-2.0", "Copyright 2026 NodeAgentc, Inc. ·",
    "Copyright 2026 NodeAgentc, Inc. Apache-2.0", "by nodemode.ai", "FormChem",
    "{0} Copyright 2026 NodeAgentc, Inc. · {1}", "Cmd", "CmdOrCtrl+Q", "in",
    "web {0}", "no {0}", "image/svg+xml, {0}", "HTTP {0}", "claude mcp add --transport http formchem {0}",
    "IEND", "IHDR", "Software", "Software\\0FormChem", "/Subtype /application#2Fx-formchem+json", "font-weight:400 700",
    "duplicate command: {0}", "missing element: {0}", "no fragment {0}", "no atom {0}", "unhandled: {0}", "(none given)",
    "SMILES: {0}", "occ {0}", "if R{0} then R{1}",
    "FormChem {0}", "FormChem {0}{1}", "FormChem {0} {1} {2}{3}", "Claude Code {0} {1} {2}{3}", "(desktop app)",
    "Engine {0} · Python {1} · {2}", "RDKit {0} · Indigo {1}", "{0} {1} · Python {2} · RDKit {3} · Indigo {4}",
    "OS {0}", "Browser {0}", "Language {0}", "Theme {0} · accent {1} · density {2}", "{0}\\n\\nSession errors:\\n{1}",
    'claude mcp add --transport http formchem {0} --header "Authorization: Bearer {1}"', "(prefers-reduced-motion: reduce)", "(pointer: coarse)", "(min-width: 0px)", "{0} ms",
    "The engine sent no drawing to render.", "The drawing has no page to render.",
    "The drawing {0} is not the one shown in the FormChem window, so it has no selection there. Give ids, or scope page.",
    "Nothing is selected in the FormChem window. Ask the person to select what to render, or give ids.",
    "The window could not draw it: {0}.", "Drew {0} object{1} as SVG in the window.", "Drew {0} object{1} as a {2} x {3} PNG in the window.",
    "The window could not make the PNG: {0}.", "Give doc, the drawing to show.", "The window could not open the drawing {0}: {1}.",
    "The drawing {0} was already open in the window.", "Opened the drawing {0} in the window.", "{0} object{1} selected.",
    "CSV", "JCAMP-DX", "MICROMETERS", "HZ", "systematic parser", "rule-based namer, round-trip checked",
    "Named", '{0} "{1}" ({2}, {3}, {4} confidence, {5} {6})', "{0}, {1} confidence, {2} {3}",
    'Inserted "{0}" as {1} ({2}) into "{3}" ({4}) as one undo step',
    "Added predicted {0} NMR spectrum {1} for {2} ({3}, {4} MHz).", "Note: {0}", "Refreshed {0} ({1}).\\n{2}", "{0} was already up to date.",
    "Integrated {0} to {1}", "Nothing to integrate in that range", "Linked {0} to {1} atoms of {2}", "It was not linked", "Unlinked {0}",
    "Y axis: {0}", "Exported the spectrum to {0}", "Exported the spectrum as {0}", "Opened {0}",
    'Inserted {0} spectrum object{1} from {2} into "{3}" ({4}), one undo step',
    "MDL Molfile", "SD File", "XYZ", "PDB (.pdb)", "XYZ (.xyz)", "MMFF94s", "A:ATP:301", "Molecule",
    "xMidYMid meet", "VEC3", "SCALAR", "3dmol/build/3Dmol.es6-min.js", "Arrives in",
    "HOH", "WAT", "DOD", "TIP", "TIP3", "SOL",
    "{0} kcal/mol", "{0} kcal/mol, {1}", "{0} → {1} kcal/mol", "{0}°  {1} kcal/mol",
    "Saved the original {0} file to {1}", "Saved {0} conformer{1} as {2} to {3}", "Cancelled", "those atoms are not in the 3D View",
    "uid", "NFKD", "BUTTON", "thead th", "tr:last-child input", "Entry {0} {1}.{2}", "RDKit {0}", "SHA-256 {0}", "{0} g/mol",
    "Crippen.MolLogP, Wildman and Crippen 1999 atom contributions", "Crippen.MolMR, Wildman and Crippen 1999 atom contributions",
    "rdMolDescriptors.CalcTPSA, Ertl 2000 fragment contributions", "rdMolDescriptors.CalcNumLipinskiHBD (N-H and O-H)",
    "rdMolDescriptors.CalcNumLipinskiHBA (every N and O)", "rdMolDescriptors.CalcNumRings (smallest set of smallest rings)",
    "Chem.GetFormalCharge", "ordinary least squares, R squared = 1 - SSres / SStot", "Sturges bins, k = ceil(log2 n) + 1, at most 60",
    "database view already registered: {0}", "database sidebar section already registered: {0}", "database toolbar item already registered: {0}",
    "HELM", "FormChem HELM", "PEPTIDE1{G.G}$$$$V2.0", "CREST", "GFN2-xTB", "GFN-FF", "PATCH", "Picture.png", "Picture.svg",
    "Wrote", "Could not read the HELM at character {0}: {1}", "Opened live structure {0} rev {1} as drawing {2}", "{0}, {1}; masses: {2}",
    'Inserted {0} (average mass {1}, monoisotopic {2}; {3}) from HELM into "{4}" ({5}) as one undo step',
    "{0} {1} at {2}", "{0}. {1} Eh", "+{0} kcal/mol, {1}%",
    "page {0} of {1}", "{0}: now on page {1} of {2} ({3})", "Attached {0}; new atoms {1}", "select one atom in each of two structures first",
    "degrees must be a number from {0} to {1}", "bond must name a bond in the active drawing", "size must be a whole number from 3 to 8",
    "id must be a template id", "the template is empty", "atom must name an atom in the active drawing", "Saved a {0} x {1} PNG to {2}",
    "The window shows {0}, not {1}.", "{0} is not a structure or a 3D object.", "The 3D View could not draw the picture.",
    "The 3D View has nothing to show: the structure needs 3D coordinates (build_3d) or WebGL is unavailable.",
    "Drew the 3D View as a {0} x {1} PNG in the window.", 'Inserted glassware {0} ({1}) into "{2}" ({3}) as one undo step',
    "1CRN", '[{"kind": "dihedral", "atoms": ["a1", "a2", "a3", "a4"], "value": 60}]', "FormChem\\0", "IDAT", "JFIF", "TIFF", "JPEG", "WebP",
    "DIV", "BR", "Minus", "Equal", "Digit0", "0 {0}px", "0 6px", "WEBGL_lose_context", "CA", "PRT", "DS{0}", "RMSD", "kcal/mol, {0}, {1}",
    "[M+NH4]+", "[M+Cl]-", "[M+HCOO]-", "DEPT-135", "br s", "($1 MHz, {0},", ", br", "CDCl3", "CHCl3", "DMSO-d6", "DMSO-d5", "CD3OD",
    "CD2HOD", "HOD", "CD3CN", "CD2HCN", "CD2Cl2", "CDHCl2", "HDO", "J mol⁻¹ K⁻¹", "C mol⁻¹", "Pa", "CODATA 2022", "IUPAC", "IUPAC (1 bar)",
    "CH3", "{0} (g/mL)", ",\\n\\r]/.test(s) ? `", "protecting group", "amino acid residue",
}
KEYED_WHOLE = {
    "1 thing was lost or changed on import", "things were lost or changed on import", "opened with notes",
    "Scaled to", "bond length", "Bond", "Bond length now", "Copied as", "Pasted", "Exported", "files",
    "Nothing is selected, so every structure on the page is standardised together",
    "The selected structures are standardised together",
}
NOT_TEXT_RE = re.compile(
    r"((Shift|Mod|Alt|Ctrl|Cmd|Option)\+)+\S+|Key[A-Z]|X-[A-Za-z-]+|U\+[0-9A-Fa-f-]+"
    r"|[A-Z][a-z]+\|\d\|\d|[\w-]+\.(ttf|otf|woff2?)|((bold|italic) )+\d+px \"[^\"]+\"|\[(\"[^\"]*\"(, )?)+\]"
    r"|(\{\d+\}|[\s:,.%x]|p[tx]\b)+"
)
FILL_TEMPLATE = re.compile(r"\{[a-z]+\}")

TOKEN = re.compile(r"'((?:[^'\\\n]|\\.)*)'|\"((?:[^\"\\\n]|\\.)*)\"|`((?:[^`\\]|\\.)*)`")
EXPR = re.compile(r"\$\{((?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*)\}")
T_CALL = re.compile(r"\b[thx]\(\s*(?:'((?:[^'\\\n]|\\.)*)'|\"((?:[^\"\\\n]|\\.)*)\")\s*\)")


def languages() -> list[str]:
    return sorted(p.name for p in LOCALES.iterdir() if p.is_dir()) if LOCALES.is_dir() else []


def parts() -> list[str]:
    return sorted(p.stem for p in KEYS.glob("part*.json")) if KEYS.is_dir() else []


def keys_of(part: str) -> list[str]:
    return json.loads((KEYS / f"{part}.json").read_text(encoding="utf-8"))


def locale_of(lang: str, part: str) -> dict[str, str]:
    f = LOCALES / lang / f"{part}.json"
    return json.loads(f.read_text(encoding="utf-8")) if f.is_file() else {}


def keep(s: str, called: bool = False) -> str | None:
    s = s.strip()
    if len(s) < 2 or len(s) > 400 or not re.search(r"[A-Za-z]{2}", s):
        return None
    if s in NOT_TEXT or s in KEYED_WHOLE or NOT_TEXT_RE.fullmatch(s) or FILL_TEMPLATE.search(s):
        return None
    if called and re.fullmatch(r"[a-z]+", s):
        return s
    if re.search(r"(?:[{;=]|(?<!\{\d)\})\s*$|^[a-z0-9_.:/-]+$|^#|^\.|^--|^\$|https?://|^[a-z]+\(|=>|\bconst\b|\breturn\b|querySelector|\bfc-|\bnm-|\.json$|\.ts$|\.css$", s):
        return None
    if re.fullmatch(r"[A-Za-z]+[A-Z][a-z]+[A-Za-z]*", s) and " " not in s:
        return None
    if not re.match(r"^[\"'(\[]?[A-Z0-9]", s) and " " not in s:
        return None
    if re.search(r"[<>]|\$\{|''\}", s) or s.count("{") != s.count("}"):
        return None
    if re.search(r"rgba?\(|color-mix\(|:not\(|\[[a-z-]+(=[^\]]*)?\]|\b[a-z]+(-[a-z]+)*=\"|^\[[a-z_]+\]|^-?\d+(px|%)( -?\d+(px|%))*$", s):
        return None
    return s


def template_text(body: str) -> str:
    out, n = "", 0
    for p in re.split(r"(\$\{(?:[^{}]|\{[^{}]*\})*\})", body):
        if p.startswith("${"):
            out += "{%d}" % n
            n += 1
        else:
            out += p
    return out


def source_strings() -> list[str]:
    found: list[str] = []
    seen: set[str] = set()

    def push(s: str, called: bool = False) -> None:
        k = keep(s, called)
        if k and k not in seen:
            seen.add(k)
            found.append(k)

    def visit(text: str) -> None:
        for m in T_CALL.finditer(text):
            s = m.group(1) if m.group(1) is not None else m.group(2)
            push(s.replace("\\'", "'").replace('\\"', '"'), True)
        for m in TOKEN.finditer(text):
            s = m.group(1) if m.group(1) is not None else m.group(2)
            if s is not None:
                push(s.replace("\\'", "'").replace('\\"', '"'))
                continue
            body = m.group(3)
            for expr in EXPR.findall(body):
                visit(expr)
            if "<" in body:
                for seg in re.findall(r">([^<>]+)<", body):
                    seg = seg.strip()
                    if seg.startswith("${") and seg.endswith("}") and seg.count("${") == 1:
                        continue
                    push(html.unescape(template_text(seg)))
                for a in re.findall(r"(?:title|aria-label|placeholder|alt)=\"([^\"]+)\"", body):
                    push(html.unescape(template_text(a)))
            else:
                push(template_text(body))

    for f in sorted(SRC.rglob("*.ts")):
        if any(d in f.relative_to(SRC).parts for d in SKIP):
            continue
        visit(re.sub(r"^\s*import .*$", "", f.read_text(encoding="utf-8"), flags=re.M))
    return found


def known() -> set[str]:
    return {k for p in parts() for k in keys_of(p)}


def unkeyed() -> list[str]:
    have = known()
    return [s for s in source_strings() if s not in have]


def scan(write: bool) -> int:
    new = unkeyed()
    for s in new:
        print(s)
    print(f"\n{len(new)} strings in the code are not in the keys", file=sys.stderr)
    if write and new:
        nums = [int(p[4:]) for p in parts() if p[4:].isdigit() and p != REVIEW]
        name = f"part{(max(nums) if nums else 0) + 1:02d}"
        KEYS.mkdir(parents=True, exist_ok=True)
        (KEYS / f"{name}.json").write_text(json.dumps(new, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")
        print(f"written to frontend/src/i18n/keys/{name}.json; translate it into locales/<lang>/{name}.json for every language", file=sys.stderr)
    return 0


def check() -> int:
    problems = 0
    for lang in languages():
        gaps = []
        for p in parts():
            tr = locale_of(lang, p)
            gaps += [f"{p}:{i}" for i, en in enumerate(keys_of(p)) if not str(tr.get(str(i), "")).strip() and p != REVIEW]
        if gaps:
            problems += len(gaps)
            print(f"{lang}: {len(gaps)} missing ({', '.join(gaps[:8])}{' ...' if len(gaps) > 8 else ''})")
    new = unkeyed()
    if new:
        problems += len(new)
        print(f"{len(new)} strings in the code are not in the keys; run ./formchem i18n scan --write, then translate the new part")
        for s in new[:10]:
            print("  ", s[:80])
    print("i18n check passed" if not problems else f"i18n check failed: {problems} problems")
    return 1 if problems else 0


def effective(lang: str) -> dict[str, str]:
    out: dict[str, str] = {}
    for p in parts():
        tr = locale_of(lang, p)
        for i, en in enumerate(keys_of(p)):
            t = tr.get(str(i))
            if t:
                out[en] = t
    return out


def export(lang: str, path: str) -> int:
    eff = effective(lang)
    if not eff:
        print(f"No translations for {lang}. Languages: {', '.join(languages())}", file=sys.stderr)
        return 2
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["english", "current", "corrected", "note"])
        for en in sorted(eff, key=str.lower):
            w.writerow([en, eff[en], "", ""])
    print(f"{len(eff)} strings for {lang} written to {path}; fill the corrected column and run: ./formchem i18n import {lang} {path}")
    return 0


def load(lang: str, path: str) -> int:
    if lang not in languages():
        print(f"No language {lang}. Languages: {', '.join(languages())}", file=sys.stderr)
        return 2
    eff = effective(lang)
    with open(path, newline="", encoding="utf-8") as f:
        rows = [r for r in csv.DictReader(f) if (r.get("corrected") or "").strip()]
    kf = KEYS / f"{REVIEW}.json"
    keys = json.loads(kf.read_text(encoding="utf-8")) if kf.is_file() else []
    lf = LOCALES / lang / f"{REVIEW}.json"
    tr = json.loads(lf.read_text(encoding="utf-8")) if lf.is_file() else {}
    bad = []
    for r in rows:
        en, new = r["english"], r["corrected"].strip()
        if en not in eff and en not in known():
            bad.append(f"not an app string: {en[:60]}")
            continue
        missing = [p for p in sorted(set(re.findall(r"\{\d+\}", en))) if p not in new and not re.search(r"[A-Za-z]" + re.escape(p), en) and f"{{{p[1:-1]}:" not in new]
        if missing:
            bad.append(f"placeholder {', '.join(missing)} missing: {en[:60]}")
            continue
        if en not in keys:
            keys.append(en)
        tr[str(keys.index(en))] = new
    kf.write_text(json.dumps(keys, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")
    lf.write_text(json.dumps(tr, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{len(rows) - len(bad)} corrections saved for {lang}; rebuild the window (./formchem build) to use them")
    for b in bad:
        print("  skipped,", b)
    return 0


def main(argv: list[str]) -> int:
    if argv[:1] == ["check"] and len(argv) == 1:
        return check()
    if argv[:1] == ["scan"] and argv[1:] in ([], ["--write"]):
        return scan(argv[1:] == ["--write"])
    if len(argv) == 3 and argv[0] in ("export", "import"):
        return (export if argv[0] == "export" else load)(argv[1], argv[2])
    print(USAGE, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

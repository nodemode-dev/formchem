from app.services.three_d import ThreeDError, warning
from app.services.three_d.structure import Atom, Structure, element_of

MAX_ATOMS = 2_000_000


def _int(text: str, default: int = 0) -> int:
    try:
        return int(text.strip())
    except ValueError:
        return default


def _float(text: str, default: float | None = None) -> float | None:
    try:
        return float(text.strip())
    except ValueError:
        return default


def _charge(text: str) -> int:
    t = text.strip()
    if len(t) == 2 and t[0].isdigit() and t[1] in "+-":
        return int(t[0]) * (1 if t[1] == "+" else -1)
    if len(t) == 2 and t[1].isdigit() and t[0] in "+-":
        return int(t[1]) * (1 if t[0] == "+" else -1)
    return 0


def _atom(line: str, model: int) -> Atom | None:
    line = line.ljust(80)
    x, y, z = _float(line[30:38]), _float(line[38:46]), _float(line[46:54])
    if x is None or y is None or z is None:
        return None
    name = line[12:16]
    return Atom(serial=_int(line[6:11]), name=name.strip(), altloc=line[16].strip(), resname=line[17:20].strip() or "UNL",
                chain=line[21].strip(), resseq=_int(line[22:26]), icode=line[26].strip(), x=x, y=y, z=z,
                occupancy=_float(line[54:60], 1.0), bfactor=_float(line[60:66], 0.0), element=element_of(line[76:78], name),
                het=line.startswith("HETATM"), model=model, charge=_charge(line[78:80]))


def parse(text: str) -> Structure:
    st = Structure("pdb")
    model, saw_model, bad = 1, False, 0
    titles: list[str] = []
    names: dict[str, list[str]] = {}
    sheets: set[tuple[str, str]] = set()
    for raw in text.splitlines():
        rec = raw[:6]
        if rec in ("ATOM  ", "HETATM"):
            a = _atom(raw, model)
            if a is None:
                bad += 1
                continue
            st.atoms.append(a)
            if len(st.atoms) > MAX_ATOMS:
                raise ThreeDError(f"The file has more than {MAX_ATOMS} atoms.", 413)
        elif rec == "MODEL ":
            if saw_model:
                st.models += 1
            saw_model = True
            model = _int(raw[10:14], st.models) or st.models
        elif rec == "HEADER":
            st.id_code = raw[62:66].strip()
        elif rec == "TITLE ":
            titles.append(raw[10:80].strip())
        elif rec == "HETNAM":
            code = raw[11:14].strip()
            if code:
                names.setdefault(code, []).append(raw[15:70].strip())
        elif rec == "HELIX ":
            st.helices += 1
        elif rec == "SHEET ":
            sheets.add((raw[11:14].strip(), raw[7:10].strip()))
        elif rec == "CONECT":
            line = raw.ljust(31)
            src = _int(line[6:11], -1)
            if src < 0:
                continue
            for k in range(11, 31, 5):
                dst = _int(line[k:k + 5], -1)
                if dst > 0 and dst != src:
                    st.conect.setdefault(src, set()).add(dst)
                    st.conect.setdefault(dst, set()).add(src)
    st.title = " ".join(t for t in titles if t)
    st.het_names = {k: " ".join(v).replace("- ", "-").strip() for k, v in names.items()}
    st.sheets = len(sheets)
    if bad:
        st.warnings.append(warning("pdb_bad_lines", f"{bad} ATOM or HETATM line(s) had unreadable coordinates and were skipped."))
    if not st.atoms:
        raise ThreeDError("The PDB file has no ATOM or HETATM records.")
    return st

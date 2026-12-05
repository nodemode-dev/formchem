import math
import re

from app.services.three_d import ThreeDError, warning
from app.services.three_d.structure import Atom, Structure, element_of

NULLS = (".", "?")
ESD = re.compile(r"\(\d+\)$")


def tokens(text: str):
    lines = text.splitlines()
    i, n = 0, len(lines)
    while i < n:
        line = lines[i]
        if line.startswith(";"):
            buf = [line[1:]]
            i += 1
            while i < n and not lines[i].startswith(";"):
                buf.append(lines[i])
                i += 1
            i += 1
            yield "\n".join(buf).strip(), True
            continue
        pos, size = 0, len(line)
        while pos < size:
            ch = line[pos]
            if ch.isspace():
                pos += 1
                continue
            if ch == "#":
                break
            if ch in "'\"":
                end = pos + 1
                while end < size and not (line[end] == ch and (end + 1 == size or line[end + 1].isspace())):
                    end += 1
                yield line[pos + 1:end], True
                pos = end + 1
                continue
            end = pos
            while end < size and not line[end].isspace():
                end += 1
            yield line[pos:end], False
            pos = end
        i += 1


def read_blocks(text: str) -> tuple[str, dict[str, str], list[tuple[list[str], list[list[str]]]]]:
    name, items, loops = "", {}, []
    stream = tokens(text)
    pending: tuple[str, bool] | None = None

    def take():
        nonlocal pending
        if pending is not None:
            out, pending = pending, None
            return out
        return next(stream, None)

    while True:
        tok = take()
        if tok is None:
            break
        value, quoted = tok
        low = value.lower()
        if not quoted and low.startswith("data_"):
            if name:
                break
            name = value[5:]
        elif not quoted and low == "loop_":
            tags: list[str] = []
            rows: list[list[str]] = []
            row: list[str] = []
            while True:
                tok = take()
                if tok is None:
                    break
                if not tok[1] and tok[0].startswith("_") and not rows and not row:
                    tags.append(tok[0].lower())
                    continue
                if not tok[1] and (tok[0].startswith("_") or tok[0].lower() in ("loop_", "stop_") or tok[0].lower().startswith(("data_", "save_"))):
                    pending = tok
                    break
                row.append(tok[0])
                if len(row) == len(tags):
                    rows.append(row)
                    row = []
            if tags:
                loops.append((tags, rows))
        elif not quoted and value.startswith("_"):
            tok = take()
            if tok is None:
                break
            items[low] = tok[0]
    return name, items, loops


def _loop(loops: list, prefix: str) -> tuple[list[str], list[list[str]]] | None:
    for tags, rows in loops:
        if tags and tags[0].startswith(prefix):
            return tags, rows
    return None


def _value(row: list[str], col: dict[str, int], *names: str) -> str | None:
    for name in names:
        k = col.get(name)
        if k is not None and row[k] not in NULLS:
            return row[k]
    return None


def _num(text: str | None) -> float | None:
    if text is None:
        return None
    try:
        return float(ESD.sub("", text))
    except ValueError:
        return None


def _int(text: str | None, default: int = 0) -> int:
    try:
        return int(text) if text is not None else default
    except ValueError:
        return default


def _macromolecular(st: Structure, tags: list[str], rows: list[list[str]]) -> None:
    col = {t.split(".", 1)[1]: i for i, t in enumerate(tags)}
    for k in ("cartn_x", "cartn_y", "cartn_z"):
        if k not in col:
            raise ThreeDError("The mmCIF atom_site table has no Cartn_x, Cartn_y and Cartn_z columns.")
    models: set[int] = set()
    bad = 0
    for row in rows:
        x, y, z = (_num(row[col[k]]) for k in ("cartn_x", "cartn_y", "cartn_z"))
        if x is None or y is None or z is None:
            bad += 1
            continue
        name = _value(row, col, "auth_atom_id", "label_atom_id") or ""
        model = _int(_value(row, col, "pdbx_pdb_model_num"), 1)
        models.add(model)
        st.atoms.append(Atom(
            serial=_int(_value(row, col, "id"), len(st.atoms) + 1), name=name,
            resname=_value(row, col, "auth_comp_id", "label_comp_id") or "UNL",
            chain=_value(row, col, "auth_asym_id", "label_asym_id") or "",
            resseq=_int(_value(row, col, "auth_seq_id", "label_seq_id"), 0), x=x, y=y, z=z,
            element=element_of(_value(row, col, "type_symbol") or "", name.ljust(4)),
            het=(_value(row, col, "group_pdb") or "ATOM").upper() == "HETATM", altloc=_value(row, col, "label_alt_id") or "",
            icode=_value(row, col, "pdbx_pdb_ins_code") or "", occupancy=_num(_value(row, col, "occupancy")) or 1.0,
            bfactor=_num(_value(row, col, "b_iso_or_equiv")) or 0.0, model=model, charge=_int(_value(row, col, "pdbx_formal_charge"), 0)))
    st.models = max(1, len(models))
    if bad:
        st.warnings.append(warning("cif_bad_rows", f"{bad} atom_site row(s) had unreadable coordinates and were skipped."))


def _cell(items: dict[str, str]) -> list[list[float]]:
    vals = [_num(items.get(f"_cell_{k}")) for k in ("length_a", "length_b", "length_c", "angle_alpha", "angle_beta", "angle_gamma")]
    if any(v is None for v in vals):
        raise ThreeDError("The CIF has fractional coordinates but no complete unit cell.")
    a, b, c, al, be, ga = vals
    al, be, ga = (math.radians(v) for v in (al, be, ga))
    cy = (math.cos(al) - math.cos(be) * math.cos(ga)) / math.sin(ga)
    cz = math.sqrt(max(0.0, 1 - math.cos(be) ** 2 - cy ** 2))
    return [[a, b * math.cos(ga), c * math.cos(be)], [0.0, b * math.sin(ga), c * cy], [0.0, 0.0, c * cz]]


def _small_molecule(st: Structure, items: dict[str, str], tags: list[str], rows: list[list[str]]) -> None:
    m = _cell(items)
    col = {t: i for i, t in enumerate(tags)}
    for row in rows:
        f = [_num(_value(row, col, f"_atom_site_fract_{k}")) for k in "xyz"]
        if any(v is None for v in f):
            continue
        label = _value(row, col, "_atom_site_label") or f"X{len(st.atoms) + 1}"
        symbol = _value(row, col, "_atom_site_type_symbol") or re.sub(r"[^A-Za-z].*$", "", label)
        x, y, z = (sum(m[r][k] * f[k] for k in range(3)) for r in range(3))
        st.atoms.append(Atom(serial=len(st.atoms) + 1, name=label[:4], resname="UNL", chain="A", resseq=1, x=x, y=y, z=z,
                             element=element_of(re.sub(r"[\d+\-]+$", "", symbol), label), het=True))
    st.warnings.append(warning("cif_asymmetric_unit", "Small-molecule CIF: the asymmetric unit is read from fractional coordinates; the 3D View packs the unit cell from its symmetry operations."))


def parse(text: str) -> Structure:
    name, items, loops = read_blocks(text)
    st = Structure("cif", id_code=(items.get("_entry.id") or name or "").strip())
    st.title = " ".join((items.get("_struct.title") or "").split())
    site = _loop(loops, "_atom_site.")
    fract = _loop(loops, "_atom_site_label") or _loop(loops, "_atom_site_fract")
    if site is not None:
        _macromolecular(st, *site)
    elif fract is not None and any(t.startswith("_atom_site_fract_") for t in fract[0]):
        _small_molecule(st, items, *fract)
    else:
        raise ThreeDError("The CIF has no atom_site table.")
    comps = _loop(loops, "_chem_comp.")
    if comps is not None:
        col = {t: i for i, t in enumerate(comps[0])}
        for row in comps[1]:
            cid, cname = _value(row, col, "_chem_comp.id"), _value(row, col, "_chem_comp.name")
            if cid and cname:
                st.het_names[cid] = cname
    elif items.get("_chem_comp.id") and items.get("_chem_comp.name"):
        st.het_names[items["_chem_comp.id"]] = items["_chem_comp.name"]
    conf = _loop(loops, "_struct_conf.")
    if conf is not None:
        k = conf[0].index("_struct_conf.conf_type_id") if "_struct_conf.conf_type_id" in conf[0] else None
        st.helices = sum(1 for row in conf[1] if k is None or row[k].upper().startswith("HELX"))
    elif items.get("_struct_conf.conf_type_id", "").upper().startswith("HELX"):
        st.helices = 1
    sheet = _loop(loops, "_struct_sheet_range.")
    st.sheets = len(sheet[1]) if sheet is not None else (1 if "_struct_sheet_range.id" in items else 0)
    if not st.atoms:
        raise ThreeDError("The CIF has no readable atoms.")
    return st

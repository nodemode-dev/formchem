import re

from rdkit import Chem

from app.services.chem import DEFAULT_BOND_LENGTH, convert, layout, perceive, warning
from app.services.model import ELEMENTS, new_id

BT = Chem.BondType
NONMETALS = frozenset({1, 2, 5, 6, 7, 8, 9, 10, 14, 15, 16, 17, 18, 32, 33, 34, 35, 36, 51, 52, 53, 54, 85, 86, 117, 118})
METALS = ",".join(f"#{z}" for z in range(1, 119) if z not in NONMETALS)
HALOGENS = "#9,#17,#35,#53,#85"
GENERIC_SMARTS = {
    "A": "!#1", "AH": "*", "Q": "!#6&!#1", "QH": "!#6", "X": HALOGENS, "XH": f"{HALOGENS},#1", "M": METALS, "MH": f"{METALS},#1",
}
LABEL_SMARTS = {"Hal": HALOGENS, "X": HALOGENS, "Ar": "a", "Alk": "C", "Het": "!#6&!#1", "M": METALS, "R": "*", "G": "*"}
BOND_QUERY_SMARTS = {"any": "~", "single_or_double": "-,=", "single_or_aromatic": "-,:", "double_or_aromatic": "=,:"}
BOND_SMARTS = {BT.SINGLE: "-", BT.DOUBLE: "=", BT.TRIPLE: "#", BT.AROMATIC: ":", BT.QUADRUPLE: "$"}
UNSATURATED = "$(*=,#,:*)"
QUERY_KEYS = ("list", "not", "generic", "ring_bonds", "subst", "unsat", "h_min", "aromatic", "smarts")


def is_query_atom(a: dict) -> bool:
    q = a.get("query")
    return isinstance(q, dict) and any(k in q for k in QUERY_KEYS)


def is_query_bond(b: dict) -> bool:
    return bool(b.get("query") or b.get("topology"))


def has_query(frag: dict) -> bool:
    return any(is_query_atom(a) for a in (frag.get("atoms") or {}).values()) or any(is_query_bond(b) for b in (frag.get("bonds") or {}).values())


def _number(symbol: str) -> str | None:
    return f"#{ELEMENTS.index(symbol) + 1}" if symbol in ELEMENTS else None


def _or(terms: list[str]) -> str:
    return ",".join(terms)


def _ring_bonds(frag: dict, aid: str, ring_bonds: set[str]) -> int:
    return sum(1 for k, b in (frag.get("bonds") or {}).items() if k in ring_bonds and aid in (b["a"], b["b"]))


def _degree(frag: dict, aid: str) -> int:
    atoms = frag.get("atoms") or {}
    return sum(1 for b in (frag.get("bonds") or {}).values() if aid in (b["a"], b["b"])
               and atoms.get(b["b"] if b["a"] == aid else b["a"], {}).get("element") != "H")


def atom_smarts(a: dict, frag: dict, ring_bonds: set[str], notes: list[dict]) -> str:
    q = a.get("query") if isinstance(a.get("query"), dict) else {}
    el = a.get("element", "C")
    if isinstance(q.get("smarts"), str) and q["smarts"].strip():
        raw = q["smarts"].strip()
        return raw[1:-1] if raw.startswith("[") and raw.endswith("]") else raw
    terms: list[str] = []
    listed = [n for n in (_number(s) for s in q.get("list") or []) if n]
    if listed:
        terms.append("&".join(f"!{n}" for n in listed) if q.get("not") else _or(listed))
    elif q.get("generic") in GENERIC_SMARTS:
        terms.append(GENERIC_SMARTS[q["generic"]])
    elif el == "R#":
        terms.append("*")
    elif el == "*":
        label = a.get("generic") or a.get("label") or ""
        terms.append(LABEL_SMARTS.get(label, "*"))
        if label and label not in LABEL_SMARTS:
            notes.append(warning("smarts_any_atom", f"The label {label} is written as any atom.", [a["id"]]))
    else:
        iso = a.get("isotope")
        terms.append(f"{iso}{_number(el)}" if iso else _number(el) or "*")
    if q.get("aromatic") is True:
        terms.append("a")
    elif q.get("aromatic") is False:
        terms.append("A")
    charge = a.get("charge") or 0
    if charge:
        terms.append(f"{'+' if charge > 0 else '-'}{abs(charge)}")
    rb = q.get("ring_bonds")
    if isinstance(rb, int) and not isinstance(rb, bool):
        n = _ring_bonds(frag, a["id"], ring_bonds) if rb == -2 else rb
        terms.append(f"x{n}" if n < 4 else "x4,x5,x6")
    sub = q.get("subst")
    if isinstance(sub, int) and not isinstance(sub, bool):
        n = _degree(frag, a["id"]) if sub == -2 else sub
        terms.append(f"D{n}" if n < 6 else "D6,D7,D8")
    if q.get("unsat"):
        terms.append(UNSATURATED)
    h = q.get("h_min")
    if isinstance(h, int) and not isinstance(h, bool) and h > 0:
        terms.extend(f"!H{i}" for i in range(h))
    return ";".join(t for t in terms if t) if len(terms) > 1 else terms[0]


def bond_smarts(b: dict | None, rb: Chem.Bond) -> str:
    q = (b or {}).get("query")
    base = BOND_QUERY_SMARTS.get(q) or BOND_SMARTS.get(rb.GetBondType(), "~")
    if rb.GetIsAromatic() and not q:
        base = ":"
    topo = (b or {}).get("topology")
    if topo == "ring":
        return "@" if base == "~" else f"{base};@"
    if topo == "chain":
        return "!@" if base == "~" else f"{base};!@"
    return base


def query_mol(frag: dict, expansions: dict | None = None) -> tuple[Chem.Mol, convert.Conversion, list[dict]]:
    conv = perceive.prepare(frag, expansions)
    notes: list[dict] = []
    mol = conv.mol
    atoms = frag.get("atoms") or {}
    bonds = frag.get("bonds") or {}
    ring_bonds = {conv.bond_id(b.GetIdx()) for b in mol.GetBonds() if conv.bond_id(b.GetIdx()) and mol.GetRingInfo().NumBondRings(b.GetIdx())}
    qm = Chem.RWMol()
    for a in mol.GetAtoms():
        i = a.GetIdx()
        if conv.drawn[i]:
            rec = atoms[conv.owner[i]]
            if a.GetAtomicNum() == 0 and rec.get("element") not in ("*", "R#"):
                rec = {**rec, "element": "*"}
            text = atom_smarts(rec, frag, ring_bonds, notes)
        else:
            text = f"#{a.GetAtomicNum()}" + (";a" if a.GetIsAromatic() else "")
        qa = Chem.AtomFromSmarts(f"[{text}]")
        if qa is None:
            notes.append(warning("bad_smarts", f"The query on this atom ({text}) is not valid SMARTS; it matches any atom.", [conv.owner[i]]))
            qa = Chem.AtomFromSmarts("[*]")
        qa.SetChiralTag(a.GetChiralTag())
        qa.SetProp(convert.OWNER_PROP, conv.owner[i])
        qm.AddAtom(qa)
    for b in mol.GetBonds():
        bid = conv.bond_id(b.GetIdx())
        qm.AddBond(b.GetBeginAtomIdx(), b.GetEndAtomIdx(), BT.UNSPECIFIED)
        qb = Chem.BondFromSmarts(bond_smarts(bonds.get(bid) if bid else None, b))
        qm.ReplaceBond(qm.GetNumBonds() - 1, qb)
    if any(a.GetAtomicNum() == 1 for a in mol.GetAtoms()):
        try:
            qm = Chem.RWMol(Chem.MergeQueryHs(qm))
        except Exception:
            notes.append(warning("explicit_h", "Explicit hydrogens in the query could not be folded into hydrogen counts."))
    return qm.GetMol(), conv, notes


def to_smarts(frag: dict, expansions: dict | None = None, atoms: list[str] | None = None) -> tuple[str, list[dict]]:
    if atoms is not None:
        keep = {a for a in atoms if a in (frag.get("atoms") or {})}
        if not keep:
            raise ValueError("none of the chosen atoms is in the fragment")
        frag = {**frag, "atoms": {k: v for k, v in frag["atoms"].items() if k in keep},
                "bonds": {k: b for k, b in (frag.get("bonds") or {}).items() if b["a"] in keep and b["b"] in keep}}
    qm, conv, notes = query_mol(frag, expansions)
    if conv.expanded:
        notes.append(warning("abbreviations_expanded", "Abbreviations are written as their full structures."))
    if frag.get("rgroups"):
        notes.append(warning("smarts_rgroups", "SMARTS cannot hold R-group definitions or their logic; R-groups are written as any atom."))
    if frag.get("stereo_groups"):
        notes.append(warning("smarts_stereo_groups", "SMARTS cannot hold enhanced stereo groups."))
    return smarts_text(qm), notes


TETRA = (Chem.ChiralType.CHI_TETRAHEDRAL_CW, Chem.ChiralType.CHI_TETRAHEDRAL_CCW)


def _odd(seq: list[int]) -> bool:
    return sum(1 for i in range(len(seq)) for j in range(i + 1, len(seq)) if seq[i] > seq[j]) % 2 == 1


def _wrong_centres(qm: Chem.Mol, written: Chem.Mol, text: str) -> list[int] | None:
    try:
        order = [int(x) for x in written.GetProp("_smilesAtomOutputOrder").strip("[]").split(",") if x.strip()]
        back = Chem.MolFromSmarts(text)
    except Exception:
        return None
    if back is None or back.GetNumAtoms() != len(order):
        return None
    wrong = []
    for i, qi in enumerate(order):
        a, b = qm.GetAtomWithIdx(qi), back.GetAtomWithIdx(i)
        if a.GetChiralTag() not in TETRA or b.GetChiralTag() not in TETRA:
            continue
        pos = {n.GetIdx(): k for k, n in enumerate(a.GetNeighbors())}
        seq = [pos.get(order[n.GetIdx()], -1) for n in b.GetNeighbors()]
        if -1 not in seq and _odd(seq) == (a.GetChiralTag() == b.GetChiralTag()):
            wrong.append(qi)
    return wrong


def smarts_text(qm: Chem.Mol) -> str:
    first = Chem.RWMol(qm)
    text = Chem.MolToSmarts(first)
    if not any(a.GetChiralTag() in TETRA for a in qm.GetAtoms()):
        return text
    wrong = _wrong_centres(qm, first, text)
    if not wrong:
        return text
    fixed = Chem.RWMol(qm)
    for i in wrong:
        fixed.GetAtomWithIdx(i).InvertChirality()
    again = Chem.MolToSmarts(fixed)
    return again if _wrong_centres(qm, fixed, again) == [] else text


PRIMITIVE_LETTERS = {"A", "D", "H", "R", "X"}
AROMATIC_SYMBOLS = {"c": "C", "n": "N", "o": "O", "s": "S", "p": "P", "b": "B", "se": "Se", "as": "As", "te": "Te"}
GENERIC_BY_SMARTS = {v: k for k, v in GENERIC_SMARTS.items()}
BOND_FROM_SMARTS = {"-": (1, None), "=": (2, None), "#": (3, None), ":": (1.5, None), "$": (4, None), "~": (1, "any"), "": (1, "single_or_aromatic"),
                    "-,=": (1, "single_or_double"), "=,-": (1, "single_or_double"), "-,:": (1, "single_or_aromatic"), ":,-": (1, "single_or_aromatic"),
                    "=,:": (2, "double_or_aromatic"), ":,=": (2, "double_or_aromatic")}
_ISOTOPE = re.compile(r"^(\d+)(.*)$")
_CHARGE = re.compile(r"^([+-])(\d*)$|^(\+\++|--+)$")


def _element(prim: str) -> tuple[str, bool | None] | None:
    m = re.fullmatch(r"#(\d+)", prim)
    if m:
        z = int(m.group(1))
        return (ELEMENTS[z - 1], None) if 1 <= z <= len(ELEMENTS) else None
    if prim in AROMATIC_SYMBOLS:
        return AROMATIC_SYMBOLS[prim], True
    if prim in ELEMENTS and prim not in PRIMITIVE_LETTERS:
        return prim, False
    return None


def parse_atom_smarts(text: str) -> dict | None:
    body = text[1:-1] if text.startswith("[") and text.endswith("]") else text
    out: dict = {"query": {}}
    m = re.fullmatch(r"(.*):(\d+)", body)
    if m:
        body, out["map"] = m.group(1), int(m.group(2))
    if body in GENERIC_BY_SMARTS:
        out["element"] = "*"
        out["query"]["generic"] = GENERIC_BY_SMARTS[body]
        return out
    if body == "*":
        out["element"] = "*"
        out["query"]["generic"] = "AH"
        return out
    h_not: list[int] = []
    nots: list[str] = []
    for term in re.split(r"[&;]", body):
        if not term:
            return None
        if term == "$(*=,#,:*)":
            out["query"]["unsat"] = True
            continue
        if "," in term:
            alts = term.split(",")
            els = [_element(a) for a in alts]
            if all(els) and "element" not in out and "list" not in out["query"]:
                out["query"]["list"] = [e[0] for e in els]
                out["element"] = "*"
                continue
            if alts in (["x4", "x5", "x6"],):
                out["query"]["ring_bonds"] = 4
                continue
            if alts == ["D6", "D7", "D8"]:
                out["query"]["subst"] = 6
                continue
            return None
        iso = _ISOTOPE.match(term)
        if iso and iso.group(2) in ("*", "") or iso and _element(iso.group(2)):
            out["isotope"] = int(iso.group(1))
            term = iso.group(2)
            if term in ("*", ""):
                continue
        el = _element(term)
        if el and "element" not in out:
            out["element"] = el[0]
            if el[1] is not None:
                out["query"]["aromatic"] = el[1]
            continue
        neg = re.fullmatch(r"!(#\d+|[A-Z][a-z]?)", term)
        if neg and _element(neg.group(1)):
            nots.append(_element(neg.group(1))[0])
            continue
        hm = re.fullmatch(r"!H(\d)", term)
        if hm:
            h_not.append(int(hm.group(1)))
            continue
        ch = _CHARGE.fullmatch(term)
        if ch:
            if ch.group(3):
                out["charge"] = len(ch.group(3)) * (1 if ch.group(3)[0] == "+" else -1)
            else:
                out["charge"] = int(ch.group(2) or 1) * (1 if ch.group(1) == "+" else -1)
            continue
        for pattern, key in ((r"x(\d)", "ring_bonds"), (r"D(\d)", "subst")):
            pm = re.fullmatch(pattern, term)
            if pm:
                out["query"][key] = int(pm.group(1))
                break
        else:
            if term == "R0":
                out["query"]["ring_bonds"] = 0
            elif term in ("a", "A") and "aromatic" not in out["query"]:
                out["query"]["aromatic"] = term == "a"
            else:
                return None
    if nots:
        if "element" in out or "list" in out["query"]:
            return None
        out["element"] = "*"
        out["query"]["list"] = nots
        out["query"]["not"] = True
    if h_not:
        if sorted(h_not) != list(range(len(h_not))):
            return None
        out["query"]["h_min"] = len(h_not)
    out.setdefault("element", "*")
    return out


def from_smarts(text: str, bond_length: float = DEFAULT_BOND_LENGTH, origin: tuple[float, float] = (72.0, 72.0)) -> tuple[dict, list[dict]]:
    mol = Chem.MolFromSmarts(text.strip())
    if mol is None:
        raise ValueError("not valid SMARTS")
    notes: list[dict] = []
    layout.depict(mol)
    pts = convert._page_coords(mol, bond_length)
    if pts:
        dx, dy = origin[0] - min(p[0] for p in pts), origin[1] - min(p[1] for p in pts)
        pts = [(round(x + dx, 3), round(y + dy, 3)) for x, y in pts]
    used: set[str] = set()

    def fresh(prefix: str) -> str:
        while True:
            i = new_id(prefix)
            if i not in used:
                used.add(i)
                return i

    frag: dict = {"id": fresh("f"), "kind": "fragment", "atoms": {}, "bonds": {}}
    ids: list[str] = []
    opaque: list[str] = []
    for a in mol.GetAtoms():
        aid = fresh("a")
        ids.append(aid)
        x, y = pts[a.GetIdx()]
        found = parse_atom_smarts(a.GetSmarts())
        if found is None:
            z = a.GetAtomicNum()
            rec = {"id": aid, "element": ELEMENTS[z - 1] if 0 < z <= len(ELEMENTS) else "*", "x": x, "y": y, "query": {"smarts": a.GetSmarts()}}
            opaque.append(aid)
        else:
            rec = {"id": aid, "x": x, "y": y, **found}
            if not rec["query"]:
                del rec["query"]
        frag["atoms"][aid] = rec
    wedges = convert._wedges_from_mol(mol) if any(a.GetChiralTag() != Chem.ChiralType.CHI_UNSPECIFIED for a in mol.GetAtoms()) else {}
    wedged = {w[1] for w in wedges.values() if w[0] in ("wedge", "hash")}
    for a in mol.GetAtoms():
        if a.GetChiralTag() != Chem.ChiralType.CHI_UNSPECIFIED and a.GetIdx() not in wedged:
            notes.append(warning("smarts_chirality", "Chirality in the SMARTS is not drawn; set it with wedges.", [ids[a.GetIdx()]]))
    if opaque:
        notes.append(warning("smarts_opaque", "These atoms keep their SMARTS text as an opaque query.", opaque))
    for b in mol.GetBonds():
        bid = fresh("b")
        text_b = b.GetSmarts()
        topo = None
        base = text_b
        for suffix, kind in ((";!@", "chain"), ("&!@", "chain"), (";@", "ring"), ("&@", "ring")):
            if text_b.endswith(suffix):
                base, topo = text_b[: -len(suffix)], kind
                break
        else:
            if text_b in ("@", "!@"):
                base, topo = "~", "ring" if text_b == "@" else "chain"
        order, q = BOND_FROM_SMARTS.get(base, (1, None))
        if base not in BOND_FROM_SMARTS:
            notes.append(warning("smarts_bond_simplified", f"The bond query {text_b} is read as a single bond.", bonds=[bid]))
        i, j = b.GetBeginAtomIdx(), b.GetEndAtomIdx()
        wedge = wedges.get(b.GetIdx())
        if wedge and wedge[0] in ("wedge", "hash") and wedge[1] == j:
            i, j = j, i
        rec = {"id": bid, "a": ids[i], "b": ids[j], "order": order}
        if wedge and wedge[0] in ("wedge", "hash") and order == 1:
            rec["stereo"] = wedge[0]
        if q:
            rec["query"] = q
        if topo:
            rec["topology"] = topo
        frag["bonds"][bid] = rec
    return frag, notes

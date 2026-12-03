from rdkit import Chem

from app.services.chem import convert, perceive, warning
from app.services.model import ELEMENTS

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
            text = atom_smarts(atoms[conv.owner[i]], frag, ring_bonds, notes)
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
    return Chem.MolToSmarts(qm), notes

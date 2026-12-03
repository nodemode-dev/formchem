from rdkit import Chem

from app.services.chem import io, markush, perceive, query, warning

PREFIX = "M  V30 "
WIDTH = 78
BOND_TYPES = {"any": "8", "single_or_double": "5", "single_or_aromatic": "6", "double_or_aromatic": "7"}
TOPOLOGY = {"ring": "1", "chain": "2"}


def _unwrap(block: str) -> list[str]:
    out: list[str] = []
    carry = ""
    for line in block.splitlines():
        if carry:
            line = carry + line[len(PREFIX):] if line.startswith(PREFIX) else carry + line
            carry = ""
        if line.startswith(PREFIX) and line.endswith("-"):
            carry = line[:-1]
            continue
        out.append(line)
    return out


def _wrap(line: str) -> list[str]:
    if not line.startswith(PREFIX) or len(line) <= WIDTH:
        return [line]
    out, rest = [], line
    while len(rest) > WIDTH:
        out.append(rest[: WIDTH - 1] + "-")
        rest = PREFIX + rest[WIDTH - 1:]
    out.append(rest)
    return out


def atom_type(a: dict) -> str | None:
    q = a.get("query") if isinstance(a.get("query"), dict) else {}
    if q.get("list"):
        body = "[" + ",".join(q["list"]) + "]"
        return f"NOT{body}" if q.get("not") else body
    if q.get("generic") in query.GENERIC_SMARTS:
        return q["generic"]
    return None


def atom_keywords(a: dict, frag: dict, ring_bonds: set[str], notes: list[dict]) -> list[str]:
    q = a.get("query") if isinstance(a.get("query"), dict) else {}
    out = []
    rb = q.get("ring_bonds")
    if isinstance(rb, int) and not isinstance(rb, bool):
        out.append(f"RBCNT={-1 if rb == 0 else -2 if rb == -2 else min(rb, 4)}")
    sub = q.get("subst")
    if isinstance(sub, int) and not isinstance(sub, bool):
        out.append(f"SUBST={-1 if sub == 0 else -2 if sub == -2 else min(sub, 6)}")
    if q.get("unsat"):
        out.append("UNSAT=1")
    h = q.get("h_min")
    if isinstance(h, int) and not isinstance(h, bool) and h > 0:
        out.append(f"HCOUNT={h}")
    if "aromatic" in q or q.get("smarts"):
        notes.append(warning("v3000_query_lossy", "Aromaticity and SMARTS atom queries have no V3000 field; they are left out.", [a["id"]]))
    return out


def _decorate(block: str, frag: dict, conv, notes: list[dict], attach: dict[str, int] | None = None) -> list[str]:
    atoms = frag.get("atoms") or {}
    bonds = frag.get("bonds") or {}
    mol = conv.mol
    ring_bonds = {conv.bond_id(b.GetIdx()) for b in mol.GetBonds() if conv.bond_id(b.GetIdx()) and mol.GetRingInfo().NumBondRings(b.GetIdx())}
    lines = _unwrap(block)
    section = None
    out: list[str] = []
    for line in lines:
        body = line[len(PREFIX):] if line.startswith(PREFIX) else None
        if body in ("BEGIN ATOM", "BEGIN BOND"):
            section = body[6:]
        elif body in ("END ATOM", "END BOND"):
            section = None
        elif section and body:
            parts = body.split()
            i = int(parts[0]) - 1
            if section == "ATOM" and i < len(conv.owner) and conv.drawn[i]:
                a = atoms[conv.owner[i]]
                kind = atom_type(a)
                if kind:
                    parts[1] = kind
                parts.extend(atom_keywords(a, frag, ring_bonds, notes))
                if attach and conv.owner[i] in attach:
                    parts.append(f"ATTCHPT={attach[conv.owner[i]]}")
            elif section == "BOND":
                bid = conv.bond_id(i)
                b = bonds.get(bid) if bid else None
                if b and b.get("query") in BOND_TYPES:
                    parts[1] = BOND_TYPES[b["query"]]
                if b and b.get("topology") in TOPOLOGY:
                    parts.append(f"TOPO={TOPOLOGY[b['topology']]}")
            line = PREFIX + " ".join(parts)
        out.append(line)
    return out


def _ctab(frag: dict, expansions: dict | None, notes: list[dict], attach: dict[str, int] | None = None) -> list[str]:
    mol, extra = io._writable(frag, expansions)
    notes.extend(w for w in extra if w["code"] not in ("query_ignored",))
    conv = perceive.prepare(frag, expansions)
    try:
        block = Chem.MolToV3KMolBlock(mol, includeStereo=True, kekulize=True)
    except Exception:
        block = Chem.MolToV3KMolBlock(mol, includeStereo=True, kekulize=False)
    return _decorate(block, frag, conv, notes, attach)


def _member(frag: dict, row: dict) -> dict:
    stubs = set(row["stubs"])
    return {**frag, "atoms": {k: a for k, a in frag["atoms"].items() if k not in stubs},
            "bonds": {k: b for k, b in (frag.get("bonds") or {}).items() if b["a"] not in stubs and b["b"] not in stubs}}


def write(frag: dict, expansions: dict | None = None, members: dict[str, dict] | None = None) -> tuple[str, list[dict]]:
    notes: list[dict] = []
    lines = _ctab(frag, expansions, notes)
    blocks: list[str] = []
    if frag.get("rgroups"):
        desc = markush.describe(frag, members or {})
        notes.extend(desc["warnings"])
        for g in desc["groups"]:
            if not g["members"]:
                continue
            blocks.append(f"{PREFIX}BEGIN RGROUP {g['n']}")
            blocks.append(f"{PREFIX}RLOGIC {g['if_then'] or 0} {1 if g['rest_h'] else 0} {g['occurrence']}")
            for row in g["members"]:
                member = _member(members[row["object"]], row)
                ctab = _ctab(member, expansions, notes, {a: 1 for a in row["attach"][:1]})
                start = next(i for i, l in enumerate(ctab) if l == f"{PREFIX}BEGIN CTAB")
                end = next(i for i, l in enumerate(ctab) if l == f"{PREFIX}END CTAB")
                blocks.extend(ctab[start:end + 1])
            blocks.append(f"{PREFIX}END RGROUP")
    end = len(lines) - 1 - next(i for i, l in enumerate(reversed(lines)) if l.startswith("M  END"))
    lines = lines[:end] + blocks + lines[end:]
    seen: set[tuple] = set()
    unique = []
    for w in notes:
        key = (w["code"], tuple(w.get("atoms", ())), tuple(w.get("bonds", ())))
        if key not in seen:
            seen.add(key)
            unique.append(w)
    return "\n".join(x for line in lines for x in _wrap(line)) + "\n", unique

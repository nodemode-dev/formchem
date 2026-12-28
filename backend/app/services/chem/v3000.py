from rdkit import Chem

from app.services.chem import DEFAULT_BOND_LENGTH, convert, io, labels, markush, perceive, query, spins, warning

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
        lossy = next((w for w in notes if w["code"] == "v3000_query_lossy"), None)
        if lossy is None:
            notes.append(warning("v3000_query_lossy", "Aromaticity and SMARTS atom queries have no V3000 field; they are left out.", [a["id"]]))
        else:
            lossy["atoms"] = sorted({*lossy.get("atoms", []), a["id"]})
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


def _ctab(frag: dict, expansions: dict | None, notes: list[dict], attach: dict[str, int] | None = None, held: dict[str, str] | None = None) -> list[str]:
    mol, extra = io._writable(frag, expansions, labels.TYPE, held)
    asked = {k for k, a in (frag.get("atoms") or {}).items() if query.is_query_atom(a)}
    notes.extend(w for w in extra if w["code"] != "query_ignored" and not (w["code"] == "unknown_label" and set(w.get("atoms", [])) <= asked))
    conv = perceive.prepare(frag, expansions)
    try:
        block = Chem.MolToV3KMolBlock(mol, includeStereo=True, kekulize=True)
    except Exception:
        block = Chem.MolToV3KMolBlock(mol, includeStereo=True, kekulize=False)
    return _decorate(spins.write(mol, block), frag, conv, notes, attach)


def _member(frag: dict, row: dict) -> dict:
    stubs = set(row["stubs"])
    return {**frag, "atoms": {k: a for k, a in frag["atoms"].items() if k not in stubs},
            "bonds": {k: b for k, b in (frag.get("bonds") or {}).items() if b["a"] not in stubs and b["b"] not in stubs}}


def write(frag: dict, expansions: dict | None = None, members: dict[str, dict] | None = None, held: dict[str, str] | None = None) -> tuple[str, list[dict]]:
    notes: list[dict] = []
    lines = _ctab(frag, expansions, notes, None, held)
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
                ctab = _ctab(member, expansions, notes, {a: 1 for a in row["attach"][:1]}, held)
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


GENERIC_TYPES = set(query.GENERIC_SMARTS)
QUERY_BONDS = {v: k for k, v in BOND_TYPES.items()}
TOPOLOGY_BY_CODE = {v: k for k, v in TOPOLOGY.items()}
HEADER = ["", "  FormChem", "", "  0  0  0     0  0            999 V3000"]


def _keywords(parts: list[str]) -> dict[str, str]:
    return {p.split("=", 1)[0].upper(): p.split("=", 1)[1] for p in parts if "=" in p}


def _read_ctab(lines: list[str], bond_length: float, origin: tuple[float, float], used: set[str]) -> tuple[dict, list[dict]]:
    notes: list[dict] = []
    atom_q: list[dict] = []
    bond_q: list[dict] = []
    clean: list[str] = []
    section = None
    for line in lines:
        body = line[len(PREFIX):] if line.startswith(PREFIX) else None
        if body in ("BEGIN ATOM", "BEGIN BOND"):
            section = body[6:]
        elif body in ("END ATOM", "END BOND"):
            section = None
        elif section and body:
            parts = body.split()
            kw = _keywords(parts[6:] if section == "ATOM" else parts[4:])
            if section == "ATOM":
                q: dict = {}
                kind = parts[1].strip('"')
                listed = kind.upper().startswith("NOT")
                inner = kind[3:].strip() if listed else kind
                if inner.startswith("[") and inner.endswith("]"):
                    q["list"] = [s.strip() for s in inner[1:-1].split(",") if s.strip()]
                    if listed:
                        q["not"] = True
                    parts[1] = "C"
                elif kind in GENERIC_TYPES:
                    q["generic"] = kind
                    parts[1] = "C"
                for key, field, zero, cap in (("RBCNT", "ring_bonds", 0, 4), ("SUBST", "subst", 0, 6)):
                    if key in kw and kw[key].lstrip("-").isdigit() and int(kw[key]) != 0:
                        v = int(kw[key])
                        q[field] = zero if v == -1 else -2 if v == -2 else min(v, cap)
                if kw.get("UNSAT") == "1":
                    q["unsat"] = True
                if kw.get("HCOUNT", "").isdigit() and int(kw["HCOUNT"]) > 0:
                    q["h_min"] = int(kw["HCOUNT"])
                atom_q.append({"query": q, "attach": int(kw["ATTCHPT"]) if kw.get("ATTCHPT", "").lstrip("-").isdigit() else 0})
                parts = parts[:6] + [p for p in parts[6:] if p.split("=", 1)[0].upper() not in ("RBCNT", "SUBST", "UNSAT", "HCOUNT", "ATTCHPT")]
            else:
                bond_q.append({"query": QUERY_BONDS.get(parts[1]), "topology": TOPOLOGY_BY_CODE.get(kw.get("TOPO", ""))})
                if parts[1] in QUERY_BONDS:
                    parts[1] = "2" if parts[1] == "7" else "1"
                parts = parts[:4] + [p for p in parts[4:] if not p.upper().startswith("TOPO=")]
            line = PREFIX + " ".join(parts)
        clean.append(line)
    mol = Chem.MolFromMolBlock("\n".join(HEADER + clean + ["M  END"]), sanitize=False, removeHs=False, strictParsing=False)
    if mol is None:
        raise ValueError("a CTAB in this molfile cannot be read")
    spins.read(mol, "\n".join(clean))
    try:
        Chem.SanitizeMol(mol, Chem.SanitizeFlags.SANITIZE_ALL ^ Chem.SanitizeFlags.SANITIZE_PROPERTIES, catchErrors=True)
        mol.UpdatePropertyCache(strict=False)
    except Exception:
        pass
    frag = convert.from_mol(mol, bond_length, origin, used=used)
    atom_ids, bond_ids = list(frag["atoms"]), list(frag["bonds"])
    for aid, extra in zip(atom_ids, atom_q):
        a = frag["atoms"][aid]
        if extra["query"]:
            a["query"] = extra["query"]
            if "list" in extra["query"] or "generic" in extra["query"]:
                a["element"] = "*"
                a.pop("hydrogens", None)
        if extra["attach"]:
            a["data"] = {**(a.get("data") or {}), "attach": 1 if extra["attach"] in (1, -1) else 2}
    for bid, extra in zip(bond_ids, bond_q):
        b = frag["bonds"][bid]
        if extra["query"]:
            b["query"] = extra["query"]
        if extra["topology"]:
            b["topology"] = extra["topology"]
    return frag, notes


def read(text: str, bond_length: float = DEFAULT_BOND_LENGTH, origin: tuple[float, float] = (72.0, 72.0)) -> tuple[list[dict], list[dict]]:
    lines = _unwrap(text.replace("\r\n", "\n"))
    if not any(line.startswith(f"{PREFIX}BEGIN CTAB") for line in lines):
        raise ValueError("not a V3000 molfile")
    used: set[str] = set()
    root: list[str] = []
    groups: list[dict] = []
    current: dict | None = None
    ctab: list[str] | None = None
    for line in lines:
        body = line[len(PREFIX):] if line.startswith(PREFIX) else None
        if body is None:
            continue
        if body.startswith("BEGIN RGROUP"):
            current = {"n": int(body.split()[2]), "logic": [], "ctabs": []}
            groups.append(current)
        elif body == "END RGROUP":
            current = None
        elif current is not None and body.startswith("RLOGIC"):
            current["logic"] = body.split()[1:]
        elif body == "BEGIN CTAB":
            ctab = [line]
        elif body == "END CTAB" and ctab is not None:
            ctab.append(line)
            if current is not None:
                current["ctabs"].append(ctab)
            else:
                root.extend(ctab)
            ctab = None
        elif ctab is not None:
            ctab.append(line)
    notes: list[dict] = []
    scaffold, found = _read_ctab(root, bond_length, origin, used)
    notes.extend(found)
    out = [scaffold]
    bottom = max((a["y"] for a in scaffold["atoms"].values()), default=origin[1]) + 3 * bond_length
    rgroups: dict[str, dict] = {}
    for g in groups:
        x = origin[0]
        members = []
        for lines_m in g["ctabs"]:
            member, found = _read_ctab(lines_m, bond_length, (x, bottom), used)
            notes.extend(found)
            members.append(member["id"])
            out.append(member)
            x = max((a["x"] for a in member["atoms"].values()), default=x) + 3 * bond_length
        bottom += 4 * bond_length
        logic = g["logic"]
        rec: dict = {"members": members, "occurrence": logic[2].strip('"') if len(logic) > 2 else ">0", "rest_h": len(logic) > 1 and logic[1] == "1"}
        if logic and logic[0].isdigit() and int(logic[0]) > 0:
            rec["if_then"] = int(logic[0])
        rgroups[str(g["n"])] = rec
    if rgroups:
        scaffold["rgroups"] = rgroups
    return out, notes

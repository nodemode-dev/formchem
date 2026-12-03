import itertools
import math
import re

from rdkit import Chem

from app.services.chem import ids, perceive, warning

LIMIT = 1000
HARD_LIMIT = 100_000


def occurrence_counts(text: str | None, sites: int) -> list[int]:
    spec = (text or ">0").replace(" ", "")
    allowed: set[int] = set()
    for part in spec.split(","):
        if not part:
            continue
        m = re.fullmatch(r"(\d+)-(\d+)", part)
        if m:
            allowed.update(range(int(m.group(1)), int(m.group(2)) + 1))
            continue
        m = re.fullmatch(r"([<>])(\d+)", part)
        if m:
            n = int(m.group(2))
            allowed.update(range(n + 1, sites + 1) if m.group(1) == ">" else range(0, n))
            continue
        if part.isdigit():
            allowed.add(int(part))
            continue
        raise ValueError(f"occurrence {text} is not understood (use forms like 1, >0, 1-3 or 1,3)")
    return sorted(c for c in allowed if 0 <= c <= sites)


def _stub_link(a: dict, bonds: dict) -> str | None:
    if a.get("element") != "*" or a.get("label") not in (None, "", "*") or a.get("generic"):
        return None
    links = [b for b in bonds.values() if a["id"] in (b["a"], b["b"])]
    return (links[0]["b"] if links[0]["a"] == a["id"] else links[0]["a"]) if len(links) == 1 else None


def member_attachments(member: dict, declared: list | None = None) -> tuple[list[str], set[str]]:
    atoms = member.get("atoms") or {}
    bonds = member.get("bonds") or {}
    chosen = [a for a in declared if isinstance(a, str) and a in atoms] if isinstance(declared, list) else []
    if chosen:
        attach, stubs = [], set()
        for aid in chosen:
            nb = _stub_link(atoms[aid], bonds)
            attach.append(nb or aid)
            if nb:
                stubs.add(aid)
        return attach, stubs
    marked = sorted((a for a in atoms.values() if isinstance(a.get("data"), dict) and a["data"].get("attach") in (1, 2)),
                    key=lambda a: a["data"]["attach"])
    if marked:
        return [a["id"] for a in marked], set()
    stubs = []
    for a in sorted(atoms.values(), key=lambda a: a["id"]):
        nb = _stub_link(a, bonds)
        if nb:
            stubs.append((a["id"], nb))
    if stubs:
        return [n for _, n in stubs], {s for s, _ in stubs}
    first = min(atoms) if atoms else None
    return ([first] if first else []), set()


def describe(frag: dict, members: dict[str, dict]) -> dict:
    atoms = frag.get("atoms") or {}
    bonds = frag.get("bonds") or {}
    notes: list[dict] = []
    sites: dict[int, list[str]] = {}
    for aid in sorted(atoms):
        a = atoms[aid]
        if a.get("element") == "R#" and isinstance(a.get("rgroup"), int):
            sites.setdefault(a["rgroup"], []).append(aid)
            degree = sum(1 for b in bonds.values() if aid in (b["a"], b["b"]))
            if degree != 1:
                notes.append(warning("rgroup_bonds", f"R{a['rgroup']} has {degree} bonds; only single-bonded R-group atoms are enumerated.", [aid]))
    defs = frag.get("rgroups") or {}
    groups = []
    for key in sorted(set(defs) | {str(n) for n in sites}, key=lambda k: int(k) if k.isdigit() else 999):
        d = defs.get(key) if isinstance(defs.get(key), dict) else {}
        n = int(key) if key.isdigit() else 0
        rows = []
        for mid in d.get("members") or []:
            member = members.get(mid)
            if not member or not member.get("atoms"):
                notes.append(warning("rgroup_member_missing", f"R{key} names {mid}, which is not a fragment of this document."))
                continue
            declared = (d.get("attach") or {}).get(mid) if isinstance(d.get("attach"), dict) else None
            attach, stubs = member_attachments(member, declared)
            if not declared and not any(isinstance(a.get("data"), dict) and a["data"].get("attach") for a in member["atoms"].values()) and not stubs:
                notes.append(warning("rgroup_attachment_guessed", f"Member {mid} of R{key} marks no attachment point; its first atom is used."))
            rows.append({"object": mid, "attach": attach, "stubs": sorted(stubs)})
        if n in sites and not rows:
            notes.append(warning("rgroup_undefined", f"R{key} has no members.", sites[n]))
        if key in defs and n not in sites:
            notes.append(warning("rgroup_unused", f"R{key} is defined but no atom of the scaffold carries it."))
        groups.append({"n": n, "sites": sites.get(n, []), "members": rows, "occurrence": d.get("occurrence") or ">0",
                       "rest_h": bool(d.get("rest_h")), "if_then": d.get("if_then") if isinstance(d.get("if_then"), int) else None})
    return {"groups": groups, "warnings": notes}


def _choices(group: dict) -> list[tuple]:
    k = len(group["sites"])
    m = len(group["members"])
    counts = occurrence_counts(group["occurrence"], k)
    if not group["rest_h"]:
        counts = [k] if k in counts or not counts else []
    out = []
    for c in counts:
        for chosen in itertools.combinations(range(k), c):
            for picks in itertools.product(range(m), repeat=c):
                row = [None] * k
                for site, pick in zip(chosen, picks):
                    row[site] = pick
                out.append(tuple(row))
    return out


def count(desc: dict) -> int:
    total = 1
    for g in desc["groups"]:
        if not g["sites"]:
            continue
        k, m = len(g["sites"]), len(g["members"])
        counts = occurrence_counts(g["occurrence"], k)
        if not g["rest_h"]:
            counts = [k] if k in counts or not counts else []
        total *= sum(math.comb(k, c) * m ** c for c in counts)
    return total


def _member_mol(member: dict, row: dict, label: int, expansions: dict | None) -> Chem.Mol:
    conv = perceive.prepare(member, expansions)
    mol = Chem.RWMol(conv.mol)
    attach = conv.index[row["attach"][0]]
    for sid in row["stubs"]:
        mol.GetAtomWithIdx(conv.index[sid]).SetAtomMapNum(0)
    if row["stubs"]:
        stub = conv.index[row["stubs"][0]]
        mol.GetAtomWithIdx(stub).SetAtomMapNum(label)
        for extra in sorted((conv.index[s] for s in row["stubs"][1:]), reverse=True):
            mol.RemoveAtom(extra)
    else:
        d = Chem.Atom(0)
        d.SetAtomMapNum(label)
        j = mol.AddAtom(d)
        mol.AddBond(attach, j, Chem.BondType.SINGLE)
    for a in mol.GetAtoms():
        if a.GetAtomicNum() and a.GetAtomMapNum():
            a.SetAtomMapNum(0)
    return mol.GetMol()


def enumerate_structures(frag: dict, members: dict[str, dict], expansions: dict | None = None, limit: int = LIMIT, force: bool = False) -> dict:
    desc = describe(frag, members)
    notes = list(desc["warnings"])
    groups = [g for g in desc["groups"] if g["sites"]]
    if not groups:
        raise ValueError("the fragment has no R-group atoms")
    total = count(desc)
    if total > HARD_LIMIT and not force:
        raise ValueError(f"{total} structures: more than {HARD_LIMIT}; pass force to enumerate anyway")
    conv = perceive.prepare(frag, expansions)
    base = Chem.RWMol(conv.mol)
    for a in base.GetAtoms():
        a.SetAtomMapNum(0)
    site_label = {}
    for g in groups:
        for aid in g["sites"]:
            site_label[aid] = len(site_label) + 1
            base.GetAtomWithIdx(conv.index[aid]).SetAtomMapNum(site_label[aid])
    by_n = {g["n"]: g for g in groups}
    out: list[dict] = []
    seen: set[str] = set()
    truncated = False
    params = Chem.MolzipParams()
    params.label = Chem.MolzipLabel.AtomMapNumber
    for combo in itertools.product(*(_choices(g) for g in groups)):
        if len(out) >= limit:
            truncated = True
            notes.append(warning("enumeration_truncated", f"Only the first {limit} of {total} structures are listed."))
            break
        filled = {g["n"]: any(c is not None for c in row) for g, row in zip(groups, combo)}
        if any(filled[g["n"]] and g["if_then"] in by_n and not filled[g["if_then"]] for g in groups):
            continue
        mol = Chem.RWMol(base)
        parts = Chem.Mol()
        choice: dict[str, list] = {}
        for g, row in zip(groups, combo):
            choice[str(g["n"])] = []
            for aid, pick in zip(g["sites"], row):
                if pick is None:
                    mol.GetAtomWithIdx(conv.index[aid]).SetAtomicNum(1)
                    mol.GetAtomWithIdx(conv.index[aid]).SetAtomMapNum(0)
                    mol.GetAtomWithIdx(conv.index[aid]).SetIsotope(0)
                    choice[str(g["n"])].append("H")
                    continue
                member = g["members"][pick]
                parts = Chem.CombineMols(parts, _member_mol(members[member["object"]], member, site_label[aid], expansions))
                choice[str(g["n"])].append(member["object"])
        try:
            joined = Chem.molzip(Chem.CombineMols(mol, parts), params) if parts.GetNumAtoms() else mol.GetMol()
            joined = Chem.RemoveHs(joined, sanitize=False)
            Chem.SanitizeMol(joined, catchErrors=True)
            smiles = ids.smiles(ids.identifier_mol(joined))
        except Exception as exc:
            notes.append(warning("enumeration_failed", f"One combination could not be built: {exc}"))
            continue
        if smiles in seen:
            continue
        seen.add(smiles)
        out.append({"smiles": smiles, "formula": ids.formula(joined), "choice": choice})
    return {"count": total, "structures": out, "truncated": truncated, "warnings": notes}

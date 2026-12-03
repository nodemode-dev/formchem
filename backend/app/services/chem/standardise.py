import copy
from collections import Counter
from typing import Callable

from rdkit import Chem
from rdkit.Chem.MolStandardize import rdMolStandardize as MS

from app.services import ops as opsmod
from app.services.chem import ENGINE, abbrev, convert, ids, warning
from app.services.model import new_id
from app.services.ops import atom_path, bond_path, object_path

SAN = Chem.SanitizeFlags
KEY = "fc_std"
STEPS: tuple[tuple[str, str, str], ...] = (
    ("cleanup", "Clean up", "Sanitises the structure, fixes hypervalent nitro and perchlorate groups and breaks bonds from metals to N, O and halogens into ions (Chem.Cleanup, rdMolStandardize.MetalDisconnector)."),
    ("normalise", "Normalise functional groups", "Writes nitro, N-oxide, azide, diazo, sulfoxide and similar groups in one form, charge-separated where needed (rdMolStandardize.Normalizer, the MolVS transforms)."),
    ("salts", "Remove salts and solvents", "Removes counter-ions and solvents on the built-in list (halides, alkali metals, water, common acids and solvents), never the last fragment (rdMolStandardize.FragmentRemover)."),
    ("largest", "Keep the largest fragment", "Keeps the largest organic fragment and removes every other piece (rdMolStandardize.LargestFragmentChooser)."),
    ("reionise", "Reionise", "Moves charges so the strongest acid group is the one ionised (rdMolStandardize.Reionizer)."),
    ("neutralise", "Neutralise", "Removes charges by adding or removing hydrogens where the species stays the same; quaternary nitrogen and balanced salts keep their charges (rdMolStandardize.Uncharger)."),
    ("tautomer", "Canonical tautomer", "Replaces the structure by the canonical tautomer of RDKit's scoring rules, for example 2-hydroxypyridine to 2-pyridone; never applied unless chosen (rdMolStandardize.TautomerEnumerator.Canonicalize)."),
    ("isotopes", "Remove isotopes", "Sets every atom to natural abundance, so D becomes H."),
    ("stereo", "Remove stereochemistry", "Removes tetrahedral and double bond stereo, wedges and stereo groups (Chem.RemoveStereochemistry)."),
    ("strip_h", "Remove explicit hydrogens", "Removes drawn H atoms, keeping those with an isotope, a map number or a wedge (Chem.RemoveHs)."),
)
ORDER = tuple(s[0] for s in STEPS)
LABELS = {s[0]: s[1] for s in STEPS}
METHODS = {s[0]: s[2] for s in STEPS}
DEFAULT = ("cleanup", "normalise", "salts", "reionise", "neutralise", "strip_h")
ALIASES = {
    "clean": "cleanup", "metals": "cleanup", "normalize": "normalise", "normalise_groups": "normalise", "groups": "normalise",
    "salt": "salts", "strip_salts": "salts", "solvents": "salts", "fragments": "salts", "largest_fragment": "largest",
    "fragment": "largest", "reionize": "reionise", "neutralize": "neutralise", "uncharge": "neutralise", "charges": "neutralise",
    "tautomers": "tautomer", "canonical_tautomer": "tautomer", "isotope": "isotopes", "stereochemistry": "stereo",
    "hydrogens": "strip_h", "remove_h": "strip_h", "explicit_h": "strip_h", "strip-h": "strip_h", "h": "strip_h",
}
STEREO_FIELDS = ("wedge", "hash", "hollow", "wavy", "either")


def parse_steps(spec: str | list | tuple | None) -> list[str]:
    if spec is None:
        return list(DEFAULT)
    words = spec if isinstance(spec, (list, tuple)) else str(spec).replace(",", " ").split()
    chosen: set[str] = set()
    for raw in words:
        if not isinstance(raw, str):
            raise ValueError("steps must be names")
        word = raw.strip().lower()
        drop = word.startswith("-")
        word = word.lstrip("+-")
        if not word:
            continue
        if word in ("default", "defaults"):
            group = set(DEFAULT)
        elif word == "all":
            group = set(ORDER)
        elif word == "none":
            group = set(ORDER) if drop else set()
            chosen.clear()
        else:
            name = ALIASES.get(word, word)
            if name not in LABELS:
                raise ValueError(f"unknown standardise step {raw}; the steps are {', '.join(ORDER)}")
            group = {name}
        chosen = chosen - group if drop else chosen | group
    return [s for s in ORDER if s in chosen]


def sanitise(mol: Chem.Mol, cleanup: bool = False) -> None:
    ops = SAN.SANITIZE_ALL if cleanup else SAN.SANITIZE_ALL ^ SAN.SANITIZE_CLEANUP
    for _ in range(6):
        failed = Chem.SanitizeMol(mol, ops, catchErrors=True)
        if failed == SAN.SANITIZE_NONE:
            break
        ops ^= failed
    try:
        mol.UpdatePropertyCache(strict=False)
    except Exception:
        pass
    try:
        Chem.GetSymmSSSR(mol)
    except Exception:
        Chem.FastFindRings(mol)


def _cleanup(mol: Chem.Mol) -> Chem.Mol:
    out = Chem.RWMol(mol)
    Chem.Cleanup(out)
    out = Chem.RWMol(MS.MetalDisconnector().Disconnect(out))
    sanitise(out, cleanup=True)
    return out


def _normalise(mol: Chem.Mol) -> Chem.Mol:
    return MS.Normalizer().normalize(mol)


def _salts(mol: Chem.Mol) -> Chem.Mol:
    return MS.FragmentRemover().remove(mol)


def _largest(mol: Chem.Mol) -> Chem.Mol:
    return MS.LargestFragmentChooser(preferOrganic=True).choose(mol)


def _reionise(mol: Chem.Mol) -> Chem.Mol:
    return MS.Reionizer().reionize(mol)


def _neutralise(mol: Chem.Mol) -> Chem.Mol:
    return MS.Uncharger(canonicalOrder=True).uncharge(mol)


def _strip_h(mol: Chem.Mol) -> Chem.Mol:
    params = Chem.RemoveHsParameters()
    params.removeWithWedgedBond = False
    params.removeMapped = False
    params.removeIsotopes = False
    return Chem.RemoveHs(mol, params, sanitize=False)


def _tautomer(mol: Chem.Mol) -> Chem.Mol:
    params = MS.CleanupParameters()
    params.tautomerRemoveSp3Stereo = False
    params.tautomerRemoveBondStereo = False
    params.tautomerRemoveIsotopicHs = False
    return MS.TautomerEnumerator(params).Canonicalize(_strip_h(mol))


def _isotopes(mol: Chem.Mol) -> Chem.Mol:
    out = Chem.Mol(mol)
    for a in out.GetAtoms():
        a.SetIsotope(0)
    return out


def _stereo(mol: Chem.Mol) -> Chem.Mol:
    out = Chem.Mol(mol)
    Chem.RemoveStereochemistry(out)
    for b in out.GetBonds():
        b.SetBondDir(Chem.BondDir.NONE)
    return out


FUNCS: dict[str, Callable[[Chem.Mol], Chem.Mol]] = {
    "cleanup": _cleanup, "normalise": _normalise, "salts": _salts, "largest": _largest, "reionise": _reionise,
    "neutralise": _neutralise, "tautomer": _tautomer, "isotopes": _isotopes, "stereo": _stereo, "strip_h": _strip_h,
}


def smiles(mol: Chem.Mol) -> str:
    return ids.smiles(ids.identifier_mol(mol))


def _pieces(mol: Chem.Mol) -> Counter:
    try:
        parts = Chem.GetMolFrags(mol, asMols=True, sanitizeFrags=False)
    except Exception:
        return Counter()
    return Counter(ids.formula(p) for p in parts)


def _charged(mol: Chem.Mol) -> int:
    return sum(1 for a in mol.GetAtoms() if a.GetFormalCharge())


def _detail(step: str, before: Chem.Mol, after: Chem.Mol) -> str:
    parts = []
    p0, p1 = _pieces(before), _pieces(after)
    if step in ("salts", "largest"):
        gone = p0 - p1
        if gone:
            parts.append("removed " + ", ".join(f"{n} x {f}" if n > 1 else f for f, n in sorted(gone.items())))
    elif sum(p1.values()) > sum(p0.values()):
        parts.append(f"{sum(p1.values()) - sum(p0.values())} metal bond(s) broken into ions")
    h0 = sum(1 for a in before.GetAtoms() if a.GetAtomicNum() == 1)
    h1 = sum(1 for a in after.GetAtoms() if a.GetAtomicNum() == 1)
    if h1 < h0 and step not in ("salts", "largest"):
        parts.append(f"{h0 - h1} explicit H removed")
    c0, c1 = _charged(before), _charged(after)
    if c0 != c1 and step not in ("salts", "largest"):
        parts.append(f"charged atoms {c0} to {c1}")
    i0 = sum(1 for a in before.GetAtoms() if a.GetIsotope())
    if step == "isotopes" and i0:
        parts.append(f"{i0} isotope label(s) removed")
    if step == "tautomer" and not parts:
        parts.append("hydrogens and double bonds moved")
    if step == "stereo":
        parts.append("stereo removed")
    return "; ".join(parts) or "changed"


def _carry(before: Chem.Mol, after: Chem.Mol) -> None:
    lost = [a.GetIdx() for a in after.GetAtoms() if not a.HasProp(KEY)]
    if not lost:
        return

    def skeleton(m: Chem.Mol) -> Chem.Mol:
        rw = Chem.RWMol(m)
        for a in rw.GetAtoms():
            a.SetFormalCharge(0)
            a.SetIsotope(0)
            a.SetIsAromatic(False)
            a.SetNumExplicitHs(0)
            a.SetNoImplicit(True)
            a.SetNumRadicalElectrons(0)
            a.SetChiralTag(Chem.ChiralType.CHI_UNSPECIFIED)
        for b in rw.GetBonds():
            b.SetBondType(Chem.BondType.SINGLE)
            b.SetIsAromatic(False)
        m2 = rw.GetMol()
        m2.UpdatePropertyCache(strict=False)
        Chem.FastFindRings(m2)
        return m2

    known = {a.GetIdx(): a.GetIntProp(KEY) for a in after.GetAtoms() if a.HasProp(KEY)}
    keys = [a.GetIntProp(KEY) if a.HasProp(KEY) else -1 for a in before.GetAtoms()]
    matches = skeleton(before).GetSubstructMatches(skeleton(after), uniquify=False, useChirality=False, maxMatches=256)
    if not matches:
        return
    best = max(matches, key=lambda m: sum(1 for i, k in known.items() if keys[m[i]] == k))
    taken = set(known.values())
    for i in lost:
        k = keys[best[i]]
        if k >= 0 and k not in taken:
            after.GetAtomWithIdx(i).SetIntProp(KEY, k)
            taken.add(k)


def run(mol: Chem.Mol, steps: list[str], track: bool = False) -> tuple[Chem.Mol, list[dict]]:
    cur = mol
    text = smiles(cur)
    report = []
    for step in (s for s in ORDER if s in steps):
        row: dict = {"step": step, "label": LABELS[step], "changed": False, "detail": ""}
        try:
            nxt = FUNCS[step](cur)
            if nxt is None:
                raise ValueError("the step returned nothing")
        except Exception as exc:
            row["error"] = f"{type(exc).__name__}: {exc}"
            report.append(row)
            continue
        if track:
            _carry(cur, nxt)
        after = smiles(nxt)
        if after != text or nxt.GetNumAtoms() != cur.GetNumAtoms():
            row["changed"] = True
            row["detail"] = _detail(step, cur, nxt)
        row["smiles"] = after
        report.append(row)
        cur, text = nxt, after
    return cur, report


def standardise_mol(mol: Chem.Mol, steps: list[str]) -> tuple[Chem.Mol, list[dict]]:
    return run(mol, steps, track=False)


Row = tuple[str, str, bool]


def _prepare(frags: dict[str, dict], expansions: dict | None) -> tuple[Chem.Mol | None, list[Row], list[dict]]:
    combined: Chem.Mol | None = None
    table: list[Row] = []
    notes: list[dict] = []
    for fid, frag in frags.items():
        conv = convert.to_mol(frag, expansions=expansions)
        sanitise(conv.mol)
        convert.assign_stereo(conv)
        notes.extend(w for w in conv.warnings if w.get("code") in ("unknown_label", "bad_expansion"))
        mol = conv.mol.GetMol()
        for a in mol.GetAtoms():
            a.SetIntProp(KEY, len(table) + a.GetIdx())
        table.extend((fid, conv.owner[i], conv.drawn[i]) for i in range(mol.GetNumAtoms()))
        combined = mol if combined is None else Chem.CombineMols(combined, mol)
    return combined, table, notes


class _Sets:
    def __init__(self) -> None:
        self.parent: dict[str, str] = {}

    def find(self, x: str) -> str:
        self.parent.setdefault(x, x)
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x

    def join(self, a: str, b: str) -> None:
        self.parent[self.find(a)] = self.find(b)


def _fresh(prefix: str, used: set[str]) -> str:
    while True:
        i = new_id(prefix)
        if i not in used:
            used.add(i)
            return i


def _atom_changes(rec: dict, a0: Chem.Atom, a1: Chem.Atom) -> dict:
    out: dict = {}
    if a1.GetAtomicNum() and a1.GetAtomicNum() != a0.GetAtomicNum():
        out["element"] = a1.GetSymbol()
    if a1.GetFormalCharge() != a0.GetFormalCharge():
        out["charge"] = a1.GetFormalCharge() or None
    if a1.GetAtomicNum() and a1.GetIsotope() != a0.GetIsotope():
        out["isotope"] = a1.GetIsotope() or None
        if not a1.GetIsotope() and rec.get("label") in ("D", "T"):
            out["label"] = None
    if a1.GetNumRadicalElectrons() != a0.GetNumRadicalElectrons():
        out["radical"] = convert._radical_name(a1.GetNumRadicalElectrons()) if a1.GetNumRadicalElectrons() else None
    return out


def _set(path: list, value) -> dict:
    return {"op": "set", "path": path} if value is None else {"op": "set", "path": path, "value": value}


def _fragment_ops(fid: str, frag: dict, base: Chem.Mol, final: Chem.Mol, table: list[Row], steps: list[str], used: set[str]) -> tuple[list[dict], bool, list[dict]]:
    atoms: dict = frag.get("atoms") or {}
    bonds: dict = frag.get("bonds") or {}
    before = {owner: k for k, (f, owner, drawn) in enumerate(table) if f == fid and drawn}
    after: dict[str, int] = {}
    alive: set[str] = set()
    inner: dict[str, list[int]] = {}
    for a in final.GetAtoms():
        if not a.HasProp(KEY):
            continue
        f, owner, drawn = table[a.GetIntProp(KEY)]
        if f != fid:
            continue
        alive.add(owner)
        if drawn:
            after[owner] = a.GetIdx()
        else:
            inner.setdefault(owner, []).append(a.GetIdx())
    gone = {aid for aid in atoms if aid not in alive}
    if atoms and len(gone) == len(atoms):
        return [], True, []
    notes: list[dict] = []
    hidden = [owner for owner, idx in inner.items()
              if len(idx) != sum(1 for f, o, d in table if f == fid and o == owner and not d)
              or any(final.GetAtomWithIdx(j).GetFormalCharge() != base.GetAtomWithIdx(final.GetAtomWithIdx(j).GetIntProp(KEY)).GetFormalCharge() for j in idx)]
    if hidden:
        notes.append(warning("abbreviation_kept", "Changes inside these abbreviations are not drawn; expand them first to standardise them.", hidden))
    changes: dict[str, dict] = {}
    touched: set[str] = set()
    for aid, j in after.items():
        a0, a1 = base.GetAtomWithIdx(before[aid]), final.GetAtomWithIdx(j)
        found = _atom_changes(atoms[aid], a0, a1)
        if found:
            changes[aid] = found
        if found or a0.GetTotalNumHs() != a1.GetTotalNumHs():
            touched.add(aid)
    systems = _Sets()
    pairs: set[frozenset] = set()
    for b in bonds.values():
        ia, ib = b["a"], b["b"]
        pairs.add(frozenset((ia, ib)))
        if ia not in after or ib not in after:
            continue
        b0 = base.GetBondBetweenAtoms(before[ia], before[ib])
        b1 = final.GetBondBetweenAtoms(after[ia], after[ib])
        if (b0 is not None and b0.GetIsAromatic()) or (b1 is not None and b1.GetIsAromatic()):
            systems.join(ia, ib)
        if b0 is None or b1 is None or b0.GetBondType() != b1.GetBondType():
            touched.update((ia, ib))
    hot = {systems.find(a) for a in touched}
    kek = Chem.RWMol(final)
    try:
        Chem.Kekulize(kek, clearAromaticFlags=True)
        kekulised = True
    except Exception:
        kekulised = False
    ops: list[dict] = []
    new_orders: dict[str, object] = {}
    dropped: set[str] = set()
    for bid, b in sorted(bonds.items()):
        ia, ib = b["a"], b["b"]
        if ia in gone or ib in gone:
            dropped.add(bid)
            continue
        if ia not in after or ib not in after:
            continue
        b1 = final.GetBondBetweenAtoms(after[ia], after[ib])
        if b1 is None:
            dropped.add(bid)
            continue
        b0 = base.GetBondBetweenAtoms(before[ia], before[ib])
        drawn = convert._order_key(b.get("order", 1))
        ring = b1.GetIsAromatic() or (b0 is not None and b0.GetIsAromatic())
        if (ring and systems.find(ia) in hot) or b0 is None or b0.GetBondType() != b1.GetBondType():
            if b1.GetIsAromatic() and (drawn == 1.5 or not kekulised):
                order = 1.5
            else:
                order = convert.RDKIT_TO_ORDER.get((kek if kekulised else final).GetBondWithIdx(b1.GetIdx()).GetBondType(), 1)
            if order != drawn:
                new_orders[bid] = order
                ops.append(_set(bond_path(fid, bid, "order"), order))
        mark = b.get("stereo")
        if mark in STEREO_FIELDS and ("stereo" in steps or new_orders.get(bid, drawn) not in (1, 2)):
            ops.append(_set(bond_path(fid, bid, "stereo"), None))
    added: dict[str, dict] = {}
    for b1 in final.GetBonds():
        ends = []
        for a in (b1.GetBeginAtom(), b1.GetEndAtom()):
            row = table[a.GetIntProp(KEY)] if a.HasProp(KEY) else None
            ends.append(row[1] if row and row[0] == fid and row[2] else None)
        if None in ends or frozenset(ends) in pairs:
            continue
        bid = _fresh("b", used)
        order = convert.RDKIT_TO_ORDER.get((kek if kekulised else final).GetBondWithIdx(b1.GetIdx()).GetBondType(), 1)
        added[bid] = {"id": bid, "a": ends[0], "b": ends[1], "order": order}
        ops.append(_set(bond_path(fid, bid), added[bid]))
    ops.extend(_set(bond_path(fid, bid), None) for bid in sorted(dropped))
    ops.extend(_set(atom_path(fid, aid), None) for aid in sorted(gone))
    for aid, found in sorted(changes.items()):
        ops.extend(_set(atom_path(fid, aid, k), v) for k, v in found.items() if v is not None or k in atoms[aid])
    trial_atoms = {}
    for aid, rec in atoms.items():
        if aid in gone:
            continue
        rec = {**rec, **{k: v for k, v in changes.get(aid, {}).items() if v is not None}}
        for k, v in changes.get(aid, {}).items():
            if v is None:
                rec.pop(k, None)
        trial_atoms[aid] = rec
    near_gone = {x for b in bonds.values() if b["a"] in gone or b["b"] in gone for x in (b["a"], b["b"])} - gone
    check = {aid for aid in after if aid in touched or aid in near_gone or "hydrogens" in atoms[aid]}
    for aid in check:
        trial_atoms[aid] = {k: v for k, v in trial_atoms[aid].items() if k != "hydrogens"}
    trial_bonds = {bid: {**b, "order": new_orders.get(bid, b.get("order", 1))} for bid, b in bonds.items() if bid not in dropped}
    trial_bonds.update(added)
    probe = convert.to_mol({"atoms": trial_atoms, "bonds": trial_bonds}, expand=False)
    try:
        probe.mol.UpdatePropertyCache(strict=False)
    except Exception:
        pass
    for aid in sorted(check):
        want = final.GetAtomWithIdx(after[aid]).GetTotalNumHs()
        got = probe.mol.GetAtomWithIdx(probe.index[aid]).GetTotalNumHs()
        pin = None if got == want else max(0, min(12, want))
        if pin != atoms[aid].get("hydrogens"):
            ops.append(_set(atom_path(fid, aid, "hydrogens"), pin))
        label = atoms[aid].get("label")
        if aid in touched and label and "label" not in changes.get(aid, {}) and abbrev.element_like(label, trial_atoms[aid].get("element", "C")):
            ops.append(_set(atom_path(fid, aid, "label"), None))
    if "stereo" in steps:
        ops.extend(_set(object_path(fid, k), None) for k in ("stereo_groups", "chiral") if k in frag)
    elif gone and frag.get("stereo_groups"):
        kept = [{**g, "atoms": [a for a in g.get("atoms") or [] if a not in gone]} for g in frag["stereo_groups"]]
        ops.append(_set(object_path(fid, "stereo_groups"), [g for g in kept if g["atoms"]] or None))
    return ops, False, notes


def removal_ops(doc: dict, fid: str) -> list[dict]:
    out: list[dict] = []
    for page in doc.get("pages") or []:
        pid = page.get("id")
        if fid in (page.get("order") or []):
            out.append({"op": "del", "path": ["pages", {"id": pid}, "order"], "id": fid})
        for r in page.get("reactions") or []:
            for s in r.get("steps") or []:
                for role in ("reactants", "products", "agents"):
                    if fid in (s.get(role) or []):
                        out.append(_set(["pages", {"id": pid}, "reactions", {"id": r["id"]}, "steps", {"id": s["id"]}, role], [x for x in s[role] if x != fid]))
    for oid, obj in (doc.get("objects") or {}).items():
        if isinstance(obj, dict) and obj.get("kind") == "group" and fid in (obj.get("children") or []):
            if len(obj["children"]) == 1:
                return out + [_set(object_path(fid), None)] + removal_ops(doc, oid)
            out.append({"op": "del", "path": object_path(oid, "children"), "id": fid})
    out.append(_set(object_path(fid), None))
    return out


def _doc_ids(doc: dict | None, frags: dict[str, dict]) -> set[str]:
    out: set[str] = set(frags)
    for frag in frags.values():
        out.update(frag.get("atoms") or {})
        out.update(frag.get("bonds") or {})
    for obj in ((doc or {}).get("objects") or {}).values():
        if isinstance(obj, dict) and obj.get("kind") == "fragment":
            out.update(obj.get("atoms") or {})
            out.update(obj.get("bonds") or {})
    return out


def standardise_fragments(frags: dict[str, dict], steps: list[str], expansions: dict | None = None, doc: dict | None = None) -> dict:
    base, table, notes = _prepare(frags, expansions)
    if base is None or not base.GetNumAtoms():
        raise ValueError("there is no structure to standardise")
    final, report = run(Chem.Mol(base), steps, track=True)
    try:
        final.UpdatePropertyCache(strict=False)
    except Exception:
        pass
    used = _doc_ids(doc, frags)
    work = copy.deepcopy(doc) if doc is not None else None
    ops: list[dict] = []
    removed: list[str] = []
    for fid, frag in frags.items():
        found, empty, extra = _fragment_ops(fid, frag, base, final, table, steps, used)
        notes.extend(extra)
        if not empty:
            ops.extend(found)
            continue
        removed.append(fid)
        if work is None:
            ops.extend(_set(bond_path(fid, bid), None) for bid in sorted(frag.get("bonds") or {}))
            ops.extend(_set(atom_path(fid, aid), None) for aid in sorted(frag.get("atoms") or {}))
            continue
        for op in removal_ops(work, fid):
            ops.append(op)
            opsmod.apply(work, op)
    if removed:
        notes.append(warning("removed", f"{len(removed)} structure(s) removed as salts, solvents or smaller fragments."))
    return {
        "steps": report,
        "before": smiles(base),
        "after": smiles(final),
        "changed": bool(ops),
        "removed": removed,
        "tx": {"label": "Standardise", "ops": ops} if ops else None,
        "warnings": notes,
        "engine": ENGINE,
    }

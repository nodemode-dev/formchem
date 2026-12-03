import itertools
import time

from rdkit import Chem

from app.services.chem import ids as idsmod, perceive, warning
from app.services.chem.reactions import ReactionError
from app.services.chem.rxnio import fragments_in

MODES = ("discard", "keep", "alter", "clear")
MAX_ORDERS = 24
BUDGET_SECONDS = 6.0
TIMEOUT_MS = 3000
POLISH_ATOMS = 80
POLISH_ROUNDS = 6


class _Mol:
    def __init__(self, frag: dict, role: str, expansions: dict | None, keep: bool):
        self.frag = frag
        self.role = role
        self.conv = perceive.prepare(frag, expansions)
        mol = Chem.RWMol(self.conv.mol)
        for a in mol.GetAtoms():
            for prop in idsmod.PRIVATE_PROPS:
                if a.HasProp(prop):
                    a.ClearProp(prop)
            if not keep:
                a.SetAtomMapNum(0)
        try:
            self.block = Chem.MolToMolBlock(mol, kekulize=True)
        except Exception:
            self.block = Chem.MolToMolBlock(mol, kekulize=False)

    def hydrogens(self, idx: int) -> int:
        return self.conv.mol.GetAtomWithIdx(idx).GetTotalNumHs()

    def bonds(self) -> list[tuple[int, int, float, str | None]]:
        return [(b.GetBeginAtomIdx(), b.GetEndAtomIdx(), b.GetBondTypeAsDouble(), self.conv.bond_id(b.GetIdx())) for b in self.conv.mol.GetBonds()]


def _indigo():
    from indigo import Indigo
    ind = Indigo()
    ind.setOption("ignore-stereochemistry-errors", True)
    ind.setOption("aam-timeout", TIMEOUT_MS)
    return ind


def _run(ind, reactants: list[_Mol], products: list[_Mol], mode: str) -> tuple[list[list[int]], list[list[int]]]:
    rxn = ind.createReaction()
    for m in reactants:
        rxn.addReactant(ind.loadMolecule(m.block))
    for m in products:
        rxn.addProduct(ind.loadMolecule(m.block))
    rxn.automap(mode)
    left = [[rxn.atomMappingNumber(a) for a in mol.iterateAtoms()] for mol in rxn.iterateReactants()]
    right = [[rxn.atomMappingNumber(a) for a in mol.iterateAtoms()] for mol in rxn.iterateProducts()]
    return left, right


def _side_bonds(mols: list[_Mol], maps: list[list[int]]) -> dict[frozenset, float]:
    out: dict[frozenset, float] = {}
    for m, nums in zip(mols, maps):
        for i, j, order, _ in m.bonds():
            if nums[i] and nums[j]:
                out[frozenset((nums[i], nums[j]))] = order
    return out


def _score(reactants: list[_Mol], products: list[_Mol], left: list[list[int]], right: list[list[int]]) -> tuple[int, int, int]:
    unmapped = sum(1 for nums in left + right for n in nums if not n)
    a, b = _side_bonds(reactants, left), _side_bonds(products, right)
    edits = len(a.keys() ^ b.keys()) + sum(1 for k in a.keys() & b.keys() if a[k] != b[k])
    h_left = {n: m.hydrogens(i) for m, nums in zip(reactants, left) for i, n in enumerate(nums) if n}
    h_right = {n: m.hydrogens(i) for m, nums in zip(products, right) for i, n in enumerate(nums) if n}
    moved = sum(abs(h_left[n] - h_right[n]) for n in h_left.keys() & h_right.keys())
    return unmapped, edits, moved


def _orders(n_left: int, n_right: int, search: bool):
    if not search:
        return [(tuple(range(n_left)), tuple(range(n_right)))]
    return list(itertools.islice(itertools.product(itertools.permutations(range(n_left)), itertools.permutations(range(n_right))), MAX_ORDERS))


def _best(reactants: list[_Mol], products: list[_Mol], mode: str) -> tuple[list[list[int]], list[list[int]], int]:
    ind = _indigo()
    best = None
    tried = 0
    started = time.monotonic()
    for lo, ro in _orders(len(reactants), len(products), mode == "discard"):
        if tried and time.monotonic() - started > BUDGET_SECONDS:
            break
        tried += 1
        left_p, right_p = _run(ind, [reactants[i] for i in lo], [products[i] for i in ro], mode)
        left = [left_p[lo.index(i)] for i in range(len(reactants))]
        right = [right_p[ro.index(i)] for i in range(len(products))]
        score = _score(reactants, products, left, right)
        if best is None or score < best[0]:
            best = (score, left, right)
    right = _polish(reactants, products, best[1], best[2], best[0]) if mode == "discard" else best[2]
    return best[1], right, tried


def _polish(reactants: list[_Mol], products: list[_Mol], left: list[list[int]], right: list[list[int]], score: tuple) -> list[list[int]]:
    slots = [(mi, ai) for mi, nums in enumerate(right) for ai in range(len(nums))]
    if len(slots) > POLISH_ATOMS:
        return right
    right = [list(nums) for nums in right]
    element = {(mi, ai): products[mi].conv.mol.GetAtomWithIdx(ai).GetAtomicNum() for mi, ai in slots}
    for _ in range(POLISH_ROUNDS):
        better = False
        for (m1, a1), (m2, a2) in itertools.combinations(slots, 2):
            if element[(m1, a1)] != element[(m2, a2)] or right[m1][a1] == right[m2][a2]:
                continue
            right[m1][a1], right[m2][a2] = right[m2][a2], right[m1][a1]
            found = _score(reactants, products, left, right)
            if found < score:
                score, better = found, True
            else:
                right[m1][a1], right[m2][a2] = right[m2][a2], right[m1][a1]
        if not better:
            break
    return right


def _compact(left: list[list[int]], right: list[list[int]]) -> tuple[list[list[int]], list[list[int]]]:
    renumber: dict[int, int] = {}
    for nums in left + right:
        for n in nums:
            if n and n not in renumber:
                renumber[n] = len(renumber) + 1
    return [[renumber.get(n, 0) for n in nums] for nums in left], [[renumber.get(n, 0) for n in nums] for nums in right]


def _centres(reactants: list[_Mol], products: list[_Mol], left: list[list[int]], right: list[list[int]]) -> dict[tuple[str, str], str]:
    a, b = _side_bonds(reactants, left), _side_bonds(products, right)
    marks: dict[tuple[str, str], str] = {}
    for mols, maps, mine, other, gone in ((reactants, left, a, b, "broken"), (products, right, b, a, "formed")):
        for m, nums in zip(mols, maps):
            for i, j, _order, bid in m.bonds():
                if bid is None or not (nums[i] and nums[j]):
                    continue
                key = frozenset((nums[i], nums[j]))
                if key not in other:
                    marks[(m.frag["id"], bid)] = gone
                elif other[key] != mine[key]:
                    marks[(m.frag["id"], bid)] = "order"
    return marks


def _molecules(doc: dict, step: dict, keep: bool) -> tuple[list[_Mol], list[_Mol]]:
    expansions = doc.get("expansions")
    seen: set[str] = set()
    sides: dict[str, list[_Mol]] = {"reactants": [], "products": []}
    for key in sides:
        for oid in step.get(key) or []:
            for frag in fragments_in(doc, oid):
                if frag["id"] not in seen:
                    seen.add(frag["id"])
                    sides[key].append(_Mol(frag, key, expansions, keep))
    return sides["reactants"], sides["products"]


def _set(path: list, old: object, new: object) -> dict | None:
    if new == old:
        return None
    op: dict = {"op": "set", "path": path}
    if new is not None:
        op["value"] = new
    return op


def map_ops(doc: dict, step: dict, mode: str = "discard", centres: bool = True) -> tuple[list[dict], dict]:
    if mode not in MODES:
        raise ReactionError(f"mode must be one of {', '.join(MODES)}")
    if mode == "clear":
        return clear_ops(doc, step, centres)
    reactants, products = _molecules(doc, step, mode != "discard")
    if not reactants or not products:
        raise ReactionError("Mapping needs at least one reactant and one product structure.")
    try:
        left, right, tried = _best(reactants, products, mode)
    except ImportError as exc:
        raise ReactionError(f"Indigo is not available, so atoms cannot be mapped ({exc}).") from exc
    except Exception as exc:
        raise ReactionError(f"The mapper could not map this step: {exc}") from exc
    left, right = _compact(left, right)
    marks = _centres(reactants, products, left, right) if centres else {}
    ops: list[dict] = []
    unmapped = 0
    mapped: set[int] = set()
    for m, nums in zip(reactants + products, left + right):
        fid, atoms = m.frag["id"], m.frag.get("atoms") or {}
        for idx, n in enumerate(nums):
            if not m.conv.drawn[idx]:
                continue
            aid = m.conv.owner[idx]
            if n:
                mapped.add(n)
            else:
                unmapped += 1
            op = _set(["objects", fid, "atoms", aid, "map"], atoms[aid].get("map"), n or None)
            if op:
                ops.append(op)
        if centres:
            for bid, bond in (m.frag.get("bonds") or {}).items():
                op = _set(["objects", fid, "bonds", bid, "reacting"], bond.get("reacting"), marks.get((fid, bid)))
                if op:
                    ops.append(op)
    counts = {k: sum(1 for v in marks.values() if v == k) for k in ("broken", "formed", "order")}
    info = {"mode": mode, "mapped": len(mapped), "unmapped": unmapped, "orders_tried": tried,
            "quality": "complete" if not unmapped else f"partial: {unmapped} unmapped atom{'s' if unmapped != 1 else ''}",
            "centres": counts if centres else None, "warnings": []}
    if any(not all(m.conv.drawn) for m in reactants + products):
        info["warnings"].append(warning("abbreviations_unmapped", "Atoms inside abbreviations take part in the mapping but carry no map number on the drawing."))
    return ops, info


def clear_ops(doc: dict, step: dict, centres: bool = True) -> tuple[list[dict], dict]:
    ops: list[dict] = []
    seen: set[str] = set()
    cleared = 0
    for key in ("reactants", "agents", "products"):
        for oid in step.get(key) or []:
            for frag in fragments_in(doc, oid):
                if frag["id"] in seen:
                    continue
                seen.add(frag["id"])
                for aid, atom in (frag.get("atoms") or {}).items():
                    if "map" in atom:
                        ops.append({"op": "set", "path": ["objects", frag["id"], "atoms", aid, "map"]})
                        cleared += 1
                if centres:
                    for bid, bond in (frag.get("bonds") or {}).items():
                        if "reacting" in bond:
                            ops.append({"op": "set", "path": ["objects", frag["id"], "bonds", bid, "reacting"]})
    return ops, {"mode": "clear", "cleared": cleared}

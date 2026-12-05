import copy
import threading
from collections import OrderedDict
from collections.abc import Callable

from rdkit import Chem

from app import __version__
from app.services import package
from app.services.chem import ENGINE, depict, derive, reactions, rxnio, stoich

STOICH_METHOD = f"FormChem reaction perception and stoichiometry {__version__} (services/chem/reactions.py, stoich.py), masses from {ENGINE}"
MATCH_METHOD = f"RDKit substructure match ({ENGINE}) over each fragment of the scheme"
CACHE_SIZE = 4096

_cache: "OrderedDict[tuple, list[Chem.Mol]]" = OrderedDict()
_lock = threading.Lock()


class SchemeError(ValueError):
    pass


def checked(value: object) -> dict | None:
    if value is None:
        return None
    if not isinstance(value, dict):
        raise SchemeError("A scheme is a FormChem document (document.json) or null.")
    doc = copy.deepcopy(value)
    try:
        package.check(doc, "The scheme")
    except package.PackageError as exc:
        raise SchemeError(str(exc)) from None
    pages = doc.get("pages") or []
    if len(pages) != 1:
        raise SchemeError(f"A scheme holds one page; this document has {len(pages)}.")
    doc.pop("derived", None)
    return doc


def fragments(doc: dict | None) -> list[dict]:
    if not isinstance(doc, dict):
        return []
    return [f for f in derive.fragments_of(doc).values() if f.get("atoms")]


def molecules(doc: dict | None) -> list[Chem.Mol]:
    if not isinstance(doc, dict):
        return []
    expansions = doc.get("expansions") or {}
    out: list[Chem.Mol] = []
    for frag in fragments(doc):
        smiles = derive.derive_fragment(frag, expansions).get("smiles") or ""
        mol = Chem.MolFromSmiles(smiles) if smiles else None
        if mol is not None and mol.GetNumAtoms():
            out.append(mol)
    return out


def cached_molecules(key: tuple, load: Callable[[], str | None]) -> list[Chem.Mol]:
    with _lock:
        hit = _cache.get(key)
        if hit is not None:
            _cache.move_to_end(key)
            return hit
    from app.services.notebook.content import loads
    found = molecules(loads(load(), None))
    with _lock:
        _cache[key] = found
        while len(_cache) > CACHE_SIZE:
            _cache.popitem(last=False)
    return found


def query(text: str) -> Chem.Mol:
    text = (text or "").strip()
    if not text:
        raise SchemeError("Give the substructure as SMILES or SMARTS.")
    mol = Chem.MolFromSmiles(text)
    if mol is None or not mol.GetNumAtoms():
        mol = Chem.MolFromSmarts(text)
    if mol is None or not mol.GetNumAtoms():
        raise SchemeError(f"RDKit could not read {text!r} as SMILES or SMARTS.")
    return mol


def contains(mols: list[Chem.Mol], q: Chem.Mol) -> bool:
    return any(m.HasSubstructMatch(q) for m in mols)


def _steps(doc: dict) -> list[tuple[dict, dict]]:
    used = reactions.used_ids(doc)
    out: list[tuple[dict, dict]] = []
    for page in doc.get("pages") or []:
        if not isinstance(page, dict):
            continue
        found, _ = reactions.perceive_page(doc, page, used)
        for reaction in found:
            for step in reaction.get("steps") or []:
                out.append((reaction, step))
    return out


def stoichiometry(doc: dict | None) -> dict | None:
    if not isinstance(doc, dict) or not fragments(doc):
        return None
    derived = derive.derive_document(doc)
    steps = []
    for reaction, step in _steps(doc):
        try:
            steps.append(stoich.compute(doc, reaction, step, derived))
        except Exception as exc:
            steps.append({"reaction": reaction.get("id"), "step": step.get("id"), "rows": [], "warnings": [{"code": "engine_error", "text": f"The stoichiometry of this step could not be computed: {exc}"}]})
    return {"method": STOICH_METHOD, "steps": steps}


def fchem(doc: dict, title: str) -> bytes:
    out = copy.deepcopy(doc)
    out["title"] = title
    return package.pack(out)


def pictures(doc: dict | None) -> list[str]:
    if not isinstance(doc, dict):
        return []
    out: list[str] = []
    covered: set[str] = set()
    for _, step in _steps(doc):
        try:
            rxn, _ = rxnio.build(doc, step)
            out.append(depict.svg(rxn, transparent=True))
            covered |= {f["id"] for oid in reactions.role_ids(step) for f in rxnio.fragments_in(doc, oid)}
        except Exception:
            continue
    for frag in fragments(doc):
        if frag.get("id") in covered:
            continue
        try:
            mol, _ = rxnio.molecule(doc, frag)
            out.append(depict.svg(mol, transparent=True))
        except Exception:
            continue
    return out

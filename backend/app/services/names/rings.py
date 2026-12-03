from dataclasses import dataclass
from functools import lru_cache

from rdkit import Chem


@dataclass(frozen=True)
class Ring:
    id: str
    smiles: str
    locants: tuple[str, ...]
    name: str
    stem: str
    indicated: str = ""
    yl: str = ""


def _plain(n: int) -> tuple[str, ...]:
    return tuple(str(i + 1) for i in range(n))


FUSED_10 = ("1", "2", "3", "4", "4a", "5", "6", "7", "8", "8a")
FUSED_9 = ("1", "2", "3", "3a", "4", "5", "6", "7", "7a")

RINGS: dict[str, Ring] = {r.id: r for r in (
    Ring("benzene", "c1ccccc1", _plain(6), "benzene", "benzen", yl="phenyl"),
    Ring("pyridine", "n1ccccc1", _plain(6), "pyridine", "pyridin"),
    Ring("pyrimidine", "n1cnccc1", _plain(6), "pyrimidine", "pyrimidin"),
    Ring("pyrazine", "n1ccncc1", _plain(6), "pyrazine", "pyrazin"),
    Ring("pyridazine", "n1ncccc1", _plain(6), "pyridazine", "pyridazin"),
    Ring("1,3,5-triazine", "n1cncnc1", _plain(6), "1,3,5-triazine", "1,3,5-triazin"),
    Ring("furan", "o1cccc1", _plain(5), "furan", "furan"),
    Ring("thiophene", "s1cccc1", _plain(5), "thiophene", "thiophen"),
    Ring("pyrrole", "[nH]1cccc1", _plain(5), "1H-pyrrole", "pyrrol", "1H"),
    Ring("imidazole", "[nH]1cncc1", _plain(5), "1H-imidazole", "imidazol", "1H"),
    Ring("pyrazole", "[nH]1nccc1", _plain(5), "1H-pyrazole", "pyrazol", "1H"),
    Ring("oxazole", "o1cncc1", _plain(5), "1,3-oxazole", "1,3-oxazol"),
    Ring("isoxazole", "o1nccc1", _plain(5), "1,2-oxazole", "1,2-oxazol"),
    Ring("thiazole", "s1cncc1", _plain(5), "1,3-thiazole", "1,3-thiazol"),
    Ring("isothiazole", "s1nccc1", _plain(5), "1,2-thiazole", "1,2-thiazol"),
    Ring("1,2,4-triazole", "[nH]1ncnc1", _plain(5), "1H-1,2,4-triazole", "1,2,4-triazol", "1H"),
    Ring("tetrazole", "[nH]1nnnc1", _plain(5), "1H-tetrazole", "tetrazol", "1H"),
    Ring("naphthalene", "c1cccc2ccccc12", FUSED_10, "naphthalene", "naphthalen"),
    Ring("quinoline", "n1cccc2ccccc12", FUSED_10, "quinoline", "quinolin"),
    Ring("isoquinoline", "c1nccc2ccccc12", FUSED_10, "isoquinoline", "isoquinolin"),
    Ring("quinoxaline", "n1ccnc2ccccc12", FUSED_10, "quinoxaline", "quinoxalin"),
    Ring("quinazoline", "c1ncnc2ccccc12", FUSED_10, "quinazoline", "quinazolin"),
    Ring("indole", "[nH]1ccc2ccccc12", FUSED_9, "1H-indole", "indol", "1H"),
    Ring("benzofuran", "o1ccc2ccccc12", FUSED_9, "1-benzofuran", "1-benzofuran"),
    Ring("benzothiophene", "s1ccc2ccccc12", FUSED_9, "1-benzothiophene", "1-benzothiophen"),
    Ring("benzimidazole", "[nH]1cnc2ccccc12", FUSED_9, "1H-benzimidazole", "benzimidazol", "1H"),
    Ring("benzoxazole", "o1cnc2ccccc12", FUSED_9, "1,3-benzoxazole", "1,3-benzoxazol"),
    Ring("benzothiazole", "s1cnc2ccccc12", FUSED_9, "1,3-benzothiazole", "1,3-benzothiazol"),
    Ring("indazole", "[nH]1ncc2ccccc12", FUSED_9, "1H-indazole", "indazol", "1H"),
    Ring("purine", "n1cnc2c(c1)nc[nH]2", ("1", "2", "3", "4", "5", "6", "7", "8", "9"), "9H-purine", "purin", "9H"),
    Ring("piperidine", "N1CCCCC1", _plain(6), "piperidine", "piperidin"),
    Ring("piperazine", "N1CCNCC1", _plain(6), "piperazine", "piperazin"),
    Ring("morpholine", "O1CCNCC1", _plain(6), "morpholine", "morpholin"),
    Ring("thiomorpholine", "S1CCNCC1", _plain(6), "thiomorpholine", "thiomorpholin"),
    Ring("pyrrolidine", "N1CCCC1", _plain(5), "pyrrolidine", "pyrrolidin"),
    Ring("imidazolidine", "N1CNCC1", _plain(5), "imidazolidine", "imidazolidin"),
    Ring("oxolane", "O1CCCC1", _plain(5), "oxolane", "oxolan"),
    Ring("thiolane", "S1CCCC1", _plain(5), "thiolane", "thiolan"),
    Ring("oxane", "O1CCCCC1", _plain(6), "oxane", "oxan"),
    Ring("1,4-dioxane", "O1CCOCC1", _plain(6), "1,4-dioxane", "1,4-dioxan"),
    Ring("1,3-dioxane", "O1COCCC1", _plain(6), "1,3-dioxane", "1,3-dioxan"),
    Ring("1,3-dioxolane", "O1COCC1", _plain(5), "1,3-dioxolane", "1,3-dioxolan"),
    Ring("oxirane", "O1CC1", _plain(3), "oxirane", "oxiran"),
    Ring("aziridine", "N1CC1", _plain(3), "aziridine", "aziridin"),
    Ring("thiirane", "S1CC1", _plain(3), "thiirane", "thiiran"),
    Ring("oxetane", "O1CCC1", _plain(4), "oxetane", "oxetan"),
    Ring("azetidine", "N1CCC1", _plain(4), "azetidine", "azetidin"),
    Ring("azepane", "N1CCCCCC1", _plain(7), "azepane", "azepan"),
)}

ALIASES: dict[str, str] = {
    "1,3-oxazole": "oxazole", "1,2-oxazole": "isoxazole", "1,3-thiazole": "thiazole", "1,2-thiazole": "isothiazole",
    "tetrahydrofuran": "oxolane", "thf": "oxolane", "tetrahydropyran": "oxane", "tetrahydrothiophene": "thiolane",
    "dioxane": "1,4-dioxane", "p-dioxane": "1,4-dioxane", "1-benzofuran": "benzofuran", "1-benzothiophene": "benzothiophene",
    "benzo[b]thiophene": "benzothiophene", "benzo[b]furan": "benzofuran", "1,3-benzoxazole": "benzoxazole",
    "1,3-benzothiazole": "benzothiazole", "s-triazine": "1,3,5-triazine", "ethylene oxide": "oxirane",
    "pyrrolidin": "pyrrolidine", "hexahydropyridine": "piperidine",
}


def names_for(ring_id: str) -> list[str]:
    r = RINGS[ring_id]
    out = {r.id, r.name.lower()}
    out.update(a for a, target in ALIASES.items() if target == ring_id)
    return sorted(out, key=len, reverse=True)


@dataclass(frozen=True)
class Template:
    ring: Ring
    mol: Chem.Mol
    kekule: Chem.Mol
    indicated_atoms: frozenset[int]


@lru_cache(maxsize=None)
def template(ring_id: str) -> Template:
    r = RINGS[ring_id]
    mol = Chem.MolFromSmiles(r.smiles)
    if mol is None or mol.GetNumAtoms() != len(r.locants):
        raise ValueError(f"ring template {ring_id} does not match its locants")
    kek = Chem.RWMol(mol)
    Chem.Kekulize(kek, clearAromaticFlags=True)
    hs = frozenset(a.GetIdx() for a in mol.GetAtoms() if a.GetSymbol() == "N" and a.GetIsAromatic() and a.GetTotalNumHs() > 0)
    return Template(r, mol, kek.GetMol(), hs)


@lru_cache(maxsize=None)
def _forms() -> tuple[tuple[str, str], ...]:
    out = set()
    for rid in RINGS:
        for n in names_for(rid):
            out.add((n, rid))
            if n.endswith("e"):
                out.add((n[:-1], rid))
    return tuple(sorted(out, key=lambda x: -len(x[0])))


def lookup(text: str, at: int = 0) -> list[tuple[str, int]]:
    return [(rid, at + len(form)) for form, rid in _forms() if text.startswith(form, at)]

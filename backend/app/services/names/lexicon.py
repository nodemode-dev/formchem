from dataclasses import dataclass

STEMS = {
    "meth": 1, "eth": 2, "prop": 3, "but": 4, "pent": 5, "hex": 6, "hept": 7, "oct": 8, "non": 9, "dec": 10,
    "undec": 11, "dodec": 12, "tridec": 13, "tetradec": 14, "pentadec": 15, "hexadec": 16, "heptadec": 17,
    "octadec": 18, "nonadec": 19, "icos": 20, "eicos": 20,
}
STEM_OF = {n: s for s, n in STEMS.items() if s != "eicos"}
MAX_CHAIN = 20

MULT = {"di": 2, "tri": 3, "tetra": 4, "penta": 5, "hexa": 6, "hepta": 7, "octa": 8, "nona": 9, "deca": 10}
MULT_OF = {n: s for s, n in MULT.items()}
BIS = {"bis": 2, "tris": 3, "tetrakis": 4, "pentakis": 5, "hexakis": 6}
BIS_OF = {n: s for s, n in BIS.items()}

SHORT_ALKOXY = {"meth": 1, "eth": 2, "prop": 3, "but": 4}

ITALIC = ("tert-", "sec-", "t-", "s-", "n-", "cis-", "trans-")


@dataclass(frozen=True)
class Group:
    smiles: str
    order: int = 1
    prefixable: tuple[int, ...] = ()
    locants: tuple[tuple[str, int], ...] = ()

    def locant_map(self) -> dict[str, int]:
        return dict(self.locants)


def _ring6(start: int) -> tuple[tuple[str, int], ...]:
    return tuple((str(n + 1), start + n) for n in range(6))


PHENYL_LOCS = _ring6(0)

GROUPS: dict[str, Group] = {
    "fluoro": Group("F"), "chloro": Group("Cl"), "bromo": Group("Br"), "iodo": Group("I"),
    "hydroxy": Group("O"), "oxo": Group("O", 2), "thioxo": Group("S", 2),
    "amino": Group("N", 1, (0,), (("n", 0),)), "imino": Group("N", 2, (0,), (("n", 0),)),
    "nitro": Group("[N+](=O)[O-]"), "nitroso": Group("N=O"), "cyano": Group("C#N"), "azido": Group("N=[N+]=[N-]"),
    "formyl": Group("C=O"), "carboxy": Group("C(=O)O"), "carbamoyl": Group("C(N)=O", 1, (1,), (("n", 1),)),
    "carbonyl": Group("C=O", 1, (0,)), "oxy": Group("O", 1, (0,)), "sulfanyl": Group("S", 1, (0,)), "mercapto": Group("S"),
    "sulfinyl": Group("S=O", 1, (0,)), "sulfonyl": Group("S(=O)=O", 1, (0,)), "sulfo": Group("S(=O)(=O)O"),
    "sulfamoyl": Group("S(N)(=O)=O", 1, (1,), (("n", 1),)), "silyl": Group("[SiH3]", 1, (0,)),
    "methylidene": Group("C", 2, (0,)), "ethylidene": Group("CC", 2),
    "vinyl": Group("C=C"), "allyl": Group("CC=C"), "propargyl": Group("CC#C"), "isopropenyl": Group("C(C)=C"),
    "isopropyl": Group("C(C)C"), "isobutyl": Group("CC(C)C"), "sec-butyl": Group("C(C)CC"), "s-butyl": Group("C(C)CC"),
    "tert-butyl": Group("C(C)(C)C"), "t-butyl": Group("C(C)(C)C"), "isopentyl": Group("CCC(C)C"), "neopentyl": Group("CC(C)(C)C"),
    "isopropoxy": Group("OC(C)C"), "isobutoxy": Group("OCC(C)C"), "sec-butoxy": Group("OC(C)CC"), "tert-butoxy": Group("OC(C)(C)C"),
    "t-butoxy": Group("OC(C)(C)C"), "phenoxy": Group("Oc1ccccc1", 1, (), _ring6(1)),
    "acetyl": Group("C(C)=O"), "propionyl": Group("C(=O)CC"), "butyryl": Group("C(=O)CCC"),
    "benzoyl": Group("C(=O)c1ccccc1", 1, (), tuple((str(n + 1), 2 + n) for n in range(6))),
    "acetoxy": Group("OC(C)=O"), "acetyloxy": Group("OC(C)=O"), "acetamido": Group("NC(C)=O"),
    "phenyl": Group("c1ccccc1", 1, (), PHENYL_LOCS), "benzyl": Group("Cc1ccccc1", 1, (), _ring6(1)),
    "phenethyl": Group("CCc1ccccc1"), "trityl": Group("C(c1ccccc1)(c1ccccc1)c1ccccc1"),
    "anilino": Group("Nc1ccccc1", 1, (0,), (("n", 0),) + _ring6(1)), "morpholino": Group("N1CCOCC1"), "piperidino": Group("N1CCCCC1"),
    "o-tolyl": Group("c1ccccc1C"), "m-tolyl": Group("c1cccc(C)c1"), "p-tolyl": Group("c1ccc(C)cc1"),
    "tosyl": Group("S(=O)(=O)c1ccc(C)cc1"), "mesyl": Group("S(C)(=O)=O"), "trifyl": Group("S(=O)(=O)C(F)(F)F"),
    "tert-butoxycarbonyl": Group("C(=O)OC(C)(C)C"), "benzyloxycarbonyl": Group("C(=O)OCc1ccccc1"),
}

YL_ALIASES = {
    "pyridyl": "pyridine", "furyl": "furan", "thienyl": "thiophene", "naphthyl": "naphthalene", "pyrrolyl": "pyrrole",
    "imidazolyl": "imidazole", "indolyl": "indole", "quinolyl": "quinoline", "pyrimidinyl": "pyrimidine",
    "piperidyl": "piperidine", "piperidinyl": "piperidine", "pyrrolidinyl": "pyrrolidine", "morpholinyl": "morpholine",
    "piperazinyl": "piperazine", "thiazolyl": "thiazole", "oxazolyl": "oxazole",
}


@dataclass(frozen=True)
class Suffix:
    groups: tuple[tuple[str, int], ...]
    terminal: bool = False
    not_terminal: bool = False
    n_atom: tuple[int, int] | None = None
    ester_atom: tuple[int, int] | None = None
    rank: int = 0


SUFFIXES: dict[str, Suffix] = {
    "oic acid": Suffix((("O", 2), ("O", 1)), terminal=True, rank=100),
    "ic acid": Suffix((("O", 2), ("O", 1)), terminal=True, rank=100),
    "carboxylic acid": Suffix((("C(=O)O", 1),), rank=100),
    "sulfonic acid": Suffix((("S(=O)(=O)O", 1),), rank=95),
    "oate": Suffix((("O", 2), ("O", 1)), terminal=True, ester_atom=(1, 0), rank=90),
    "ate": Suffix((("O", 2), ("O", 1)), terminal=True, ester_atom=(1, 0), rank=90),
    "carboxylate": Suffix((("C(=O)O", 1),), ester_atom=(0, 2), rank=90),
    "oyl chloride": Suffix((("O", 2), ("Cl", 1)), terminal=True, rank=85),
    "oyl bromide": Suffix((("O", 2), ("Br", 1)), terminal=True, rank=85),
    "oyl fluoride": Suffix((("O", 2), ("F", 1)), terminal=True, rank=85),
    "carbonyl chloride": Suffix((("C(=O)Cl", 1),), rank=85),
    "sulfonyl chloride": Suffix((("S(=O)(=O)Cl", 1),), rank=84),
    "amide": Suffix((("O", 2), ("N", 1)), terminal=True, n_atom=(1, 0), rank=80),
    "carboxamide": Suffix((("C(N)=O", 1),), n_atom=(0, 1), rank=80),
    "sulfonamide": Suffix((("S(N)(=O)=O", 1),), n_atom=(0, 1), rank=79),
    "nitrile": Suffix((("N", 3),), terminal=True, rank=70),
    "carbonitrile": Suffix((("C#N", 1),), rank=70),
    "al": Suffix((("O", 2),), terminal=True, rank=60),
    "carbaldehyde": Suffix((("C=O", 1),), rank=60),
    "one": Suffix((("O", 2),), not_terminal=True, rank=50),
    "ol": Suffix((("O", 1),), rank=40),
    "thiol": Suffix((("S", 1),), rank=35),
    "amine": Suffix((("N", 1),), n_atom=(0, 0), rank=30),
    "imine": Suffix((("N", 2),), n_atom=(0, 0), rank=25),
}

ACID_WORDS = ("oic acid", "ic acid", "carboxylic acid", "sulfonic acid")


@dataclass(frozen=True)
class Retained:
    base: str
    suffix: str | None = None
    prefix: str | None = None
    size: int = 0


RETAINED: dict[str, Retained] = {
    "phenol": Retained("benzene", "ol"),
    "aniline": Retained("benzene", "amine"),
    "toluene": Retained("benzene", prefix="methyl"),
    "anisole": Retained("benzene", prefix="methoxy"),
    "benzoic acid": Retained("benzene", "carboxylic acid"),
    "benzoate": Retained("benzene", "carboxylate"),
    "benzaldehyde": Retained("benzene", "carbaldehyde"),
    "benzonitrile": Retained("benzene", "carbonitrile"),
    "benzamide": Retained("benzene", "carboxamide"),
    "benzoyl chloride": Retained("benzene", "carbonyl chloride"),
    "acetic acid": Retained("chain", "oic acid", size=2),
    "acetate": Retained("chain", "oate", size=2),
    "acetamide": Retained("chain", "amide", size=2),
    "acetonitrile": Retained("chain", "nitrile", size=2),
    "acetaldehyde": Retained("chain", "al", size=2),
    "acetyl chloride": Retained("chain", "oyl chloride", size=2),
    "formic acid": Retained("chain", "oic acid", size=1),
    "formate": Retained("chain", "oate", size=1),
    "formamide": Retained("chain", "amide", size=1),
    "formaldehyde": Retained("chain", "al", size=1),
}

CLASS_WORDS = {
    "alcohol": ("O", 1), "chloride": ("Cl", 1), "bromide": ("Br", 1), "iodide": ("I", 1), "fluoride": ("F", 1),
    "cyanide": ("C#N", 1), "ether": ("O", 2), "ketone": ("C=O", 2), "sulfide": ("S", 2), "amine": ("N", 3),
}

CATIONS = {"lithium": "[Li+]", "sodium": "[Na+]", "potassium": "[K+]", "cesium": "[Cs+]", "caesium": "[Cs+]", "ammonium": "[NH4+]"}

ORTHO_META_PARA = {"o": 2, "ortho": 2, "m": 3, "meta": 3, "p": 4, "para": 4}

ELEMENTS = frozenset({"C", "H", "N", "O", "S", "F", "Cl", "Br", "I"})
VALENCE = {"C": 4, "N": 3, "O": 2, "S": 2, "F": 1, "Cl": 1, "Br": 1, "I": 1, "Si": 4}

HALO = {"F": "fluoro", "Cl": "chloro", "Br": "bromo", "I": "iodo"}

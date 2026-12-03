import re
from functools import lru_cache

from rdkit import Chem

from app.services.model import ELEMENTS

ABBREVIATIONS: dict[str, tuple[str, str]] = {
    "Me": ("*C", "Me"),
    "Et": ("*CC", "Et"),
    "Pr": ("*CCC", "Pr"),
    "nPr": ("*CCC", "nPr"),
    "iPr": ("*C(C)C", "iPr"),
    "Bu": ("*CCCC", "Bu"),
    "nBu": ("*CCCC", "nBu"),
    "iBu": ("*CC(C)C", "iBu"),
    "sBu": ("*C(C)CC", "sBu"),
    "tBu": ("*C(C)(C)C", "tBu"),
    "Np": ("*CC(C)(C)C", "Np"),
    "Cy": ("*C1CCCCC1", "Cy"),
    "Ph": ("*c1ccccc1", "Ph"),
    "Bn": ("*Cc1ccccc1", "Bn"),
    "Bz": ("*C(=O)c1ccccc1", "Bz"),
    "Ac": ("*C(C)=O", "Ac"),
    "Piv": ("*C(=O)C(C)(C)C", "Piv"),
    "Tr": ("*C(c1ccccc1)(c1ccccc1)c1ccccc1", "Tr"),
    "PMB": ("*Cc1ccc(OC)cc1", "PMB"),
    "MOM": ("*COC", "MOM"),
    "THP": ("*C1CCCCO1", "THP"),
    "Boc": ("*C(=O)OC(C)(C)C", "Boc"),
    "Cbz": ("*C(=O)OCc1ccccc1", "Cbz"),
    "Fmoc": ("*C(=O)OCC1c2ccccc2-c2ccccc21", "Fmoc"),
    "Ts": ("*S(=O)(=O)c1ccc(C)cc1", "Ts"),
    "Ms": ("*S(C)(=O)=O", "Ms"),
    "Tf": ("*S(=O)(=O)C(F)(F)F", "Tf"),
    "TMS": ("*[Si](C)(C)C", "TMS"),
    "TES": ("*[Si](CC)(CC)CC", "TES"),
    "TBS": ("*[Si](C)(C)C(C)(C)C", "TBS"),
    "TBDMS": ("*[Si](C)(C)C(C)(C)C", "TBDMS"),
    "TIPS": ("*[Si](C(C)C)(C(C)C)C(C)C", "TIPS"),
    "TBDPS": ("*[Si](c1ccccc1)(c1ccccc1)C(C)(C)C", "TBDPS"),
    "OMe": ("*OC", "MeO"),
    "OEt": ("*OCC", "EtO"),
    "OPh": ("*Oc1ccccc1", "PhO"),
    "OBn": ("*OCc1ccccc1", "BnO"),
    "OAc": ("*OC(C)=O", "AcO"),
    "OBz": ("*OC(=O)c1ccccc1", "BzO"),
    "OBoc": ("*OC(=O)OC(C)(C)C", "BocO"),
    "OTs": ("*OS(=O)(=O)c1ccc(C)cc1", "TsO"),
    "OMs": ("*OS(C)(=O)=O", "MsO"),
    "OTf": ("*OS(=O)(=O)C(F)(F)F", "TfO"),
    "OTMS": ("*O[Si](C)(C)C", "TMSO"),
    "OTBS": ("*O[Si](C)(C)C(C)(C)C", "TBSO"),
    "OTIPS": ("*O[Si](C(C)C)(C(C)C)C(C)C", "TIPSO"),
    "OTBDPS": ("*O[Si](c1ccccc1)(c1ccccc1)C(C)(C)C", "TBDPSO"),
    "OMOM": ("*OCOC", "MOMO"),
    "OTHP": ("*OC1CCCCO1", "THPO"),
    "OPMB": ("*OCc1ccc(OC)cc1", "PMBO"),
    "SMe": ("*SC", "MeS"),
    "SPh": ("*Sc1ccccc1", "PhS"),
    "NMe2": ("*N(C)C", "Me2N"),
    "NEt2": ("*N(CC)CC", "Et2N"),
    "NHMe": ("*NC", "MeHN"),
    "NHAc": ("*NC(C)=O", "AcHN"),
    "NHBoc": ("*NC(=O)OC(C)(C)C", "BocHN"),
    "NHCbz": ("*NC(=O)OCc1ccccc1", "CbzHN"),
    "NHFmoc": ("*NC(=O)OCC1c2ccccc2-c2ccccc21", "FmocHN"),
    "NHTs": ("*NS(=O)(=O)c1ccc(C)cc1", "TsHN"),
    "NO2": ("*[N+](=O)[O-]", "O2N"),
    "CN": ("*C#N", "NC"),
    "CF3": ("*C(F)(F)F", "F3C"),
    "CCl3": ("*C(Cl)(Cl)Cl", "Cl3C"),
    "CHO": ("*C=O", "OHC"),
    "COOH": ("*C(=O)O", "HOOC"),
    "CO2H": ("*C(=O)O", "HO2C"),
    "CO2Me": ("*C(=O)OC", "MeO2C"),
    "CO2Et": ("*C(=O)OCC", "EtO2C"),
    "CO2tBu": ("*C(=O)OC(C)(C)C", "tBuO2C"),
    "COMe": ("*C(C)=O", "MeOC"),
    "CONH2": ("*C(N)=O", "H2NOC"),
    "SO2Cl": ("*S(=O)(=O)Cl", "ClO2S"),
    "SO3H": ("*S(=O)(=O)O", "HO3S"),
    "N3": ("*N=[N+]=[N-]", "N3"),
}

ELEMENT_COLLISIONS = {"Ac", "Pr", "Np"}

_ELEMENT_LIKE = re.compile(r"^\d*(H\d*)?([A-Z][a-z]?)(H\d*)?(\d*[+-]+\d*)?$")


def element_like(label: str, element: str) -> bool:
    if element == "H" and label in ("D", "T"):
        return True
    m = _ELEMENT_LIKE.match(label)
    return bool(m) and m.group(2) == element


def resolve(label: str | None, element: str, neighbour_elements: list[str]) -> str | None:
    if not label or label not in ABBREVIATIONS:
        return None
    if label == element and label in ELEMENTS:
        if label not in ELEMENT_COLLISIONS:
            return None
        if label == "Np" and neighbour_elements != ["C"]:
            return None
    elif element != "*" and element_like(label, element):
        return None
    return ABBREVIATIONS[label][0]


def reversed_label(label: str) -> str:
    entry = ABBREVIATIONS.get(label)
    return entry[1] if entry else label


@lru_cache(maxsize=256)
def template(smiles: str) -> Chem.Mol:
    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        raise ValueError(f"bad abbreviation template {smiles}")
    return mol

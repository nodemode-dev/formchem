from app.services.xtb import XtbError

ALPB: tuple[tuple[str, str], ...] = (
    ("acetone", "Acetone"),
    ("acetonitrile", "Acetonitrile"),
    ("aniline", "Aniline"),
    ("benzaldehyde", "Benzaldehyde"),
    ("benzene", "Benzene"),
    ("ch2cl2", "Dichloromethane"),
    ("chcl3", "Chloroform"),
    ("cs2", "Carbon disulfide"),
    ("dioxane", "1,4-Dioxane"),
    ("dmf", "N,N-Dimethylformamide"),
    ("dmso", "Dimethyl sulfoxide"),
    ("ether", "Diethyl ether"),
    ("ethylacetate", "Ethyl acetate"),
    ("furane", "Furan"),
    ("hexandecane", "Hexadecane"),
    ("hexane", "n-Hexane"),
    ("methanol", "Methanol"),
    ("nitromethane", "Nitromethane"),
    ("octanol", "1-Octanol"),
    ("woctanol", "1-Octanol (wet)"),
    ("phenol", "Phenol"),
    ("toluene", "Toluene"),
    ("thf", "Tetrahydrofuran"),
    ("water", "Water"),
)
NAMES = {key: label for key, label in ALPB}
ALIASES = {"dcm": "ch2cl2", "dichloromethane": "ch2cl2", "chloroform": "chcl3", "dimethylsulfoxide": "dmso", "diethylether": "ether",
           "furan": "furane", "hexadecane": "hexandecane", "tetrahydrofuran": "thf", "h2o": "water", "meoh": "methanol", "etoac": "ethylacetate",
           "mecn": "acetonitrile", "acn": "acetonitrile"}


def solvent_of(value: object) -> str | None:
    if value is None or value == "" or value == "none" or value is False:
        return None
    if isinstance(value, str):
        key = value.strip().lower().replace(" ", "").replace("-", "").replace(",", "")
        key = ALIASES.get(key, key)
        if key in NAMES:
            return key
    raise XtbError(f"solvent must be one of {', '.join(NAMES)} (ALPB), or none for the gas phase")


def label(key: str | None) -> str:
    return f"ALPB ({NAMES[key]})" if key else "gas phase"


def listing() -> list[dict]:
    return [{"id": key, "label": name} for key, name in ALPB]

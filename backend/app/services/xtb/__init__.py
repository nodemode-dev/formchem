HARTREE_KCAL = 627.509474
EV_DIGITS = 4
EH_DIGITS = 8
XTB_HOME = "https://github.com/grimme-lab/xtb"
CREST_HOME = "https://github.com/crest-lab/crest"
LICENCE = "LGPL-3.0"
SETTING_XTB = "xtbPath"
SETTING_CREST = "crestPath"
SETTING_THREADS = "xtbThreads"
MAX_THREADS = 256
METHODS = {"gfn2": "GFN2-xTB", "gfnff": "GFN-FF"}
OPT_LEVELS = ("crude", "sloppy", "loose", "lax", "normal", "tight", "vtight", "extreme")
XTB_LIMIT = 600
CREST_LIMIT = 3600
MAX_LIMIT = 7 * 24 * 3600
TAIL_LINES = 20


class XtbError(ValueError):
    def __init__(self, message: str, status: int = 422):
        super().__init__(message)
        self.status = status


def method_of(value: object, default: str = "gfn2") -> str:
    if value is None or value == "":
        return default
    if isinstance(value, str):
        key = value.strip().lower().replace("-", "").replace("_", "").replace(" ", "")
        for name, label in METHODS.items():
            if key in (name, label.lower().replace("-", "")):
                return name
    raise XtbError("method must be gfn2 (GFN2-xTB) or gfnff (GFN-FF)")


def kcal(hartree: float) -> float:
    return hartree * HARTREE_KCAL

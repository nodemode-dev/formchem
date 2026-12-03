from app.services.chem import ENGINE, warning

EMBED = "ETKDGv3"
METHODS = ("MMFF94", "MMFF94s", "UFF")
MMFF_ELEMENTS = frozenset(("H", "C", "N", "O", "F", "Si", "P", "S", "Cl", "Br", "I", "Li", "Na", "K", "Mg", "Ca", "Fe", "Zn", "Cu"))
SEED = 61453
MAX_ITERS = 2000
GRADIENT = 0.01
MAX_ATOMS = 1500
COORD_DIGITS = 4
ENERGY_DIGITS = 4
KCAL_K = 0.0019872041
TEMPERATURE = 298.15

__all__ = ["ENGINE", "EMBED", "METHODS", "SEED", "ThreeDError", "warning"]


class ThreeDError(ValueError):
    def __init__(self, message: str, status: int = 422):
        super().__init__(message)
        self.status = status


def method_of(value: object, default: str = "MMFF94") -> str:
    if value is None:
        return default
    if isinstance(value, str):
        for name in METHODS:
            if value.lower() == name.lower():
                return name
    raise ThreeDError(f"method must be one of {', '.join(METHODS)}")


def rounded(value: float | None, digits: int = ENERGY_DIGITS) -> float | None:
    if value is None:
        return None
    return round(float(value), digits)

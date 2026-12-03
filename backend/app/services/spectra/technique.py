import re

TECHNIQUES = ("ir", "raman", "uvvis", "ms", "nmr")
CONTINUOUS, STICKS, FID = "continuous", "sticks", "fid"
INCREASING, DECREASING = "increasing", "decreasing"
TRANSMITTANCE, ABSORBANCE = "transmittance", "absorbance"

X_UNITS = {
    "1/CM": "cm-1", "CM-1": "cm-1", "CM^-1": "cm-1", "WAVENUMBER": "cm-1", "WAVENUMBERS": "cm-1",
    "NANOMETERS": "nm", "NANOMETER": "nm", "NM": "nm",
    "MICROMETERS": "um", "MICROMETER": "um", "MICRONS": "um", "UM": "um",
    "HZ": "Hz", "HERTZ": "Hz", "PPM": "ppm",
    "M/Z": "m/z", "MZ": "m/z", "DALTONS": "m/z", "DA": "m/z", "AMU": "m/z",
    "SECONDS": "s", "SECOND": "s", "SEC": "s", "S": "s",
}

Y_QUANTITY = (
    ("TRANSMIT", TRANSMITTANCE), ("%T", TRANSMITTANCE), ("ABSORB", ABSORBANCE), ("REFLECT", "reflectance"),
    ("KUBELKA", "kubelka-munk"), ("ABUNDANCE", "abundance"), ("RELATIVE INTENSITY", "abundance"),
)

Y_AXES = {
    TRANSMITTANCE: ("Transmittance (%)", "%"),
    ABSORBANCE: ("Absorbance", ""),
    "reflectance": ("Reflectance", ""),
    "kubelka-munk": ("Kubelka-Munk", ""),
    "abundance": ("Relative abundance", ""),
    "intensity": ("Intensity", ""),
}

X_AXES = {
    ("ir", "cm-1"): ("Wavenumber (cm-1)", "wavenumber"),
    ("ir", "um"): ("Wavelength (um)", "wavelength"),
    ("ir", "nm"): ("Wavelength (nm)", "wavelength"),
    ("raman", "cm-1"): ("Raman shift (cm-1)", "raman shift"),
    ("uvvis", "nm"): ("Wavelength (nm)", "wavelength"),
    ("uvvis", "um"): ("Wavelength (um)", "wavelength"),
    ("uvvis", "cm-1"): ("Wavenumber (cm-1)", "wavenumber"),
    ("ms", "m/z"): ("m/z", "m/z"),
    ("nmr", "ppm"): ("Chemical shift (ppm)", "chemical shift"),
    ("nmr", "Hz"): ("Frequency (Hz)", "frequency"),
    ("nmr", "s"): ("Time (s)", "time"),
}


def x_unit(raw: str) -> str:
    key = re.sub(r"\s+", "", raw or "").upper()
    return X_UNITS.get(key, raw.strip() if raw else "")


def y_quantity(raw: str, technique: str | None) -> str:
    key = (raw or "").upper()
    for mark, quantity in Y_QUANTITY:
        if mark in key:
            return quantity
    return "abundance" if technique == "ms" else "intensity"


def of(data_type: str, unit: str) -> str | None:
    kind = (data_type or "").upper()
    if "NMR" in kind:
        return "nmr"
    if "RAMAN" in kind:
        return "raman"
    if "MASS" in kind or kind.startswith("MS"):
        return "ms"
    if "UV" in kind or "VIS" in kind or "ULTRAVIOLET" in kind:
        return "uvvis"
    if "INFRARED" in kind or re.search(r"\bIR\b", kind) or "FTIR" in kind:
        return "ir"
    return {"cm-1": "ir", "um": "ir", "nm": "uvvis", "m/z": "ms", "ppm": "nmr", "Hz": "nmr"}.get(unit)


def nucleus(raw: str) -> str | None:
    found = re.sub(r"[\^\s]", "", raw or "")
    m = re.fullmatch(r"(\d+)([A-Za-z]{1,2})", found)
    if m:
        return m.group(1) + m.group(2).capitalize()
    m = re.fullmatch(r"([A-Za-z]{1,2})(\d+)", found)
    return m.group(2) + m.group(1).capitalize() if m else None


def direction(technique: str | None, unit: str, kind: str) -> str:
    if kind == FID:
        return INCREASING
    if technique in ("ir", "raman") and unit == "cm-1":
        return DECREASING
    if technique == "nmr" and unit in ("ppm", "Hz"):
        return DECREASING
    return INCREASING


def x_axis(technique: str | None, unit: str) -> dict:
    label, quantity = X_AXES.get((technique or "", unit), (f"x ({unit})" if unit else "x", "x"))
    return {"label": label, "unit": unit, "quantity": quantity}


def y_axis(quantity: str) -> dict:
    label, unit = Y_AXES.get(quantity, Y_AXES["intensity"])
    return {"label": label, "unit": unit, "quantity": quantity if quantity in Y_AXES else "intensity"}


def y_modes(technique: str | None, quantity: str) -> list[str]:
    if technique in ("ir", "raman", "uvvis") and quantity in (TRANSMITTANCE, ABSORBANCE):
        return [TRANSMITTANCE, ABSORBANCE]
    return []


def label_digits(technique: str | None, unit: str) -> int:
    if technique == "nmr" and unit == "ppm":
        return 2
    if unit in ("Hz", "s"):
        return 1 if unit == "Hz" else 4
    if unit == "um":
        return 2
    return 0

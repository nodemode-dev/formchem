NAMES = ("blank", "reaction", "analysis", "purification")
DEFAULT = "blank"

_HEADINGS = {
    "blank": (),
    "reaction": ("Aim", "Setup", "Reaction", "Monitoring", "Work-up"),
    "analysis": ("Sample", "Method", "Instrument and conditions", "Results"),
    "purification": ("Crude material", "Method", "Fractions", "Recovery"),
}

_OBSERVATIONS = {
    "blank": (),
    "reaction": ("Appearance", "TLC"),
    "analysis": ("Spectra and traces",),
    "purification": ("Purity checks",),
}

LABELS = {"blank": "Blank", "reaction": "Reaction", "analysis": "Analysis", "purification": "Purification"}


class TemplateError(ValueError):
    pass


def _sections(headings: tuple[str, ...]) -> str:
    return "\n\n".join(f"**{h}**" for h in headings)


def pick(name: object) -> str:
    if name in (None, ""):
        return DEFAULT
    if name not in NAMES:
        raise TemplateError(f"There is no notebook template named {name!r}; use one of {', '.join(NAMES)}.")
    return str(name)


def starting(name: str) -> dict:
    return {"procedure": _sections(_HEADINGS[name]), "observations": _sections(_OBSERVATIONS[name])}


def listing() -> list[dict]:
    return [{"name": n, "label": LABELS[n], "headings": list(_HEADINGS[n])} for n in NAMES]

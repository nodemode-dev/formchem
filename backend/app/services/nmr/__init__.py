from app.services.nmr.base import NUCLEI, Registry, Shift

METHOD = "FormChem increments"
VERSION = "0.9.0"
DESCRIPTION = (
    "Additive increments and environment rules written for FormChem from general chemistry knowledge, with no shift database: "
    "Grant-Paul style alpha, beta and gamma terms with branching and ring corrections for sp3 carbons; benzene and heteroaromatic "
    "ring bases with ipso, ortho, meta and para substituent terms; alkene terms by side (and cis or trans for protons); carbonyl, "
    "nitrile and alkyne classes; exchangeable protons as broad singlets with a range. The values are FormChem's own rounded "
    "numbers, not a copy of any published table. Typical error: 13C 2 to 5 ppm, 1H 0.1 to 0.4 ppm; every atom carries a "
    "confidence (high, medium, low) and an uncertainty in ppm from how well its environment is covered."
)
REGISTRY = Registry()

__all__ = ["DESCRIPTION", "METHOD", "NUCLEI", "REGISTRY", "Shift", "VERSION"]

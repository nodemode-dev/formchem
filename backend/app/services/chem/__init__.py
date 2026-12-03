from typing import Iterable

from rdkit import RDLogger, rdBase

RDLogger.DisableLog("rdApp.*")

ENGINE = f"rdkit {rdBase.rdkitVersion}"
DEFAULT_BOND_LENGTH = 14.4


def warning(code: str, text: str, atoms: Iterable[str] = (), bonds: Iterable[str] = ()) -> dict:
    out: dict = {"code": code, "text": text}
    atom_list = sorted({a for a in atoms if a})
    bond_list = sorted({b for b in bonds if b})
    if atom_list:
        out["atoms"] = atom_list
    if bond_list:
        out["bonds"] = bond_list
    return out

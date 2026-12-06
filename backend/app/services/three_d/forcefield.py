import math
from dataclasses import dataclass

from rdkit import Chem
from rdkit.Chem import rdForceFieldHelpers as ffh

from app.services.three_d import GRADIENT, MAX_ITERS, MMFF_ELEMENTS, ThreeDError, rounded, warning

PASSES = 4
TIGHT = {"forceTol": 1e-6, "energyTol": 1e-9}


@dataclass
class Field:
    ff: object
    method: str
    asked: str
    fallback: str | None = None
    reason: str | None = None


def _missing_mmff(mol: Chem.Mol) -> list[str]:
    return sorted({a.GetSymbol() for a in mol.GetAtoms() if a.GetSymbol() not in MMFF_ELEMENTS})


def mmff_properties(mol: Chem.Mol, variant: str = "MMFF94"):
    try:
        return ffh.MMFFGetMoleculeProperties(mol, mmffVariant=variant)
    except Exception:
        return None


def setup(mol: Chem.Mol, method: str, conf_id: int = -1) -> Field:
    reason = None
    if method in ("MMFF94", "MMFF94s"):
        props = mmff_properties(mol, method)
        ff = None
        if props is not None:
            try:
                ff = ffh.MMFFGetMoleculeForceField(mol, props, confId=conf_id, ignoreInterfragInteractions=False)
            except Exception:
                ff = None
        if ff is not None:
            return Field(ff, method, method)
        missing = _missing_mmff(mol)
        reason = f"no {method} parameters for {', '.join(missing)}" if missing else f"{method} could not type every atom"
    if not ffh.UFFHasAllMoleculeParams(mol):
        bad = sorted({a.GetSymbol() for a in mol.GetAtoms()})
        raise ThreeDError(f"No force field has parameters for this structure ({', '.join(bad)}).")
    try:
        ff = ffh.UFFGetMoleculeForceField(mol, confId=conf_id, ignoreInterfragInteractions=False)
    except Exception as exc:
        raise ThreeDError(f"The universal force field could not be set up: {exc}") from exc
    if ff is None:
        raise ThreeDError("The universal force field could not be set up.")
    return Field(ff, "UFF", method, "UFF" if method != "UFF" else None, reason)


def fallback_warning(field: Field) -> list[dict]:
    if not field.fallback:
        return []
    return [warning("uff_fallback", f"Universal force field used: {field.reason}.")]


def rms_gradient(ff) -> float:
    grad = ff.CalcGrad()
    if not grad:
        return 0.0
    return math.sqrt(sum(g * g for g in grad) / len(grad))


def run(field: Field, max_iters: int = MAX_ITERS, gradient: float = GRADIENT) -> dict:
    ff = field.ff
    ff.Initialize()
    before = ff.CalcEnergy()
    budget = max(1, int(max_iters))
    passes = 0
    rms = rms_gradient(ff)
    while budget > 0 and rms > gradient and passes < PASSES:
        status = ff.Minimize(maxIts=budget, **(TIGHT if passes else {}))
        passes += 1
        rms = rms_gradient(ff)
        if status != 0:
            break
        budget = budget // 2
    after = ff.CalcEnergy()
    return {"method": field.method, "asked": field.asked, "fallback": field.fallback,
            "energy_before": rounded(before), "energy_after": rounded(after), "rms_gradient": rounded(rms, 6),
            "passes": passes, "max_iters": int(max_iters), "gradient": gradient, "converged": rms <= gradient}


def energy(field: Field) -> float:
    field.ff.Initialize()
    return float(field.ff.CalcEnergy())


def minimise(mol: Chem.Mol, conf_id: int, method: str, max_iters: int = MAX_ITERS, gradient: float = GRADIENT) -> tuple[dict, list[dict]]:
    field = setup(mol, method, conf_id)
    return run(field, max_iters, gradient), fallback_warning(field)


def optimise_all(mol: Chem.Mol, method: str, max_iters: int = MAX_ITERS, threads: int = 1) -> tuple[str, list[tuple[bool, float]], list[dict]]:
    probe = setup(mol, method, mol.GetConformers()[0].GetId())
    if probe.method == "UFF":
        done = ffh.UFFOptimizeMoleculeConfs(mol, numThreads=int(threads), maxIters=int(max_iters))
    else:
        done = ffh.MMFFOptimizeMoleculeConfs(mol, numThreads=int(threads), maxIters=int(max_iters), mmffVariant=probe.method)
    return probe.method, [(flag == 0, float(e)) for flag, e in done], fallback_warning(probe)

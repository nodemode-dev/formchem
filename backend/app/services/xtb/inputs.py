from dataclasses import dataclass, field

from rdkit import Chem

from app.services.three_d import ThreeDError, build, molecule
from app.services.xtb import XtbError

MAX_CHARGE = 20
MAX_UHF = 30


@dataclass
class Start:
    model: molecule.Model
    symbols: list[str]
    geometries: list[list[tuple[float, float, float]]]
    ids: list[str | None]
    built: bool
    charge: int
    uhf: int
    electrons: int
    warnings: list[dict] = field(default_factory=list)


def _points(model: molecule.Model, conf_id: int) -> list[tuple[float, float, float]]:
    return [tuple(float(v) for v in p) for p in model.mol.GetConformer(conf_id).GetPositions()]


def start(frag: dict, expansions: dict | None, scope: str = "shown", cid: str | None = None) -> Start:
    try:
        stored = [c for c in frag.get("conformers") or [] if isinstance(c, dict)]
        if stored:
            model = molecule.prepare(frag, expansions)
            chosen = stored if scope == "all" else [molecule.find_conformer(frag, cid)]
            geometries = [molecule.positions(model, c) for c in chosen]
            ids: list[str | None] = [c.get("id") for c in chosen]
            built, notes = False, []
        else:
            made = build.build(frag, expansions, True, "MMFF94")
            model = made["model"]
            geometries, ids, built = [_points(model, made["conf_id"])], [None], True
            notes = list(made["report"]["warnings"])
    except ThreeDError as exc:
        raise XtbError(str(exc), exc.status) from exc
    mol = model.mol
    symbols = [a.GetSymbol() for a in mol.GetAtoms()]
    electrons = sum(a.GetAtomicNum() for a in mol.GetAtoms())
    charge = Chem.GetFormalCharge(mol)
    uhf = sum(a.GetNumRadicalElectrons() for a in mol.GetAtoms())
    return Start(model, symbols, geometries, ids, built, charge, uhf, electrons, notes)


def electrons_check(start: Start, charge: int, uhf: int) -> None:
    if not -MAX_CHARGE <= charge <= MAX_CHARGE:
        raise XtbError(f"charge must be a whole number from {-MAX_CHARGE} to {MAX_CHARGE}")
    if not 0 <= uhf <= MAX_UHF:
        raise XtbError(f"unpaired electrons must be a whole number from 0 to {MAX_UHF}")
    n = start.electrons - charge
    if n < uhf:
        raise XtbError(f"With charge {charge} the structure has {n} electrons, fewer than {uhf} unpaired.")
    if (n - uhf) % 2:
        want = "an odd" if n % 2 else "an even"
        raise XtbError(f"With charge {charge} the structure has {n} electrons, so the number of unpaired electrons must be {want} number.")


def xyz(symbols: list[str], points: list[tuple[float, float, float]], comment: str = "") -> str:
    rows = [f"{len(symbols)}", comment.replace("\n", " ")[:200]]
    rows += [f"{s:<2} {x:16.10f} {y:16.10f} {z:16.10f}" for s, (x, y, z) in zip(symbols, points)]
    return "\n".join(rows) + "\n"


def xtb_argv(path: str, name: str, task: str, method: str, charge: int, uhf: int, solvent: str | None, threads: int, level: str) -> list[str]:
    argv = [path, name]
    argv += ["--gfnff"] if method == "gfnff" else ["--gfn", "2"]
    if task == "opt":
        argv += ["--opt", level]
    argv += ["--chrg", str(charge), "--uhf", str(uhf)]
    if solvent:
        argv += ["--alpb", solvent]
    return argv + ["-P", str(threads)]


def crest_argv(path: str, name: str, method: str, charge: int, uhf: int, solvent: str | None, ewin: float, threads: int) -> list[str]:
    argv = [path, name, "--gfnff" if method == "gfnff" else "--gfn2", "--chrg", str(charge), "--uhf", str(uhf), "--ewin", f"{ewin:g}"]
    if solvent:
        argv += ["--alpb", solvent]
    return argv + ["-T", str(threads)]

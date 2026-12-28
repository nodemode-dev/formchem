import re

from rdkit import Chem

PROP = "fc_singlet"
SINGLET = 1
V30 = "M  V30 "
MOL_PART = re.compile(r"(?m)^(?=\$MOL$)|^(?=M  V30 BEGIN CTAB$)")


def mark(atom: Chem.Atom) -> None:
    atom.SetIntProp(PROP, 1)


def marked(atom: Chem.Atom) -> bool:
    return atom.GetNumRadicalElectrons() == 2 and atom.HasProp(PROP)


def _entries(line: str) -> list[tuple[int, int]]:
    try:
        numbers = [int(v) for v in line[6:].split()]
    except ValueError:
        return []
    return list(zip(numbers[1::2], numbers[2::2]))


def write(mol: Chem.Mol, block: str) -> str:
    chosen = {a.GetIdx() + 1 for a in mol.GetAtoms() if marked(a)}
    if not chosen:
        return block
    out, atoms = [], False
    for line in block.split("\n"):
        if line.startswith("M  RAD"):
            found = _entries(line)
            line = f"M  RAD{len(found):3d}" + "".join(f" {i:3d} {SINGLET if i in chosen else code:3d}" for i, code in found)
        elif line.startswith(V30):
            body = line[len(V30):]
            if body in ("BEGIN ATOM", "END ATOM"):
                atoms = body == "BEGIN ATOM"
            elif atoms and body.split(" ", 1)[0].isdigit() and int(body.split(" ", 1)[0]) in chosen:
                line = re.sub(r" RAD=\d+", f" RAD={SINGLET}", line)
        out.append(line)
    return "\n".join(out)


def read(mol: Chem.Mol, block: str) -> None:
    found: set[int] = set()
    count, atoms = 0, False
    for line in block.split("\n"):
        line = line.rstrip("\r")
        if line.startswith("M  RAD"):
            found.update(i for i, code in _entries(line) if code == SINGLET)
        elif line.rstrip().endswith("V2000") and line[:3].strip().isdigit():
            count = int(line[:3])
        elif line.startswith(V30):
            body = line[len(V30):]
            if body in ("BEGIN ATOM", "END ATOM"):
                atoms = body == "BEGIN ATOM"
            elif atoms and body.split(" ", 1)[0].isdigit():
                count += 1
                if re.search(rf" RAD={SINGLET}(?!\d)", body):
                    found.add(count)
        elif line.startswith("M  END"):
            break
    for i in found if count == mol.GetNumAtoms() else ():
        if i <= count and mol.GetAtomWithIdx(i - 1).GetNumRadicalElectrons() == 2:
            mark(mol.GetAtomWithIdx(i - 1))


def _templates(rxn) -> list[Chem.Mol]:
    return [*rxn.GetReactants(), *rxn.GetProducts(), *rxn.GetAgents()]


def write_reaction(rxn, block: str) -> str:
    head, *parts = MOL_PART.split(block)
    mols = _templates(rxn)
    return block if len(parts) != len(mols) else head + "".join(write(m, p) for m, p in zip(mols, parts))


def read_reaction(rxn, block: str) -> None:
    _, *parts = MOL_PART.split(block)
    mols = _templates(rxn)
    if len(parts) == len(mols):
        for m, p in zip(mols, parts):
            read(m, p)

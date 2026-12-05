import json
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

from rdkit import Chem

DATA = Path(__file__).resolve().parents[2] / "data" / "helm_monomers.json"
POLYMERS = ("PEPTIDE", "RNA", "CHEM")
LEAVING = {"H": 1, "OH": 8}


class MonomerDataError(ValueError):
    pass


@dataclass(frozen=True)
class Monomer:
    symbol: str
    polymer: str
    role: str
    name: str
    smiles: str
    capped: str
    attachments: dict[str, str]
    natural: str | None = None
    source: str = ""
    inline: bool = False
    key: str = field(default="", compare=False)
    flat: str = field(default="", compare=False)

    def mol(self) -> Chem.Mol:
        return Chem.Mol(_parsed(self.smiles))

    @property
    def helm(self) -> str:
        return self.symbol if len(self.symbol) == 1 else f"[{self.symbol}]"

    def as_dict(self) -> dict:
        return {"symbol": self.symbol, "polymer": self.polymer, "role": self.role, "name": self.name, "smiles": self.smiles,
                "capped": self.capped, "attachments": dict(self.attachments), "natural": self.natural, "source": self.source}


@dataclass
class Library:
    version: str
    source: str
    by_polymer: dict[str, dict[str, Monomer]]
    by_capped: dict[str, dict[str, Monomer]]
    by_flat: dict[str, dict[str, list[Monomer]]]

    def get(self, polymer: str, symbol: str) -> Monomer | None:
        return self.by_polymer.get(polymer, {}).get(symbol)

    def count(self) -> int:
        return sum(len(v) for v in self.by_polymer.values())


@lru_cache(maxsize=512)
def _parsed(smiles: str) -> Chem.Mol:
    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        raise MonomerDataError(f"{smiles} is not a valid SMILES")
    return mol


def attachment_labels(mol: Chem.Mol) -> dict[str, int]:
    out: dict[str, int] = {}
    for a in mol.GetAtoms():
        if a.GetAtomicNum() == 0:
            n = a.GetAtomMapNum()
            if n < 1 or a.GetDegree() != 1:
                raise MonomerDataError("every attachment point is a [*:n] with one neighbour")
            label = f"R{n}"
            if label in out:
                raise MonomerDataError(f"{label} appears twice")
            out[label] = a.GetIdx()
    return out


def cap(mol: Chem.Mol, leaving: dict[str, str], keep: set[str] = frozenset()) -> Chem.Mol:
    rw = Chem.RWMol(mol)
    for a in rw.GetAtoms():
        if a.GetAtomicNum() != 0:
            continue
        label = f"R{a.GetAtomMapNum()}"
        if label in keep:
            continue
        a.SetAtomicNum(LEAVING[leaving.get(label, "H")])
        a.SetAtomMapNum(0)
        a.SetIsotope(0)
        a.SetNoImplicit(False)
    out = rw.GetMol()
    Chem.SanitizeMol(out)
    return Chem.RemoveHs(out)


def canonical(mol: Chem.Mol, isomeric: bool = True) -> str:
    return Chem.MolToSmiles(mol, isomericSmiles=isomeric)


def _monomer(row: dict, where: str) -> Monomer:
    for k in ("symbol", "polymer", "role", "name", "smiles", "capped", "attachments", "source"):
        if not row.get(k):
            raise MonomerDataError(f"{where} has no {k}")
    if row["polymer"] not in POLYMERS:
        raise MonomerDataError(f"{where}: polymer is one of {', '.join(POLYMERS)}")
    att = row["attachments"]
    if not isinstance(att, dict) or any(v not in LEAVING for v in att.values()):
        raise MonomerDataError(f"{where}: each leaving group is one of {', '.join(LEAVING)}")
    mol = _parsed(row["smiles"])
    try:
        labels = attachment_labels(mol)
    except MonomerDataError as exc:
        raise MonomerDataError(f"{where}: {exc}") from None
    if set(labels) != set(att):
        raise MonomerDataError(f"{where}: the SMILES has {sorted(labels)} but attachments name {sorted(att)}")
    capped = canonical(cap(mol, att))
    written = canonical(_parsed(row["capped"]))
    if capped != written:
        raise MonomerDataError(f"{where}: capping the SMILES gives {capped}, not the capped form {written}")
    return Monomer(symbol=row["symbol"], polymer=row["polymer"], role=row["role"], name=row["name"], smiles=row["smiles"],
                   capped=row["capped"], attachments=dict(att), natural=row.get("natural"), source=row["source"],
                   key=capped, flat=canonical(_parsed(row["capped"]), isomeric=False))


def build(data: dict) -> Library:
    by_polymer: dict[str, dict[str, Monomer]] = {p: {} for p in POLYMERS}
    by_capped: dict[str, dict[str, Monomer]] = {p: {} for p in POLYMERS}
    by_flat: dict[str, dict[str, list[Monomer]]] = {p: {} for p in POLYMERS}
    for n, row in enumerate(data.get("monomers") or []):
        m = _monomer(row, f"monomer {n + 1} ({row.get('symbol', '?')})")
        if m.symbol in by_polymer[m.polymer]:
            raise MonomerDataError(f"{m.polymer} {m.symbol} is defined twice")
        by_polymer[m.polymer][m.symbol] = m
        by_capped[m.polymer].setdefault(m.key, m)
        by_flat[m.polymer].setdefault(m.flat, []).append(m)
    return Library(version=str(data.get("version") or "0"), source=str(data.get("source") or ""), by_polymer=by_polymer,
                   by_capped=by_capped, by_flat=by_flat)


@lru_cache(maxsize=1)
def library() -> Library:
    try:
        data = json.loads(DATA.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise MonomerDataError(f"{DATA.name} could not be read: {exc}") from None
    return build(data)


def inline(polymer: str, smiles: str) -> Monomer:
    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        raise MonomerDataError("the inline SMILES does not parse")
    labels = attachment_labels(mol)
    if not labels:
        raise MonomerDataError("an inline SMILES monomer needs attachment points written as [*:1], [*:2] and so on")
    att = {k: "H" for k in sorted(labels)}
    capped = canonical(cap(mol, att))
    return Monomer(symbol=smiles, polymer=polymer, role="inline", name="inline SMILES monomer", smiles=smiles, capped=capped,
                   attachments=att, source="Written in the HELM text.", inline=True, key=capped,
                   flat=canonical(Chem.MolFromSmiles(capped), isomeric=False))

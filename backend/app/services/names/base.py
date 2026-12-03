from dataclasses import dataclass, field
from typing import Protocol, runtime_checkable

from rdkit import Chem

HIGH = "high"
MEDIUM = "medium"
LOW = "low"
NONE = "none"

TRIVIAL = "trivial"
SYSTEMATIC = "systematic"


def note(code: str, text: str, **extra) -> dict:
    return {"code": code, "text": text, **{k: v for k, v in extra.items() if v is not None}}


@dataclass
class StructureResult:
    name: str
    smiles: str | None
    confidence: str
    method: str
    engine: str
    version: str
    warnings: list[dict] = field(default_factory=list)
    inchikey: str | None = None
    error: dict | None = None

    @property
    def ok(self) -> bool:
        return self.smiles is not None

    def as_dict(self) -> dict:
        out = {"name": self.name, "smiles": self.smiles, "inchikey": self.inchikey, "confidence": self.confidence,
               "method": self.method, "engine": self.engine, "version": self.version, "warnings": list(self.warnings)}
        if self.error:
            out["error"] = dict(self.error)
        return out


@dataclass
class NameItem:
    text: str
    kind: str
    confidence: str
    method: str

    def as_dict(self) -> dict:
        return {"text": self.text, "kind": self.kind, "confidence": self.confidence, "method": self.method}


@dataclass
class NameResult:
    names: list[NameItem]
    engine: str
    version: str
    warnings: list[dict] = field(default_factory=list)
    inchikey: str | None = None
    reason: str | None = None

    def as_dict(self) -> dict:
        out = {"names": [n.as_dict() for n in self.names], "engine": self.engine, "version": self.version,
               "inchikey": self.inchikey, "warnings": list(self.warnings)}
        if self.reason:
            out["reason"] = self.reason
        return out


@runtime_checkable
class NameEngine(Protocol):
    id: str
    label: str
    version: str

    def available(self) -> bool: ...

    def to_structure(self, name: str) -> StructureResult: ...

    def to_name(self, mol: Chem.Mol) -> NameResult: ...

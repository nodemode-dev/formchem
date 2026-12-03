from dataclasses import dataclass, field
from typing import Protocol

NUCLEI = ("1H", "13C")
CONFIDENCE = ("high", "medium", "low")


@dataclass
class Shift:
    value: float
    uncertainty: float
    confidence: str
    rule: str
    cls: str
    terms: list[tuple[str, float]] = field(default_factory=list)
    exchangeable: bool = False
    range: tuple[float, float] | None = None
    source: str = ""
    side: int = 0

    def add(self, name: str, amount: float) -> None:
        self.terms.append((name, round(amount, 2)))
        self.value += amount

    def worst(self, confidence: str) -> None:
        if CONFIDENCE.index(confidence) > CONFIDENCE.index(self.confidence):
            self.confidence = confidence


class Predictor(Protocol):
    name: str
    version: str
    nuclei: tuple[str, ...]

    def predict(self, env, nucleus: str) -> dict[int, Shift]:
        ...


@dataclass
class Registry:
    items: list = field(default_factory=list)

    def register(self, predictor, first: bool = True) -> None:
        self.items = [p for p in self.items if not (p.name == predictor.name and set(p.nuclei) & set(predictor.nuclei))]
        if first:
            self.items.insert(0, predictor)
        else:
            self.items.append(predictor)

    def unregister(self, name: str, nucleus: str | None = None) -> None:
        self.items = [p for p in self.items if not (p.name == name and (nucleus is None or nucleus in p.nuclei))]

    def chain(self, nucleus: str, only: str | None = None) -> list:
        found = [p for p in self.items if nucleus in p.nuclei]
        if only:
            found = [p for p in found if p.name == only]
        return found

    def listing(self) -> list[dict]:
        return [{"name": p.name, "version": p.version, "nuclei": list(p.nuclei), "description": getattr(p, "description", "")} for p in self.items]

import json
import re
import threading
from dataclasses import dataclass, field
from pathlib import Path

from rdkit import Chem
from rdkit.Chem import inchi

from app.services.names.parser import normalise

DATA_DIR = Path(__file__).resolve().parents[2] / "data" / "names"
LOOSE = re.compile(r"[\s\-,'()\[\]{}]")


@dataclass
class Entry:
    name: str
    smiles: str
    inchikey: str
    category: str
    synonyms: list[str] = field(default_factory=list)
    systematic: str | None = None


@dataclass
class Index:
    entries: list[Entry] = field(default_factory=list)
    by_name: dict[str, Entry] = field(default_factory=dict)
    by_loose: dict[str, Entry] = field(default_factory=dict)
    by_key: dict[str, list[Entry]] = field(default_factory=dict)
    problems: list[str] = field(default_factory=list)
    files: list[str] = field(default_factory=list)


_index: Index | None = None
_lock = threading.Lock()


def loose(text: str) -> str:
    return LOOSE.sub("", normalise(text))


def _key(smiles: str) -> str | None:
    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        return None
    return inchi.MolToInchiKey(mol) or None


def _load(directory: Path, verify: bool) -> Index:
    idx = Index()
    for path in sorted(directory.glob("*.json")):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            idx.problems.append(f"{path.name}: {exc}")
            continue
        idx.files.append(path.name)
        category = str(data.get("category") or path.stem)
        for raw in data.get("entries") or []:
            name, smiles, key = raw.get("name"), raw.get("smiles"), raw.get("inchikey")
            if not (isinstance(name, str) and isinstance(smiles, str) and isinstance(key, str)):
                idx.problems.append(f"{path.name}: an entry lacks name, smiles or inchikey")
                continue
            if verify:
                got = _key(smiles)
                if got != key:
                    idx.problems.append(f"{path.name}: {name}: stored InChIKey {key}, RDKit gives {got}")
                    continue
            e = Entry(name, smiles, key, category, [s for s in raw.get("synonyms") or [] if isinstance(s, str)], raw.get("systematic"))
            idx.entries.append(e)
            idx.by_key.setdefault(key, []).append(e)
            for text in [name, *e.synonyms]:
                n = normalise(text)
                other = idx.by_name.get(n)
                if other is not None and other.inchikey != key:
                    idx.problems.append(f"{path.name}: the name {text} is used for {other.name} and {name}")
                    continue
                idx.by_name.setdefault(n, e)
                idx.by_loose.setdefault(loose(text), e)
    return idx


def index() -> Index:
    global _index
    with _lock:
        if _index is None:
            _index = _load(DATA_DIR, False)
        return _index


def verify(directory: Path | None = None) -> Index:
    return _load(directory or DATA_DIR, True)


def lookup(name: str) -> Entry | None:
    idx = index()
    return idx.by_name.get(normalise(name)) or idx.by_loose.get(loose(name))


def by_inchikey(key: str) -> list[Entry]:
    return list(index().by_key.get(key, []))


def size() -> int:
    return len(index().entries)

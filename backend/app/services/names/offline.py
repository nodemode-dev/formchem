import re
import threading

from rdkit import Chem
from rdkit.Chem import inchi

from app.services.names import build as builder
from app.services.names import dictionary, parser, stereo
from app.services.names.base import HIGH, MEDIUM, NONE, SYSTEMATIC, TRIVIAL, NameItem, NameResult, StructureResult, note

VERSION = "0.9.0"
MAX_NAME = 300
DICTIONARY = "dictionary"
PARSER = "systematic parser"
NAMER = "rule-based namer, round-trip checked"
DL_PREFIX = re.compile(r"^(?:d|l|dl)-[a-z]", re.I)


def _cas_inverted(text: str) -> bool:
    if not re.search(r",\s+\S", text):
        return False
    tail = text.rsplit(",", 1)[1].strip().lower()
    return text.rstrip().endswith("-") or tail.endswith("ester") or tail.endswith("salt") or tail.startswith(("compd", "monohydro", "hydrochloride"))


def _bare(tree: parser.Tree) -> int:
    def count(prefixes: list[parser.Prefix]) -> int:
        return sum(int(p.sub.bare) + count(p.sub.prefixes) for p in prefixes)
    return count(tree.main.prefixes if tree.main else []) + sum(count(w.sub.prefixes) + int(w.sub.bare) for w in tree.words)


class Stats:
    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.named = 0
        self.round_trip_ok = 0
        self.round_trip_failed = 0
        self.unsupported = 0

    def as_dict(self) -> dict:
        with self.lock:
            tried = self.round_trip_ok + self.round_trip_failed
            return {"named": self.named, "round_trip_ok": self.round_trip_ok, "round_trip_failed": self.round_trip_failed,
                    "unsupported": self.unsupported, "round_trip_rate": round(self.round_trip_ok / tried, 4) if tried else None}


class OfflineEngine:
    id = "formchem"
    label = "FormChem offline names"
    version = VERSION

    def __init__(self) -> None:
        self.stats = Stats()

    def available(self) -> bool:
        return True

    def _refuse(self, name: str, code: str, text: str, **extra) -> StructureResult:
        return StructureResult(name, None, NONE, PARSER, self.id, self.version, [], None, note(code, text, **extra))

    def to_structure(self, name: str) -> StructureResult:
        text = (name or "").strip()
        if not text:
            return self._refuse(text, "empty", "Type a chemical name first.")
        if len(text) > MAX_NAME:
            return self._refuse(text, "too_long", f"Names longer than {MAX_NAME} characters are not read.")
        hit = dictionary.lookup(text)
        if hit is not None:
            mol = Chem.MolFromSmiles(hit.smiles)
            return StructureResult(text, Chem.MolToSmiles(mol), HIGH, DICTIONARY, self.id, self.version, [], hit.inchikey)
        if _cas_inverted(text):
            return self._refuse(text, "cas_inverted", "Inverted index names (parent first, then a comma and the substituents) are not read; write the name in normal order, such as 1,2-dichlorobenzene.")
        if DL_PREFIX.match(text):
            return self._refuse(text, "dl_configuration", "D- and L- are read only for the amino acids and sugars in FormChem's dictionary; give R or S descriptors for other names.", position=0)
        return self.systematic(text)

    def systematic(self, text: str) -> StructureResult:
        s, trees, far = parser.parse(text)
        if not trees:
            if far >= len(s):
                return self._refuse(text, "incomplete", "FormChem read the whole name, but it does not make a complete structure name (a parent such as hexane or benzene, or a suffix, may be missing).", position=len(s))
            return self._refuse(text, "not_understood", f"FormChem could not read the name from character {far + 1} (\"{s[far:far + 18]}\").", position=far)
        built, errors = [], []
        for t in trees:
            try:
                b = builder.build(t)
                spec = t.main.stereo if t.main else parser.Stereo()
                mol, notes = stereo.apply(b.mol, spec, b.locs)
                if mol is None:
                    raise builder.BuildError("the structure could not be completed")
                built.append(((len(b.assumed), _bare(t)), inchi.MolToInchiKey(mol), mol, b.assumed, notes, spec))
            except (builder.BuildError, stereo.StereoError) as exc:
                errors.append(str(exc))
        if not built:
            return self._refuse(text, "not_valid", f"FormChem read the name, but {errors[0]}.")
        least = min(x[0] for x in built)
        top = [x for x in built if x[0] == least]
        keys = {x[1] for x in top}
        _, key, mol, assumed, notes, spec = top[0]
        warnings = [note("assumed", a[0].upper() + a[1:] + ".") for a in assumed] + list(notes)
        if len(keys) > 1:
            warnings.append(note("ambiguous", "The name can be read in more than one way; FormChem drew the reading with the fewest assumptions."))
        if not spec.items and not spec.cis_trans and not spec.dropped:
            atoms, bonds = stereo.potential(mol)
            if atoms or bonds:
                warnings.append(note("stereo_unspecified", "The name gives no stereo descriptors, so stereocentres and double bonds are drawn unspecified."))
        confidence = HIGH if not assumed and len(keys) == 1 else MEDIUM
        return StructureResult(text, Chem.MolToSmiles(mol), confidence, PARSER, self.id, self.version, warnings, key)

    def round_trip(self, text: str, key: str) -> bool:
        got = self.systematic(text)
        return got.inchikey == key and got.confidence == HIGH

    def to_name(self, mol: Chem.Mol) -> NameResult:
        from app.services.names import namer
        if mol is None or mol.GetNumAtoms() == 0:
            return NameResult([], self.id, self.version, reason="There is no structure to name.")
        key = inchi.MolToInchiKey(mol) or None
        names: list[NameItem] = []
        warnings: list[dict] = []
        for e in dictionary.by_inchikey(key)[:1] if key else []:
            names.append(NameItem(e.name, TRIVIAL, HIGH, DICTIONARY))
        reason = None
        try:
            text = namer.name(mol)
        except namer.Unsupported as exc:
            detail = str(exc).rstrip(".")
            text, reason = None, f"No systematic name: {detail}."
            with self.stats.lock:
                self.stats.unsupported += 1
        if text is not None:
            ok = key is not None and self.round_trip(text, key)
            with self.stats.lock:
                self.stats.named += 1
                if ok:
                    self.stats.round_trip_ok += 1
                else:
                    self.stats.round_trip_failed += 1
            if ok:
                if not any(n.text.lower() == text.lower() for n in names):
                    names.append(NameItem(text, SYSTEMATIC, HIGH, NAMER))
            else:
                reason = "The systematic name FormChem built did not read back to the same structure, so it is not shown."
                warnings.append(note("round_trip", reason))
        if reason and not any(n.kind == SYSTEMATIC for n in names) and not any(w["code"] == "round_trip" for w in warnings):
            warnings.append(note("no_systematic_name", reason))
        return NameResult(names, self.id, self.version, warnings, key, None if names else (reason or "FormChem has no name for this structure."))

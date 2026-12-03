from collections import Counter
from typing import Callable

from rdkit import Chem
from rdkit.Chem.MolStandardize import rdMolStandardize as MS

from app.services.chem import ids

SAN = Chem.SanitizeFlags
KEY = "fc_std"
STEPS: tuple[tuple[str, str, str], ...] = (
    ("cleanup", "Clean up", "Sanitises the structure, fixes hypervalent nitro and perchlorate groups and breaks bonds from metals to N, O and halogens into ions (Chem.Cleanup, rdMolStandardize.MetalDisconnector)."),
    ("normalise", "Normalise functional groups", "Writes nitro, N-oxide, azide, diazo, sulfoxide and similar groups in one form, charge-separated where needed (rdMolStandardize.Normalizer, the MolVS transforms)."),
    ("salts", "Remove salts and solvents", "Removes counter-ions and solvents on the built-in list (halides, alkali metals, water, common acids and solvents), never the last fragment (rdMolStandardize.FragmentRemover)."),
    ("largest", "Keep the largest fragment", "Keeps the largest organic fragment and removes every other piece (rdMolStandardize.LargestFragmentChooser)."),
    ("reionise", "Reionise", "Moves charges so the strongest acid group is the one ionised (rdMolStandardize.Reionizer)."),
    ("neutralise", "Neutralise", "Removes charges by adding or removing hydrogens where the species stays the same; quaternary nitrogen and balanced salts keep their charges (rdMolStandardize.Uncharger)."),
    ("tautomer", "Canonical tautomer", "Replaces the structure by the canonical tautomer of RDKit's scoring rules, for example 2-hydroxypyridine to 2-pyridone; never applied unless chosen (rdMolStandardize.TautomerEnumerator.Canonicalize)."),
    ("isotopes", "Remove isotopes", "Sets every atom to natural abundance, so D becomes H."),
    ("stereo", "Remove stereochemistry", "Removes tetrahedral and double bond stereo, wedges and stereo groups (Chem.RemoveStereochemistry)."),
    ("strip_h", "Remove explicit hydrogens", "Removes drawn H atoms, keeping those with an isotope, a map number or a wedge (Chem.RemoveHs)."),
)
ORDER = tuple(s[0] for s in STEPS)
LABELS = {s[0]: s[1] for s in STEPS}
METHODS = {s[0]: s[2] for s in STEPS}
DEFAULT = ("cleanup", "normalise", "salts", "reionise", "neutralise", "strip_h")
ALIASES = {
    "clean": "cleanup", "metals": "cleanup", "normalize": "normalise", "normalise_groups": "normalise", "groups": "normalise",
    "salt": "salts", "strip_salts": "salts", "solvents": "salts", "fragments": "salts", "largest_fragment": "largest",
    "fragment": "largest", "reionize": "reionise", "neutralize": "neutralise", "uncharge": "neutralise", "charges": "neutralise",
    "tautomers": "tautomer", "canonical_tautomer": "tautomer", "isotope": "isotopes", "stereochemistry": "stereo",
    "hydrogens": "strip_h", "remove_h": "strip_h", "explicit_h": "strip_h", "strip-h": "strip_h", "h": "strip_h",
}
STEREO_FIELDS = ("wedge", "hash", "hollow", "wavy", "either")


def parse_steps(spec: str | list | tuple | None) -> list[str]:
    if spec is None:
        return list(DEFAULT)
    words = spec if isinstance(spec, (list, tuple)) else str(spec).replace(",", " ").split()
    chosen: set[str] = set()
    for raw in words:
        if not isinstance(raw, str):
            raise ValueError("steps must be names")
        word = raw.strip().lower()
        drop = word.startswith("-")
        word = word.lstrip("+-")
        if not word:
            continue
        if word in ("default", "defaults"):
            group = set(DEFAULT)
        elif word == "all":
            group = set(ORDER)
        elif word == "none":
            group = set(ORDER) if drop else set()
            chosen.clear()
        else:
            name = ALIASES.get(word, word)
            if name not in LABELS:
                raise ValueError(f"unknown standardise step {raw}; the steps are {', '.join(ORDER)}")
            group = {name}
        chosen = chosen - group if drop else chosen | group
    return [s for s in ORDER if s in chosen]


def sanitise(mol: Chem.Mol, cleanup: bool = False) -> None:
    ops = SAN.SANITIZE_ALL if cleanup else SAN.SANITIZE_ALL ^ SAN.SANITIZE_CLEANUP
    for _ in range(6):
        failed = Chem.SanitizeMol(mol, ops, catchErrors=True)
        if failed == SAN.SANITIZE_NONE:
            break
        ops ^= failed
    try:
        mol.UpdatePropertyCache(strict=False)
    except Exception:
        pass
    try:
        Chem.GetSymmSSSR(mol)
    except Exception:
        Chem.FastFindRings(mol)


def _cleanup(mol: Chem.Mol) -> Chem.Mol:
    out = Chem.RWMol(mol)
    Chem.Cleanup(out)
    out = Chem.RWMol(MS.MetalDisconnector().Disconnect(out))
    sanitise(out, cleanup=True)
    return out


def _normalise(mol: Chem.Mol) -> Chem.Mol:
    return MS.Normalizer().normalize(mol)


def _salts(mol: Chem.Mol) -> Chem.Mol:
    return MS.FragmentRemover().remove(mol)


def _largest(mol: Chem.Mol) -> Chem.Mol:
    return MS.LargestFragmentChooser(preferOrganic=True).choose(mol)


def _reionise(mol: Chem.Mol) -> Chem.Mol:
    return MS.Reionizer().reionize(mol)


def _neutralise(mol: Chem.Mol) -> Chem.Mol:
    return MS.Uncharger(canonicalOrder=True).uncharge(mol)


def _strip_h(mol: Chem.Mol) -> Chem.Mol:
    params = Chem.RemoveHsParameters()
    params.removeWithWedgedBond = False
    params.removeMapped = False
    params.removeIsotopes = False
    return Chem.RemoveHs(mol, params, sanitize=False)


def _tautomer(mol: Chem.Mol) -> Chem.Mol:
    params = MS.CleanupParameters()
    params.tautomerRemoveSp3Stereo = False
    params.tautomerRemoveBondStereo = False
    params.tautomerRemoveIsotopicHs = False
    return MS.TautomerEnumerator(params).Canonicalize(_strip_h(mol))


def _isotopes(mol: Chem.Mol) -> Chem.Mol:
    out = Chem.Mol(mol)
    for a in out.GetAtoms():
        a.SetIsotope(0)
    return out


def _stereo(mol: Chem.Mol) -> Chem.Mol:
    out = Chem.Mol(mol)
    Chem.RemoveStereochemistry(out)
    for b in out.GetBonds():
        b.SetBondDir(Chem.BondDir.NONE)
    return out


FUNCS: dict[str, Callable[[Chem.Mol], Chem.Mol]] = {
    "cleanup": _cleanup, "normalise": _normalise, "salts": _salts, "largest": _largest, "reionise": _reionise,
    "neutralise": _neutralise, "tautomer": _tautomer, "isotopes": _isotopes, "stereo": _stereo, "strip_h": _strip_h,
}


def smiles(mol: Chem.Mol) -> str:
    return ids.smiles(ids.identifier_mol(mol))


def _pieces(mol: Chem.Mol) -> Counter:
    try:
        parts = Chem.GetMolFrags(mol, asMols=True, sanitizeFrags=False)
    except Exception:
        return Counter()
    return Counter(ids.formula(p) for p in parts)


def _charged(mol: Chem.Mol) -> int:
    return sum(1 for a in mol.GetAtoms() if a.GetFormalCharge())


def _detail(step: str, before: Chem.Mol, after: Chem.Mol) -> str:
    parts = []
    p0, p1 = _pieces(before), _pieces(after)
    if step in ("salts", "largest"):
        gone = p0 - p1
        if gone:
            parts.append("removed " + ", ".join(f"{n} x {f}" if n > 1 else f for f, n in sorted(gone.items())))
    elif sum(p1.values()) > sum(p0.values()):
        parts.append(f"{sum(p1.values()) - sum(p0.values())} metal bond(s) broken into ions")
    h0 = sum(1 for a in before.GetAtoms() if a.GetAtomicNum() == 1)
    h1 = sum(1 for a in after.GetAtoms() if a.GetAtomicNum() == 1)
    if h1 < h0 and step not in ("salts", "largest"):
        parts.append(f"{h0 - h1} explicit H removed")
    c0, c1 = _charged(before), _charged(after)
    if c0 != c1 and step not in ("salts", "largest"):
        parts.append(f"charged atoms {c0} to {c1}")
    i0 = sum(1 for a in before.GetAtoms() if a.GetIsotope())
    if step == "isotopes" and i0:
        parts.append(f"{i0} isotope label(s) removed")
    if step == "tautomer" and not parts:
        parts.append("hydrogens and double bonds moved")
    if step == "stereo":
        parts.append("stereo removed")
    return "; ".join(parts) or "changed"


def _carry(before: Chem.Mol, after: Chem.Mol) -> None:
    lost = [a.GetIdx() for a in after.GetAtoms() if not a.HasProp(KEY)]
    if not lost:
        return

    def skeleton(m: Chem.Mol) -> Chem.Mol:
        rw = Chem.RWMol(m)
        for a in rw.GetAtoms():
            a.SetFormalCharge(0)
            a.SetIsotope(0)
            a.SetIsAromatic(False)
            a.SetNumExplicitHs(0)
            a.SetNoImplicit(True)
            a.SetNumRadicalElectrons(0)
            a.SetChiralTag(Chem.ChiralType.CHI_UNSPECIFIED)
        for b in rw.GetBonds():
            b.SetBondType(Chem.BondType.SINGLE)
            b.SetIsAromatic(False)
        m2 = rw.GetMol()
        m2.UpdatePropertyCache(strict=False)
        Chem.FastFindRings(m2)
        return m2

    known = {a.GetIdx(): a.GetIntProp(KEY) for a in after.GetAtoms() if a.HasProp(KEY)}
    keys = [a.GetIntProp(KEY) if a.HasProp(KEY) else -1 for a in before.GetAtoms()]
    matches = skeleton(before).GetSubstructMatches(skeleton(after), uniquify=False, useChirality=False, maxMatches=256)
    if not matches:
        return
    best = max(matches, key=lambda m: sum(1 for i, k in known.items() if keys[m[i]] == k))
    taken = set(known.values())
    for i in lost:
        k = keys[best[i]]
        if k >= 0 and k not in taken:
            after.GetAtomWithIdx(i).SetIntProp(KEY, k)
            taken.add(k)


def run(mol: Chem.Mol, steps: list[str], track: bool = False) -> tuple[Chem.Mol, list[dict]]:
    cur = mol
    text = smiles(cur)
    report = []
    for step in (s for s in ORDER if s in steps):
        row: dict = {"step": step, "label": LABELS[step], "changed": False, "detail": ""}
        try:
            nxt = FUNCS[step](cur)
            if nxt is None:
                raise ValueError("the step returned nothing")
        except Exception as exc:
            row["error"] = f"{type(exc).__name__}: {exc}"
            report.append(row)
            continue
        if track:
            _carry(cur, nxt)
        after = smiles(nxt)
        if after != text or nxt.GetNumAtoms() != cur.GetNumAtoms():
            row["changed"] = True
            row["detail"] = _detail(step, cur, nxt)
        row["smiles"] = after
        report.append(row)
        cur, text = nxt, after
    return cur, report


def standardise_mol(mol: Chem.Mol, steps: list[str]) -> tuple[Chem.Mol, list[dict]]:
    return run(mol, steps, track=False)

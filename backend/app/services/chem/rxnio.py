from rdkit import Chem
from rdkit.Chem import rdChemReactions

from app.services.chem import convert, io, labels, spins, warning
from app.services.chem.reactions import ReactionError, coefficient, roles_of

FORMATS = ("smiles", "rxn", "rxnv3000")
REACT_STATUS = {"broken": 4, "formed": 4, "order": 8, "unchanged": 2, "centre": 1, "stereo": 1}
LINE = 80


def fragments_in(doc: dict, oid: str, depth: int = 0) -> list[dict]:
    obj = (doc.get("objects") or {}).get(oid)
    if not isinstance(obj, dict) or depth > 32:
        return []
    if obj.get("kind") == "fragment":
        return [obj] if obj.get("atoms") else []
    if obj.get("kind") == "group":
        return [f for c in obj.get("children") or [] if isinstance(c, str) for f in fragments_in(doc, c, depth + 1)]
    return []


def plain_text(obj: dict | None) -> str:
    if not isinstance(obj, dict):
        return ""
    return " ".join("".join(str(r.get("t") or "") for r in obj.get("runs") or [] if isinstance(r, dict)).split())


def molecule(doc: dict, frag: dict, kekulize: bool = False, how: str | None = None) -> tuple[Chem.Mol, list[dict]]:
    mol, notes = io._writable(frag, doc.get("expansions"), how)
    bonds = frag.get("bonds") or {}
    for b in mol.GetBonds():
        if not b.HasProp(convert.ID_PROP):
            continue
        status = REACT_STATUS.get((bonds.get(b.GetProp(convert.ID_PROP)) or {}).get("reacting"))
        if status:
            b.SetIntProp("molReactStatus", status)
        b.ClearProp(convert.ID_PROP)
    if kekulize:
        try:
            Chem.Kekulize(mol, clearAromaticFlags=True)
        except Exception:
            notes.append(warning("cannot_kekulise", "Aromatic bonds were written as type 4 because the system cannot be kekulised."))
    return mol.GetMol(), notes


def build(doc: dict, step: dict, kekulize: bool = False, how: str | None = None) -> tuple[rdChemReactions.ChemicalReaction, list[dict]]:
    rxn = rdChemReactions.ChemicalReaction()
    notes: list[dict] = []
    add = {"reactant": rxn.AddReactantTemplate, "product": rxn.AddProductTemplate, "agent": rxn.AddAgentTemplate}
    for oid, role in roles_of(step):
        frags = fragments_in(doc, oid)
        if not frags:
            obj = (doc.get("objects") or {}).get(oid)
            what = f"the text {plain_text(obj)!r}" if isinstance(obj, dict) and obj.get("kind") == "text" else oid
            notes.append(warning("not_a_structure", f"The {role} {what} is not a structure and is left out."))
            continue
        n = coefficient(step, oid)
        if n != 1:
            notes.append(warning("coefficient_dropped", f"The coefficient {n:g} of {oid} has no place in the format and is not written."))
        for frag in frags:
            mol, more = molecule(doc, frag, kekulize, how)
            notes.extend(more)
            add[role](mol)
    if not rxn.GetNumReactantTemplates() and not rxn.GetNumProductTemplates():
        raise ReactionError("This step has no reactant or product structures to write.")
    return rxn, notes


def _header(block: str, title: str, comment: str) -> str:
    lines = block.split("\n")
    if len(lines) > 3:
        lines[1] = title[:LINE]
        lines[3] = comment[:LINE]
    return "\n".join(lines)


def export_step(doc: dict, step: dict, fmt: str, title: str | None = None) -> tuple[str, list[dict]]:
    if fmt not in FORMATS:
        raise ReactionError(f"format must be one of {', '.join(FORMATS)}")
    rxn, notes = build(doc, step, fmt != "smiles", {"rxn": labels.ALIAS, "rxnv3000": labels.TYPE}.get(fmt))
    conditions = "; ".join(t for t in (plain_text((doc.get("objects") or {}).get(c)) for c in step.get("conditions") or []) if t)
    if fmt == "smiles":
        if conditions:
            notes.append(warning("conditions_dropped", "Reaction SMILES has no place for the conditions text."))
        return rdChemReactions.ReactionToSmiles(rxn), notes
    block = rdChemReactions.ReactionToRxnBlock(rxn, separateAgents=True, forceV3000=fmt == "rxnv3000")
    if conditions:
        notes.append(warning("conditions_comment", "The conditions text is written on the comment line, which most readers ignore."))
    return _header(spins.write_reaction(rxn, block), title or "", conditions), notes

from xml.sax.saxutils import escape, quoteattr

from rdkit import Chem

from app.services.chem import io, spins

NAMESPACE = "http://www.xml-cml.org/schema"
ROLE_LISTS = (("reactants", "reactantList", "reactant"), ("agents", "spectatorList", "spectator"), ("products", "productList", "product"))
WEDGE_CODES = {Chem.BondDir.BEGINWEDGE: "W", Chem.BondDir.BEGINDASH: "H"}
ORDERS = {Chem.BondType.SINGLE: "1", Chem.BondType.DOUBLE: "2", Chem.BondType.TRIPLE: "3", Chem.BondType.AROMATIC: "A",
          Chem.BondType.QUADRUPLE: "4"}


def _label(atom: Chem.Atom) -> str | None:
    if atom.HasProp("_MolFileRLabel") and atom.GetIntProp("_MolFileRLabel") > 0:
        return f"R{atom.GetIntProp('_MolFileRLabel')}"
    for prop in ("dummyLabel", "atomLabel", "molFileAlias"):
        if atom.HasProp(prop) and atom.GetProp(prop) not in ("", "*"):
            return atom.GetProp(prop)
    return None


def molecule(frag: dict, mid: str, expansions: dict | None, indent: str = "  ") -> tuple[list[str], list[dict]]:
    mol, notes = io._writable(frag, expansions)
    kek = Chem.Mol(mol)
    try:
        Chem.Kekulize(kek, clearAromaticFlags=True)
    except Exception:
        kek = mol
    conf = kek.GetConformer() if kek.GetNumConformers() else None
    title = str(frag.get("name") or "")
    head = f'{indent}<molecule id="{mid}"' + (f" title={quoteattr(title)}" if title else "") + ">"
    out = [head]
    if title:
        out.append(f"{indent}  <name>{escape(title)}</name>")
    out.append(f"{indent}  <atomArray>")
    for a in kek.GetAtoms():
        attrs = [f'id="{mid}_a{a.GetIdx() + 1}"']
        z = a.GetAtomicNum()
        attrs.append(f'elementType="{a.GetSymbol() if z else "R"}"')
        if conf is not None:
            p = conf.GetAtomPosition(a.GetIdx())
            attrs.append(f'x2="{p.x:.4f}" y2="{p.y:.4f}"')
        if a.GetFormalCharge():
            attrs.append(f'formalCharge="{a.GetFormalCharge()}"')
        if a.GetIsotope() and z:
            attrs.append(f'isotopeNumber="{a.GetIsotope()}"')
        if z:
            attrs.append(f'hydrogenCount="{a.GetTotalNumHs(includeNeighbors=True)}"')
        if a.GetNumRadicalElectrons():
            attrs.append(f'spinMultiplicity="{1 if spins.marked(a) else a.GetNumRadicalElectrons() + 1}"')
        label = _label(a) if not z else None
        if label:
            out.append(f"{indent}    <atom {' '.join(attrs)}><label value={quoteattr(label)}/></atom>")
        else:
            out.append(f"{indent}    <atom {' '.join(attrs)}/>")
    out.append(f"{indent}  </atomArray>")
    if kek.GetNumBonds():
        out.append(f"{indent}  <bondArray>")
        for b in kek.GetBonds():
            order = ORDERS.get(b.GetBondType(), "1")
            refs = f"{mid}_a{b.GetBeginAtomIdx() + 1} {mid}_a{b.GetEndAtomIdx() + 1}"
            stereo = WEDGE_CODES.get(b.GetBondDir()) if b.GetBondType() == Chem.BondType.SINGLE else None
            if stereo:
                out.append(f'{indent}    <bond id="{mid}_b{b.GetIdx() + 1}" atomRefs2="{refs}" order="{order}"><bondStereo>{stereo}</bondStereo></bond>')
            else:
                out.append(f'{indent}    <bond id="{mid}_b{b.GetIdx() + 1}" atomRefs2="{refs}" order="{order}"/>')
        out.append(f"{indent}  </bondArray>")
    data = frag.get("data") if isinstance(frag.get("data"), dict) else {}
    if data:
        out.append(f"{indent}  <propertyList>")
        for key, value in data.items():
            out.append(f"{indent}    <property title={quoteattr(str(key))}><scalar>{escape(str(value))}</scalar></property>")
        out.append(f"{indent}  </propertyList>")
    out.append(f"{indent}</molecule>")
    return out, notes


def write(structures: list[dict], steps: list[dict], conditions: dict[str, str], expansions: dict | None = None) -> tuple[str, list[dict]]:
    notes: list[dict] = []
    lines = ['<?xml version="1.0" encoding="UTF-8"?>', f'<cml xmlns="{NAMESPACE}" convention="formchem">']
    ids: dict[str, str] = {}
    for n, frag in enumerate(structures):
        mid = f"m{n + 1}"
        ids[frag["id"]] = mid
        found, more = molecule(frag, mid, expansions)
        lines.extend(found)
        notes.extend(more)
    if steps:
        lines.append('  <reactionScheme id="s1">' if len(steps) > 1 else "  <reactionList>")
        for n, step in enumerate(steps):
            lines.append(f'    <reaction id="r{n + 1}">')
            for key, list_tag, item_tag in ROLE_LISTS:
                refs = [ids[i] for i in step.get(key) or [] if i in ids]
                if not refs:
                    continue
                lines.append(f"      <{list_tag}>")
                lines.extend(f'        <{item_tag}><molecule ref="{r}"/></{item_tag}>' for r in refs)
                lines.append(f"      </{list_tag}>")
            text = conditions.get(step.get("id") or "", "")
            if text:
                lines.append(f"      <conditionList><scalar>{escape(text)}</scalar></conditionList>")
            lines.append("    </reaction>")
        lines.append("  </reactionScheme>" if len(steps) > 1 else "  </reactionList>")
    lines.append("</cml>")
    return "\n".join(lines) + "\n", notes

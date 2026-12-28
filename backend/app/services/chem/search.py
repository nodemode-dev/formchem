from rdkit import Chem

from app.services.chem import perceive, query, warning

MAX_HITS = 1000


def query_from(fragment: dict | None, smarts: str | None, expansions: dict | None = None, geometry: bool = False) -> tuple[Chem.Mol, list[str] | None, list[dict]]:
    if smarts is not None:
        qm = Chem.MolFromSmarts(smarts.strip())
        if qm is None:
            raise ValueError("not valid SMARTS")
        return qm, None, []
    if not fragment or not fragment.get("atoms"):
        raise ValueError("give a query fragment with atoms, or smarts")
    qm, conv, notes = query.query_mol(fragment, expansions)
    if geometry and qm.GetNumAtoms() == conv.mol.GetNumAtoms():
        for b in conv.mol.GetBonds():
            if b.GetStereo() > Chem.BondStereo.STEREOANY:
                qb = qm.GetBondBetweenAtoms(b.GetBeginAtomIdx(), b.GetEndAtomIdx())
                qb.SetStereoAtoms(*b.GetStereoAtoms())
                qb.SetStereo(b.GetStereo())
    return qm, conv.owner, notes


def substructure(targets: dict[str, dict], fragment: dict | None = None, smarts: str | None = None, expansions: dict | None = None,
                 max_hits: int = MAX_HITS, chirality: bool = False) -> dict:
    qm, owners, notes = query_from(fragment, smarts, expansions, chirality)
    hits: list[dict] = []
    by_object: dict[str, int] = {}
    truncated = False
    for fid in sorted(targets):
        frag = targets[fid]
        if not frag.get("atoms"):
            continue
        left = max_hits - len(hits)
        if left <= 0:
            truncated = True
            break
        try:
            conv = perceive.prepare(frag, expansions)
            params = Chem.SubstructMatchParameters()
            params.useChirality = chirality
            params.maxMatches = left + 1
            params.uniquify = True
            found = conv.mol.GetSubstructMatches(qm, params)
        except Exception as exc:
            notes.append(warning("search_failed", f"{fid} could not be searched: {exc}"))
            continue
        if len(found) > left:
            found, truncated = found[:left], True
        for match in found:
            atoms = list(dict.fromkeys(conv.owner[i] for i in match))
            bonds = []
            for qb in qm.GetBonds():
                tb = conv.mol.GetBondBetweenAtoms(match[qb.GetBeginAtomIdx()], match[qb.GetEndAtomIdx()])
                bid = conv.bond_id(tb.GetIdx()) if tb is not None else None
                if bid and bid not in bonds:
                    bonds.append(bid)
            mapping: dict[str, str] = {}
            for qi, ti in enumerate(match):
                key = owners[qi] if owners else str(qi)
                mapping.setdefault(key, conv.owner[ti])
            hits.append({"object": fid, "atoms": atoms, "bonds": bonds, "map": mapping})
        if found:
            by_object[fid] = len(found)
    return {"hits": hits, "count": len(hits), "by_object": by_object, "truncated": truncated, "smarts": Chem.MolToSmarts(qm), "warnings": notes}

import base64
import copy
import re
from dataclasses import dataclass, field

from rdkit import Chem

from app.services import model
from app.services.chem import cdxio, cml, formats, ids, io, labels, perceive, query, rdfio, report, rxnio, spins, v3000, warning
from app.services.chem.reactions import ReactionError

SCOPES = ("page", "selection", "document")
RGROUP_FORMATS = ("molfile", "molfile3000", "sdf", "cdxml", "cdx")
CONDITION_FORMATS = ("rxn", "rdf", "cml", "cdxml", "cdx")
STYLE_KEYS = ("color", "bold", "dashed", "hashed", "label_side", "lone_pairs", "charge_angle", "note")
UNSAFE = re.compile(r'[\\/:*?"<>|\x00-\x1f]+')


class ExportError(ValueError):
    def __init__(self, message: str, items: list[dict] | None = None):
        super().__init__(message)
        self.report = items or []


@dataclass
class Exported:
    format: str
    mime: str
    filename: str
    binary: bool = False
    text: str | None = None
    data: bytes | None = None
    report: list[dict] = field(default_factory=list)

    @property
    def body(self) -> bytes:
        return self.data if self.binary and self.data is not None else (self.text or "").encode("utf-8")

    def as_json(self) -> dict:
        return {"format": self.format, "filename": self.filename, "mime": self.mime, "binary": self.binary,
                "text": None if self.binary else self.text, "base64": base64.b64encode(self.data).decode("ascii") if self.binary and self.data else None,
                "report": self.report}


@dataclass
class Scope:
    doc: dict
    fragments: list[dict]
    annotations: list[dict]
    steps: list[dict]
    members: dict[str, dict]
    title: str

    @property
    def expansions(self) -> dict | None:
        return self.doc.get("expansions") or None

    @property
    def style(self) -> dict:
        return model.resolve_style(self.doc)

    def member_ids(self) -> set[str]:
        out: set[str] = set()
        for f in self.fragments:
            for g in (f.get("rgroups") or {}).values():
                if isinstance(g, dict):
                    out.update(m for m in g.get("members") or [] if isinstance(m, str))
        return out


def _flatten(doc: dict, ids_: list[str], depth: int = 0) -> list[str]:
    out: list[str] = []
    for oid in ids_:
        obj = (doc.get("objects") or {}).get(oid)
        if not isinstance(obj, dict) or depth > 32:
            continue
        if obj.get("kind") == "group":
            out.extend(_flatten(doc, [c for c in obj.get("children") or [] if isinstance(c, str)], depth + 1))
        else:
            out.append(oid)
    return out


def collect(doc: dict, scope: str = "page", page: str | None = None, ids_: list[str] | None = None) -> Scope:
    pages = [p for p in doc.get("pages") or [] if isinstance(p, dict)]
    if scope not in SCOPES:
        raise ExportError(f"scope must be one of {', '.join(SCOPES)}")
    if scope == "document":
        chosen = pages
        tops = [oid for p in pages for oid in p.get("order") or [] if isinstance(oid, str)]
    elif scope == "page":
        found = next((p for p in pages if p.get("id") == page), None) if page else (pages[0] if pages else None)
        if found is None:
            raise ExportError(f"The drawing has no page {page}.")
        chosen = [found]
        tops = [oid for oid in found.get("order") or [] if isinstance(oid, str)]
    else:
        if not ids_:
            raise ExportError("Name the objects to export with ids.")
        missing = [i for i in ids_ if i not in (doc.get("objects") or {})]
        if missing:
            raise ExportError(f"{missing[0]} is not an object of this drawing; give fragment or object ids, not atom ids.")
        tops = list(ids_)
        homes = {model.page_of(doc, i)["id"] for i in ids_ if model.page_of(doc, i)}
        chosen = [p for p in pages if p.get("id") in homes]
    flat = _flatten(doc, tops)
    objects = doc.get("objects") or {}
    fragments = [objects[i] for i in flat if objects[i].get("kind") == "fragment" and objects[i].get("atoms")]
    annotations = [objects[i] for i in flat if objects[i].get("kind") != "fragment"]
    inside = set(flat)
    steps = []
    for p in chosen:
        for r in p.get("reactions") or []:
            for s in (r.get("steps") or []) if isinstance(r, dict) else []:
                if isinstance(s, dict) and (scope != "selection" or s.get("arrow") in inside):
                    steps.append(s)
    members = {k: o for k, o in objects.items() if isinstance(o, dict) and o.get("kind") == "fragment"}
    title = str(doc.get("title") or "Untitled")
    if len(fragments) == 1 and fragments[0].get("name"):
        title = str(fragments[0]["name"])
    return Scope(doc, fragments, annotations, steps, members, title)


def features(frag: dict, orders: tuple = (), marks: tuple = ()) -> dict[str, int]:
    atoms = [a for a in (frag.get("atoms") or {}).values() if isinstance(a, dict)]
    bonds = [b for b in (frag.get("bonds") or {}).values() if isinstance(b, dict)]
    spins = [a.get("radical") for a in atoms]
    groups = [g for g in frag.get("stereo_groups") or [] if isinstance(g, dict) and g.get("kind") in ("and", "or")]
    return {
        "enhanced_stereo": len(groups) + (1 if frag.get("chiral") in ("relative", "racemic") else 0),
        "query": sum(1 for a in atoms if query.is_query_atom(a)) + sum(1 for b in bonds if query.is_query_bond(b)),
        "rgroups": len(frag.get("rgroups") or {}),
        "data": len(frag.get("data") or {}) if isinstance(frag.get("data"), dict) else 0,
        "names": 1 if frag.get("name") else 0,
        "maps": sum(1 for a in atoms if a.get("map")),
        "styles": sum(1 for a in atoms + bonds if any(a.get(k) for k in STYLE_KEYS)),
        "radicals": sum(1 for s in spins if s and s != "none"),
        "singlets": spins.count("singlet"),
        "special_bonds": sum(1 for b in bonds if b.get("order") in orders),
        "hydrogen_bonds": sum(1 for b in bonds if b.get("order") == "hydrogen"),
        "unknown_stereo": sum(1 for b in bonds if b.get("stereo") in marks),
    }


def needs_v3000(frag: dict) -> list[str]:
    f = features(frag)
    why = []
    if len(frag.get("atoms") or {}) > 999 or len(frag.get("bonds") or {}) > 999:
        why.append("more than 999 atoms or bonds")
    if f["enhanced_stereo"]:
        why.append("enhanced stereo")
    if f["query"]:
        why.append("query features")
    if f["rgroups"]:
        why.append("R-groups")
    if any(b.get("order") in ("dative", "hydrogen") for b in (frag.get("bonds") or {}).values() if isinstance(b, dict)):
        why.append("dative or hydrogen bonds")
    return why


LOSS_CODES = {"enhanced_stereo": "enhanced_stereo_lost", "query": "query_lost", "rgroups": "rgroups_lost", "data": "data_dropped",
              "names": "names_dropped", "maps": "maps_dropped", "styles": "styles_dropped", "radicals": "radicals_lost", "singlets": "singlets_lost",
              "special_bonds": "special_bonds_lost", "hydrogen_bonds": "special_bonds_lost", "unknown_stereo": "unknown_stereo_lost"}
SPECIAL_BONDS = "Bonds of a special order (dative, zero-order, hydrogen, ionic or quadruple) that {fmt} cannot store are written as the nearest kind it has ({n})."
LOSS_TEXTS = {
    "enhanced_stereo": "{n} enhanced stereo group{s} (AND, OR) {are} not stored in {fmt}; the centres are written as plain stereo.",
    "query": "{n} query feature{s} {are} not stored in {fmt}.",
    "rgroups": "{n} R-group definition{s} {are} not stored in {fmt}; R-group atoms are written as any-atoms.",
    "data": "{n} structure data field{s} {are} not stored in {fmt}.",
    "names": "{n} structure name{s} {are} not stored in {fmt}.",
    "maps": "{n} atom map number{s} {are} not stored in {fmt}.",
    "styles": "Colours, bond display and label styles of {n} atom{s} and bond{s} are not stored in {fmt}.",
    "radicals": "Radicals are not stored in {fmt} ({n}); the atoms come back with hydrogens in their place. CDXML keeps them.",
    "singlets": "Singlet radicals are not stored in {fmt} ({n}); they come back as triplets.",
    "special_bonds": SPECIAL_BONDS,
    "hydrogen_bonds": SPECIAL_BONDS,
    "unknown_stereo": "Wavy and crossed bonds are not stored in {fmt} ({n}); the stereo they mark as unknown is lost.",
}


def _plural(text: str, n: int, fmt: str) -> str:
    return text.format(n=n, s="s" if n != 1 else "", are="are" if n != 1 else "is", fmt=fmt)


class _Writer:
    def __init__(self, sc: Scope, fmt: str, options: dict):
        self.sc = sc
        self.fmt = fmt
        self.options = options
        self.notes: list[dict] = []
        self.version = str(options.get("version") or "auto")
        self.conditions_written = fmt in CONDITION_FORMATS
        self.steps_written: list[dict] = []
        self.name = formats.get(fmt)["name"]

    def note_losses(self, frags: list[dict], lost: list[str], fmt: str | None = None) -> None:
        totals: dict[str, int] = {}
        orders, marks = formats.unkept(fmt or self.fmt)
        for f in frags:
            for key, n in features(f, orders, marks).items():
                if n and key in lost:
                    totals[key] = totals.get(key, 0) + n
        for key, n in totals.items():
            self.notes.append(report.item(LOSS_CODES[key], n, _plural(LOSS_TEXTS[key], n, self.name),
                                          severity="info" if key in ("styles", "names") else None))

    def note_annotations(self) -> None:
        written_arrows = {s.get("arrow") for s in self.steps_written}
        conditions = {c for s in self.steps_written for c in s.get("conditions") or []}
        roles = {i for s in self.steps_written for k in ("reactants", "products", "agents") for i in s.get(k) or []}
        text, other = [], []
        for obj in self.sc.annotations:
            kind = obj.get("kind")
            if obj["id"] in written_arrows or obj["id"] in conditions or obj["id"] in roles:
                continue
            if kind == "plus" and self.steps_written:
                continue
            (text if kind in ("text", "caption") else other).append(obj["id"])
        if text:
            self.notes.append(report.item("text_dropped", len(text), f"{len(text)} text object{'s are' if len(text) > 1 else ' is'} not stored in {self.name}.", objects=text))
        if other:
            self.notes.append(report.item("graphics_dropped", len(other), f"{len(other)} arrow{'s' if len(other) > 1 else ''}, plus sign{'s' if len(other) > 1 else ''} or other drawing object{'s are' if len(other) > 1 else ' is'} not stored in {self.name}.", objects=other))

    def structures(self, embed_members: bool) -> list[dict]:
        skip = self.sc.member_ids() if embed_members else set()
        return [f for f in self.sc.fragments if f["id"] not in skip]

    def need(self, frags: list[dict]) -> str:
        if self.fmt == "molfile3000" or self.version == "v3000":
            return "v3000"
        if self.version == "v2000":
            return "v2000"
        why = sorted({w for f in frags for w in needs_v3000(f)})
        if why:
            self.notes.append(report.item("v3000", 1, f"Written as V3000 because the drawing has {', '.join(why)}.", severity="info"))
            return "v3000"
        return "v2000"

    def molblock(self, frag: dict, version: str) -> str:
        if version == "v3000":
            text, more = v3000.write(frag, self.sc.expansions, self.sc.members)
            self.notes.extend(more)
            return text
        mol, more = io._writable(frag, self.sc.expansions, labels.ALIAS)
        self.notes.extend(more)
        mol.SetStereoGroups([])
        try:
            return spins.write(mol, Chem.MolToMolBlock(mol, includeStereo=True, kekulize=True))
        except Exception:
            self.notes.append(warning("cannot_kekulise", "Aromatic bonds were written as type 4 because the system cannot be kekulised."))
            return spins.write(mol, Chem.MolToMolBlock(mol, includeStereo=True, kekulize=False))

    def lost_for(self, version: str) -> list[str]:
        return formats.loses(self.fmt, version)

    def require(self, frags: list[dict], what: str = "structures") -> None:
        if not frags:
            raise ExportError(f"There are no {what} to write as {self.name}.")


def _merge(frags: list[dict]) -> dict:
    if len(frags) == 1:
        return frags[0]
    out: dict = {"id": frags[0]["id"], "kind": "fragment", "atoms": {}, "bonds": {}}
    groups: list = []
    rgroups: dict = {}
    for f in frags:
        out["atoms"].update(f.get("atoms") or {})
        out["bonds"].update(f.get("bonds") or {})
        groups.extend(f.get("stereo_groups") or [])
        rgroups.update(f.get("rgroups") or {})
    if groups:
        out["stereo_groups"] = groups
    if rgroups:
        out["rgroups"] = rgroups
    return out


def _write_molfile(w: _Writer) -> str:
    version = "v3000" if w.fmt == "molfile3000" else None
    frags = w.structures(True)
    w.require(frags)
    whole = _merge(frags)
    if len(frags) > 1:
        whole["name"] = w.sc.title
        w.notes.append(report.item("molfile_merged", len(frags), f"{len(frags)} structures are written as one molfile; use an SD file to keep them as separate records.", severity="info"))
    version = version or w.need([whole])
    w.note_losses(frags, w.lost_for(version))
    return w.molblock(whole, version)


def _sd_value(value: object) -> str:
    lines = [l for l in str(value).replace("\r\n", "\n").split("\n")]
    return "\n".join(l if l.strip() else " " for l in lines) if any(lines) else ""


def _write_sdf(w: _Writer) -> str:
    frags = w.structures(True)
    w.require(frags)
    out: list[str] = []
    versions = set()
    for f in frags:
        version = "v3000" if w.version == "v3000" else "v2000" if w.version == "v2000" else ("v3000" if needs_v3000(f) else "v2000")
        versions.add(version)
        block = w.molblock(f, version).rstrip("\n")
        out.append(block)
        for key, value in (f.get("data") or {}).items() if isinstance(f.get("data"), dict) else []:
            out.append(f">  <{key}>")
            out.append(_sd_value(value))
            out.append("")
        out.append("$$$$")
    if "v3000" in versions and w.version == "auto":
        w.notes.append(report.item("v3000", sum(1 for f in frags if needs_v3000(f)), "Records with enhanced stereo, queries, R-groups or more than 999 atoms are written as V3000.", severity="info"))
    w.note_losses(frags, w.lost_for("v2000" if w.version == "v2000" else "auto"))
    return "\n".join(out) + "\n"


def _rxn_version(w: _Writer, step: dict) -> str:
    if w.version in ("v2000", "v3000"):
        return w.version
    frags = [f for oid, _ in rxnio.roles_of(step) for f in rxnio.fragments_in(w.sc.doc, oid)]
    return "v3000" if any(needs_v3000(f) for f in frags) else "v2000"


def _step_frags(w: _Writer, step: dict) -> list[dict]:
    return [f for oid, _ in rxnio.roles_of(step) for f in rxnio.fragments_in(w.sc.doc, oid)]


def _conditions(doc: dict, step: dict) -> str:
    return "; ".join(t for t in (rxnio.plain_text((doc.get("objects") or {}).get(c)) for c in step.get("conditions") or []) if t)


def _write_rxn(w: _Writer) -> str:
    if not w.sc.steps:
        raise ExportError("There is no reaction to write: draw a reaction arrow with structures on both sides, or export as a molfile or SD file.")
    step = w.sc.steps[0]
    if len(w.sc.steps) > 1:
        w.notes.append(report.item("steps_dropped", len(w.sc.steps) - 1, f"An RXN file holds one step; {len(w.sc.steps) - 1} more step{'s are' if len(w.sc.steps) > 2 else ' is'} not written. Use an RD file or CML to keep every step."))
    version = _rxn_version(w, step)
    try:
        text, more = rxnio.export_step(w.sc.doc, step, "rxnv3000" if version == "v3000" else "rxn", w.sc.title)
    except ReactionError as exc:
        raise ExportError(str(exc))
    w.notes.extend(m for m in more if m.get("code") != "conditions_comment")
    w.steps_written = [step]
    w.note_losses(_step_frags(w, step), w.lost_for(version))
    others = [f for f in w.sc.fragments if f["id"] not in {i for k in ("reactants", "products", "agents") for i in step.get(k) or []}]
    if others:
        w.notes.append(report.item("structures_dropped", len(others), f"{len(others)} structure{'s are' if len(others) > 1 else ' is'} not part of the reaction and {'are' if len(others) > 1 else 'is'} not written."))
    return text


def _write_rdf(w: _Writer) -> str:
    records = []
    in_steps: set[str] = set()
    frags_all: list[dict] = []
    for step in w.sc.steps:
        version = _rxn_version(w, step)
        try:
            text, more = rxnio.export_step(w.sc.doc, step, "rxnv3000" if version == "v3000" else "rxn", "")
        except ReactionError as exc:
            w.notes.append(report.item("record_failed", 1, f"A reaction step was not written: {exc}", severity="error"))
            continue
        w.notes.extend(m for m in more if m.get("code") != "conditions_comment")
        w.steps_written.append(step)
        sf = _step_frags(w, step)
        frags_all.extend(sf)
        in_steps.update(f["id"] for f in sf)
        records.append({"kind": "rxn", "block": text, "conditions": _conditions(w.sc.doc, step)})
    for f in w.structures(w.version != "v2000"):
        if f["id"] in in_steps:
            continue
        version = "v3000" if w.version == "v3000" or (w.version == "auto" and needs_v3000(f)) else "v2000"
        records.append({"kind": "mol", "block": w.molblock(f, version), "data": f.get("data") if isinstance(f.get("data"), dict) else {}})
        frags_all.append(f)
    if not records:
        raise ExportError("There are no structures or reactions to write as an RD file.")
    w.note_losses(frags_all, w.lost_for("v2000" if w.version == "v2000" else "v3000"))
    return rdfio.write(records)


def _labelled(frag: dict, conv) -> int:
    atoms = frag.get("atoms") or {}
    return sum(1 for aid in {*conv.generic, *conv.unknown} if atoms[aid].get("element") != "R#" and (atoms[aid].get("label") or atoms[aid].get("generic")))


def _smiles_of(frag: dict, expansions: dict | None, cx: bool, coords: bool) -> tuple[str, list[dict]]:
    conv = perceive.prepare(frag, expansions)
    mol = ids.identifier_mol(conv.mol)
    notes = list(conv.warnings)
    if not cx and (n := _labelled(frag, conv)):
        notes.append(formats.labels_lost(n, "SMILES"))
    if conv.expanded:
        notes.append(warning("abbreviations_expanded", "Abbreviations are written as their full structures."))
    if not cx:
        return ids.smiles(mol), notes
    flags = int(Chem.CXSmilesFields.CX_ALL) ^ int(Chem.CXSmilesFields.CX_ATOM_PROPS)
    if not coords:
        flags = ids.CX_FLAGS
    try:
        return Chem.MolToCXSmiles(mol, Chem.SmilesWriteParams(), flags), notes
    except Exception:
        return ids.cxsmiles(mol), notes


def _write_smiles(w: _Writer) -> str:
    cx = w.fmt == "cxsmiles"
    coords = bool(w.options.get("coords")) and cx
    lines: list[str] = []
    in_steps: set[str] = set()
    for step in w.sc.steps:
        try:
            text, more = rxnio.export_step(w.sc.doc, step, "smiles")
        except ReactionError as exc:
            w.notes.append(report.item("record_failed", 1, f"A reaction step was not written: {exc}", severity="error"))
            continue
        w.notes.extend(more)
        w.steps_written.append(step)
        stepped = _step_frags(w, step)
        in_steps.update(f["id"] for f in stepped)
        w.note_losses(stepped, [k for k in formats.loses("rsmiles") if k != "data"], "rsmiles")
        if n := sum(_labelled(f, perceive.prepare(f, w.sc.expansions)) for f in stepped):
            w.notes.append(formats.labels_lost(n, "SMILES"))
        lines.append(text)
    if w.fmt == "rsmiles":
        if not lines:
            raise ExportError("There is no reaction to write as reaction SMILES.")
    else:
        refused = []
        written: list[dict] = []
        for f in w.structures(False):
            if f["id"] in in_steps:
                continue
            if query.has_query(f):
                refused.append(f["id"])
                continue
            text, more = _smiles_of(f, w.sc.expansions, cx, coords)
            w.notes.extend(more)
            if not text:
                w.notes.append(report.item("record_failed", 1, "A structure could not be written as SMILES.", severity="error", objects=[f["id"]]))
                continue
            written.append(f)
            lines.append(f"{text} {f['name']}" if f.get("name") else text)
        if refused:
            w.notes.append(report.item("query_refused", len(refused), f"{len(refused)} query structure{'s' if len(refused) > 1 else ''} cannot be written as SMILES and {'were' if len(refused) > 1 else 'was'} left out; export as SMARTS or a V3000 molfile.",
                                       severity="error", objects=refused))
        w.note_losses(written, [k for k in w.lost_for("auto") if k != "names"])
    if not lines:
        raise ExportError(f"There are no structures to write as {w.name}.")
    if not coords and len(lines) > 0:
        w.notes.append(report.item("coordinates_dropped", 1, f"{w.name} keeps no coordinates; a layout is generated when it is read.", severity="info"))
    return "\n".join(lines) + "\n"


def _write_smarts(w: _Writer) -> str:
    frags = w.structures(False)
    w.require(frags)
    lines = []
    for f in frags:
        text, more = query.to_smarts(f, w.sc.expansions)
        w.notes.extend(more)
        lines.append(f"{text} {f['name']}" if f.get("name") else text)
    w.note_losses(frags, [k for k in w.lost_for("auto") if k not in ("enhanced_stereo", "rgroups")])
    return "\n".join(lines) + "\n"


def _write_inchi(w: _Writer) -> str:
    frags = w.structures(False)
    w.require(frags)
    lines = []
    for f in frags:
        conv = perceive.prepare(f, w.sc.expansions)
        text, key, more = ids.inchi(ids.identifier_mol(conv.mol))
        w.notes.extend(more)
        if not text:
            w.notes.append(report.item("record_failed", 1, "A structure has no InChI (labels, R-groups or any-atoms).", severity="error", objects=[f["id"]]))
            continue
        lines.append(key if w.fmt == "inchikey" else text)
    if not lines:
        raise ExportError(f"None of the structures can be written as {w.name}.")
    w.note_losses(frags, w.lost_for("auto"))
    if w.fmt == "inchi":
        w.notes.append(report.item("tautomer_normalised", 1, "InChI normalises tautomers and charge placement; reading it back can draw a different tautomer.", severity="info"))
    return "\n".join(lines) + "\n"


def _write_cml(w: _Writer) -> str:
    frags = w.structures(False)
    w.require(frags)
    w.steps_written = list(w.sc.steps)
    conditions = {s.get("id") or "": _conditions(w.sc.doc, s) for s in w.sc.steps}
    text, more = cml.write(frags, w.sc.steps, conditions, w.sc.expansions)
    w.notes.extend(more)
    w.note_losses(frags, w.lost_for("auto"))
    return text


def _write_cdx(w: _Writer) -> str | bytes:
    frags = w.structures(True)
    w.require(frags)
    try:
        out, more = cdxio.write(frags, w.sc.annotations, w.sc.style, w.sc.expansions, w.sc.members, binary=w.fmt == "cdx")
    except ValueError as exc:
        raise ExportError(f"{w.name}: {exc}")
    w.notes.extend(more)
    w.steps_written = list(w.sc.steps)
    w.note_losses(frags, w.lost_for("auto"))
    return out


WRITERS = {"molfile": _write_molfile, "molfile3000": _write_molfile, "sdf": _write_sdf, "rxn": _write_rxn, "rdf": _write_rdf,
           "smiles": _write_smiles, "cxsmiles": _write_smiles, "rsmiles": _write_smiles, "smarts": _write_smarts,
           "inchi": _write_inchi, "inchikey": _write_inchi, "cml": _write_cml, "cdxml": _write_cdx, "cdx": _write_cdx}


def filename(title: str, fmt: str) -> str:
    stem = UNSAFE.sub(" ", title or "").strip(" .") or "Untitled"
    stem = re.sub(r"\s+", " ", stem)[:120]
    return stem + formats.get(fmt)["extensions"][0]


def write_scope(sc: Scope, fmt: str, options: dict | None = None) -> Exported:
    spec = formats.get(fmt)
    if spec is None or not spec["write"]:
        raise ExportError(f"FormChem cannot write the format {fmt}.")
    fmt = spec["id"]
    w = _Writer(sc, fmt, options or {})
    try:
        out = WRITERS[fmt](w)
    except ExportError as exc:
        exc.report = exc.report or report.collect(w.notes)
        raise
    if fmt not in ("cdxml", "cdx"):
        w.note_annotations()
        if w.sc.steps and not w.steps_written and not spec["reactions"]:
            n = len(w.sc.steps)
            w.notes.append(report.item("reactions_dropped", n, f"{n} reaction step{'s are' if n > 1 else ' is'} written as separate structures; {w.name} has no reaction roles."))
        if w.steps_written and fmt in ("smiles", "cxsmiles", "rsmiles") and any(_conditions(sc.doc, s) for s in w.steps_written):
            w.notes.append(report.item("conditions_dropped", sum(1 for s in w.steps_written if _conditions(sc.doc, s)), "Reaction SMILES has no place for the conditions text."))
    items = report.collect([n for n in w.notes if n.get("code") not in ("query_ignored", "conditions_comment")])
    final = "molfile3000" if fmt == "molfile" and isinstance(out, str) and "V3000" in out[:400] else fmt
    binary = isinstance(out, bytes)
    mime = spec["mime"]
    return Exported(final, mime, filename(sc.title, fmt), binary, None if binary else out, out if binary else None, items)


def export_document(doc: dict, fmt: str, scope: str = "page", page: str | None = None, ids_: list[str] | None = None,
                    options: dict | None = None) -> Exported:
    return write_scope(collect(doc, scope, page, ids_), fmt, options)


def export_fragments(fragments: list[dict], fmt: str, options: dict | None = None, objects: dict | list | None = None,
                     reactions: list[dict] | None = None, expansions: dict | None = None, name: str | None = None) -> Exported:
    doc = model.empty_document(name or "Untitled")
    page = doc["pages"][0]
    extra = list(objects.values()) if isinstance(objects, dict) else list(objects or [])
    for obj in [*fragments, *extra]:
        if not isinstance(obj, dict) or not isinstance(obj.get("id"), str):
            continue
        obj = copy.deepcopy(obj)
        obj.setdefault("kind", "fragment")
        doc["objects"][obj["id"]] = obj
        page["order"].append(obj["id"])
    if reactions:
        page["reactions"] = copy.deepcopy(reactions)
    if expansions:
        doc["expansions"] = expansions
    if not name and len(fragments) == 1 and isinstance(fragments[0], dict) and fragments[0].get("name"):
        doc["title"] = str(fragments[0]["name"])
    return write_scope(collect(doc, "page"), fmt, options)

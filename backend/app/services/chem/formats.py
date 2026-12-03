FEATURES = {
    "text": "Text and captions",
    "graphics": "Arrows, plus signs, shapes and other drawing objects",
    "layout": "Positions of structures on the page",
    "coordinates": "2D coordinates (a layout is generated on reading)",
    "enhanced_stereo": "Enhanced stereo groups (AND, OR, ABS)",
    "query": "Query features (atom lists, generic atoms, bond queries)",
    "rgroups": "R-group definitions",
    "abbreviations": "Abbreviations (written as their full structures)",
    "data": "Structure data fields",
    "names": "Structure names",
    "maps": "Atom-atom map numbers",
    "conditions": "Reaction conditions text",
    "reactions": "Reaction roles",
    "steps": "More than one reaction step",
    "styles": "Colours, fonts, bond display and label styles",
    "tautomer": "The drawn tautomer and charge placement (InChI normalises them)",
}

TABLE: list[dict] = [
    {"id": "molfile", "name": "MDL molfile", "extensions": [".mol", ".mdl"], "mime": "chemical/x-mdl-molfile", "read": True, "write": True,
     "multi": False, "reactions": False, "options": {"version": ["auto", "v2000", "v3000"]},
     "loses": ["text", "graphics", "layout", "abbreviations", "data", "reactions", "styles"],
     "loses_v2000": ["enhanced_stereo", "query", "rgroups"]},
    {"id": "molfile3000", "name": "MDL molfile V3000", "extensions": [".mol"], "mime": "chemical/x-mdl-molfile", "read": True, "write": True,
     "multi": False, "reactions": False, "options": {},
     "loses": ["text", "graphics", "layout", "abbreviations", "data", "reactions", "styles"]},
    {"id": "sdf", "name": "SD file", "extensions": [".sdf", ".sd"], "mime": "chemical/x-mdl-sdfile", "read": True, "write": True,
     "multi": True, "reactions": False, "options": {"version": ["auto", "v2000", "v3000"]},
     "loses": ["text", "graphics", "layout", "abbreviations", "reactions", "styles"], "loses_v2000": ["enhanced_stereo", "query", "rgroups"]},
    {"id": "rxn", "name": "MDL reaction file", "extensions": [".rxn"], "mime": "chemical/x-mdl-rxnfile", "read": True, "write": True,
     "multi": False, "reactions": True, "options": {"version": ["auto", "v2000", "v3000"]},
     "loses": ["text", "graphics", "layout", "abbreviations", "data", "steps", "styles"], "loses_v2000": ["enhanced_stereo", "query", "rgroups"]},
    {"id": "rdf", "name": "RD file", "extensions": [".rdf", ".rd"], "mime": "chemical/x-mdl-rdfile", "read": True, "write": True,
     "multi": True, "reactions": True, "options": {"version": ["auto", "v2000", "v3000"]},
     "loses": ["text", "graphics", "layout", "abbreviations", "styles"], "loses_v2000": ["enhanced_stereo", "query", "rgroups"]},
    {"id": "smiles", "name": "SMILES", "extensions": [".smi", ".smiles"], "mime": "chemical/x-daylight-smiles", "read": True, "write": True,
     "multi": True, "reactions": True, "options": {},
     "loses": ["text", "graphics", "layout", "coordinates", "enhanced_stereo", "query", "rgroups", "abbreviations", "data", "conditions", "styles"]},
    {"id": "cxsmiles", "name": "CXSMILES", "extensions": [".cxsmi", ".cxsmiles"], "mime": "chemical/x-daylight-smiles", "read": True, "write": True,
     "multi": True, "reactions": True, "options": {"coords": [False, True]},
     "loses": ["text", "graphics", "layout", "query", "rgroups", "abbreviations", "data", "conditions", "styles"]},
    {"id": "rsmiles", "name": "Reaction SMILES", "extensions": [".smi", ".rsmi"], "mime": "chemical/x-daylight-smiles", "read": True, "write": True,
     "multi": True, "reactions": True, "options": {},
     "loses": ["text", "graphics", "layout", "coordinates", "enhanced_stereo", "query", "rgroups", "abbreviations", "data", "conditions", "styles"]},
    {"id": "smarts", "name": "SMARTS", "extensions": [".sma", ".smarts"], "mime": "text/plain", "read": True, "write": True,
     "multi": True, "reactions": False, "options": {},
     "loses": ["text", "graphics", "layout", "coordinates", "enhanced_stereo", "rgroups", "abbreviations", "data", "reactions", "styles"]},
    {"id": "inchi", "name": "InChI", "extensions": [".inchi"], "mime": "chemical/x-inchi", "read": True, "write": True,
     "multi": True, "reactions": False, "options": {},
     "loses": ["text", "graphics", "layout", "coordinates", "enhanced_stereo", "query", "rgroups", "abbreviations", "data", "names", "maps",
               "reactions", "styles", "tautomer"]},
    {"id": "inchikey", "name": "InChIKey", "extensions": [".txt"], "mime": "text/plain", "read": False, "write": True,
     "multi": True, "reactions": False, "options": {}, "loses": ["everything except a hashed identity"]},
    {"id": "cml", "name": "Chemical Markup Language", "extensions": [".cml"], "mime": "chemical/x-cml", "read": True, "write": True,
     "multi": True, "reactions": True, "options": {},
     "loses": ["text", "graphics", "layout", "enhanced_stereo", "query", "rgroups", "abbreviations", "maps", "styles"]},
    {"id": "cdxml", "name": "CDXML drawing", "extensions": [".cdxml"], "mime": "chemical/x-cdxml", "read": True, "write": True,
     "multi": True, "reactions": True, "options": {},
     "loses": ["rgroups", "abbreviations", "data", "names", "styles"]},
    {"id": "cdx", "name": "CDX drawing", "extensions": [".cdx"], "mime": "chemical/x-cdx", "read": True, "write": True, "binary": True,
     "multi": True, "reactions": True, "options": {},
     "loses": ["rgroups", "abbreviations", "data", "names", "styles"]},
]
BY_ID = {f["id"]: f for f in TABLE}
ALIASES = {"mol": "molfile", "mdl": "molfile", "v3000": "molfile3000", "sd": "sdf", "rd": "rdf", "smi": "smiles", "cxsmi": "cxsmiles",
           "sma": "smarts", "rxnv3000": "rxn", "reaction_smiles": "rsmiles"}


def get(fmt: str) -> dict | None:
    return BY_ID.get(ALIASES.get(fmt, fmt))


def by_extension(ext: str) -> dict | None:
    ext = ext.lower() if ext.startswith(".") else "." + ext.lower()
    return next((f for f in TABLE if ext in f["extensions"] and f["read"]), None)


def loses(fmt: str, version: str = "auto") -> list[str]:
    found = get(fmt)
    if found is None:
        return []
    out = list(found["loses"])
    if version == "v2000":
        out.extend(found.get("loses_v2000", []))
    return out


def describe() -> dict:
    out = []
    for f in TABLE:
        rec = {"id": f["id"], "name": f["name"], "extensions": f["extensions"], "mime": f["mime"], "read": f["read"], "write": f["write"],
               "binary": bool(f.get("binary")), "multi": f["multi"], "reactions": f["reactions"],
               "scopes": ["document", "page", "selection", "fragments"], "options": f["options"],
               "loses": [{"code": c, "text": FEATURES.get(c, c)} for c in f["loses"]]}
        if f.get("loses_v2000"):
            rec["loses_v2000"] = [{"code": c, "text": FEATURES.get(c, c)} for c in f["loses_v2000"]]
        out.append(rec)
    return {"formats": out, "features": FEATURES}

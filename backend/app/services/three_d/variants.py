import re
import string

import numpy as np

from app.services.three_d import ENGINE, ThreeDError, mmcif, pdb
from app.services.three_d.structure import Atom, Structure

CHAIN_POOL = string.ascii_uppercase + string.ascii_lowercase + string.digits
BIOMOLECULE = re.compile(r"BIOMOLECULE:\s*(\d+)")
CHAINS = re.compile(r"APPLY THE FOLLOWING TO CHAINS:\s*(.*)$")
MORE = re.compile(r"AND CHAINS:\s*(.*)$")


def assemblies_pdb(text: str) -> list[dict]:
    out: list[dict] = []
    current: dict | None = None
    chains: list[str] = []
    rows: dict[int, list[list[float]]] = {}
    for raw in text.splitlines():
        if not raw.startswith("REMARK 350"):
            continue
        body = raw[10:].strip()
        m = BIOMOLECULE.search(body)
        if m:
            current = {"id": m.group(1), "groups": []}
            out.append(current)
            continue
        if current is None:
            continue
        m = CHAINS.search(body) or MORE.search(body)
        if m:
            found = [c.strip() for c in m.group(1).replace(" ", "").split(",") if c.strip()]
            if CHAINS.search(body):
                chains = found
                rows = {}
                current["groups"].append({"chains": chains, "ops": []})
            else:
                current["groups"][-1]["chains"] += found
            continue
        if body.startswith("BIOMT") and current["groups"]:
            parts = body.split()
            try:
                row, num = int(parts[0][-1]), int(parts[1])
                vals = [float(v) for v in parts[2:6]]
            except (ValueError, IndexError):
                continue
            rows.setdefault(num, [])
            rows[num].append(vals)
            if row == 3 and len(rows[num]) == 3:
                current["groups"][-1]["ops"].append(np.array(rows[num]))
    return [a for a in out if a["groups"] and all(g["ops"] for g in a["groups"])]


def parse(text: str, fmt: str) -> Structure:
    return pdb.parse(text) if fmt == "pdb" else mmcif.parse(text)


def _choose_altloc(atoms: list[Atom], chosen: str | None) -> list[Atom]:
    groups: dict[tuple, list[Atom]] = {}
    order: list[tuple] = []
    for a in atoms:
        key = (a.model, a.chain, a.resseq, a.icode, a.resname if not a.altloc else "", a.name)
        if key not in groups:
            groups[key] = []
            order.append(key)
        groups[key].append(a)
    out: list[Atom] = []
    for key in order:
        found = groups[key]
        if len(found) == 1 or not any(a.altloc for a in found):
            out.extend(found)
            continue
        pick = next((a for a in found if a.altloc == chosen), None) if chosen else None
        out.append(pick or found[0])
    return out


def _line(a: Atom, serial: int, chain: str, xyz: np.ndarray) -> str:
    rec = "HETATM" if a.het else "ATOM  "
    name = a.name if len(a.name) >= 4 or len(a.element) == 2 else f" {a.name}"
    charge = f"{abs(a.charge)}{'+' if a.charge > 0 else '-'}" if a.charge else "  "
    return (f"{rec}{serial % 100000:5d} {name:<4} {a.resname:>3} {chain[:1]}{a.resseq % 10000:4d}{a.icode[:1] or ' '}   "
            f"{xyz[0]:8.3f}{xyz[1]:8.3f}{xyz[2]:8.3f}{a.occupancy:6.2f}{a.bfactor:6.2f}          {a.element.upper():>2}{charge}")


def write(st: Structure, altloc: str | None = None, assembly: dict | None = None) -> str:
    atoms = _choose_altloc(st.atoms, altloc)
    models = sorted({a.model for a in atoms})
    lines: list[str] = []
    used = {a.chain for a in atoms}
    pool = [c for c in CHAIN_POOL if c not in used]
    for model in models:
        if len(models) > 1:
            lines.append(f"MODEL     {model:4d}")
        serial = 0
        mine = [a for a in atoms if a.model == model]
        copies: list[tuple[list[Atom], np.ndarray | None, dict[str, str]]] = []
        if assembly is None:
            copies.append((mine, None, {}))
        else:
            fresh = iter(pool)
            for gi, g in enumerate(assembly["groups"]):
                wanted = [a for a in mine if a.chain in g["chains"]]
                for n, op in enumerate(g["ops"]):
                    rename = {} if n == 0 else {c: next(fresh, c) for c in g["chains"]}
                    copies.append((wanted, op, rename))
        for group, op, rename in copies:
            for a in group:
                xyz = np.array([a.x, a.y, a.z])
                if op is not None:
                    xyz = op[:, :3] @ xyz + op[:, 3]
                serial += 1
                lines.append(_line(a, serial, rename.get(a.chain, a.chain), xyz))
        if len(models) > 1:
            lines.append("ENDMDL")
    lines.append("END")
    return "\n".join(lines) + "\n"


def variant(text: str, fmt: str, altloc: str | None = None, assembly: str | None = None) -> dict:
    st = parse(text, fmt)
    altlocs = sorted({a.altloc for a in st.atoms if a.altloc})
    if altloc and altloc not in altlocs:
        raise ThreeDError(f"The file has no alternate location {altloc}; it has {', '.join(altlocs) or 'none'}.")
    found = assemblies_pdb(text) if fmt == "pdb" else []
    chosen = None
    if assembly and assembly not in ("asym", "0"):
        chosen = next((a for a in found if a["id"] == assembly), None)
        if chosen is None:
            raise ThreeDError(f"The file has no biological assembly {assembly}.")
    out = write(st, altloc or (altlocs[0] if altlocs else None), chosen)
    listed = [{"id": a["id"], "chains": sorted({c for g in a["groups"] for c in g["chains"]}), "copies": sum(len(g["ops"]) for g in a["groups"])} for a in found]
    return {"text": out, "format": "pdb", "altlocs": altlocs, "altloc": altloc or (altlocs[0] if altlocs else None), "assemblies": listed,
            "assembly": chosen["id"] if chosen else "asym", "models": st.models, "atoms": out.count("\nATOM") + out.count("\nHETATM") + int(out.startswith(("ATOM", "HETATM"))),
            "engine": ENGINE}

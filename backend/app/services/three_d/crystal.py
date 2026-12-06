import math
import re
from fractions import Fraction

import numpy as np
from rdkit import Chem

from app.services.three_d import ENGINE, ThreeDError, warning
from app.services.three_d.mmcif import read_blocks
from app.services.three_d.structure import element_of

ESD = re.compile(r"\(\d+\)$")
SYMOP_TAGS = ("_space_group_symop_operation_xyz", "_symmetry_equiv_pos_as_xyz", "_space_group_symop.operation_xyz")
GROUP_TAGS = ("_space_group_name_h-m_alt", "_symmetry_space_group_name_h-m", "_space_group.name_h-m_alt")
SAME = 1e-3
BOND_SLACK = 0.45
MAX_CELLS = 4
MAX_ATOMS = 20000


def is_small_molecule(text: str) -> bool:
    return "_atom_site_fract_x" in text or "_atom_site.fract_x" in text


def _num(value: str | None) -> float | None:
    if value is None or value in (".", "?"):
        return None
    try:
        return float(ESD.sub("", value.strip()))
    except ValueError:
        return None


def _op(text: str) -> tuple[np.ndarray, np.ndarray]:
    parts = [p.strip().lower().replace(" ", "") for p in text.split(",")]
    if len(parts) != 3:
        raise ThreeDError(f"Unreadable symmetry operation {text!r}.")
    rot, shift = np.zeros((3, 3)), np.zeros(3)
    for row, expr in enumerate(parts):
        for sign, term in re.findall(r"([+-]?)([^+-]+)", expr):
            s = -1.0 if sign == "-" else 1.0
            m = re.fullmatch(r"(\d*\.?\d*(?:/\d+)?)\*?([xyz])", term)
            if m:
                k = float(Fraction(m.group(1))) if m.group(1) else 1.0
                rot[row, "xyz".index(m.group(2))] += s * k
            else:
                try:
                    shift[row] += s * float(Fraction(term))
                except (ValueError, ZeroDivisionError):
                    raise ThreeDError(f"Unreadable symmetry operation {text!r}.")
    return rot, shift


def cell_matrix(a: float, b: float, c: float, alpha: float, beta: float, gamma: float) -> np.ndarray:
    al, be, ga = (math.radians(v) for v in (alpha, beta, gamma))
    cx = c * math.cos(be)
    cy = c * (math.cos(al) - math.cos(be) * math.cos(ga)) / math.sin(ga)
    cz = math.sqrt(max(0.0, c * c - cx * cx - cy * cy))
    return np.array([[a, b * math.cos(ga), cx], [0.0, b * math.sin(ga), cy], [0.0, 0.0, cz]])


def read(text: str) -> dict:
    _, items, loops = read_blocks(text)
    low = {k.lower(): v for k, v in items.items()}
    cell = [_num(low.get(k)) for k in ("_cell_length_a", "_cell_length_b", "_cell_length_c", "_cell_angle_alpha", "_cell_angle_beta", "_cell_angle_gamma")]
    if any(v is None for v in cell):
        raise ThreeDError("The CIF has no complete unit cell (_cell_length_a to _cell_angle_gamma).")
    ops: list[str] = []
    sites: list[dict] = []
    for tags, rows in loops:
        names = [t.lower() for t in tags]
        found = next((t for t in SYMOP_TAGS if t in names), None)
        if found:
            ops = [r[names.index(found)] for r in rows]
        if "_atom_site_fract_x" in names:
            col = {t: names.index(t) for t in names}

            def get(row: list[str], tag: str) -> str | None:
                return row[col[tag]] if tag in col and col[tag] < len(row) else None

            for r in rows:
                xyz = [_num(get(r, f"_atom_site_fract_{k}")) for k in "xyz"]
                if any(v is None for v in xyz):
                    continue
                label = get(r, "_atom_site_label") or "X"
                occ = _num(get(r, "_atom_site_occupancy"))
                part = get(r, "_atom_site_disorder_group")
                sites.append({"label": label, "element": element_of(get(r, "_atom_site_type_symbol") or "", label),
                              "fract": np.array(xyz), "occupancy": 1.0 if occ is None else occ,
                              "part": 0 if part in (None, ".", "?") else int(_num(part) or 0)})
    if not sites:
        raise ThreeDError("The CIF has no fractional atom positions (_atom_site_fract_x).")
    if not ops:
        ops = ["x,y,z"]
    group = next((low[k] for k in GROUP_TAGS if low.get(k)), "")
    z = _num(low.get("_cell_formula_units_z"))
    return {"cell": cell, "ops": ops, "sites": sites, "group": group, "z": None if z is None else int(z),
            "name": low.get("_chemical_name_common") or low.get("_chemical_name_systematic") or ""}


def _radius(el: str) -> float:
    try:
        return Chem.GetPeriodicTable().GetRcovalent(Chem.GetPeriodicTable().GetAtomicNumber(el))
    except Exception:
        return 0.77


def _components(cart: np.ndarray, radii: np.ndarray) -> list[list[int]]:
    n = len(cart)
    parent = list(range(n))

    def find(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for i in range(n):
        d = np.linalg.norm(cart[i + 1:] - cart[i], axis=1)
        for k in np.where(d < radii[i + 1:] + radii[i] + BOND_SLACK)[0]:
            a, b = find(i), find(i + 1 + int(k))
            if a != b:
                parent[a] = b
    groups: dict[int, list[int]] = {}
    for i in range(n):
        groups.setdefault(find(i), []).append(i)
    return list(groups.values())


SHIFTS = np.array([(i, j, k) for i in (-1, 0, 1) for j in (-1, 0, 1) for k in (-1, 0, 1)], dtype=float)


def _join(placed: list[tuple[np.ndarray, list[int]]], m: np.ndarray, radii: np.ndarray) -> list[tuple[np.ndarray, list[int]]]:
    out = [(p.copy(), c) for p, c in placed]
    done = [False] * len(out)
    for start in range(len(out)):
        if done[start]:
            continue
        done[start] = True
        todo = [start]
        while todo:
            i = todo.pop()
            pi, ci = out[i]
            ri = radii[ci]
            for j in range(len(out)):
                if done[j]:
                    continue
                pj, cj = out[j]
                rj = radii[cj]
                for s in SHIFTS:
                    d = np.linalg.norm(((pi[:, None, :] - (pj[None, :, :] + s)) @ m.T), axis=2)
                    if np.any(d < ri[:, None] + rj[None, :] + BOND_SLACK):
                        out[j] = (pj + s, cj)
                        done[j] = True
                        todo.append(j)
                        break
    return out


def pack(text: str, cells: tuple[int, int, int] = (1, 1, 1), hide_parts: set[int] | None = None) -> dict:
    data = read(text)
    if any(not 1 <= c <= MAX_CELLS for c in cells):
        raise ThreeDError(f"cells must be from 1 to {MAX_CELLS} along each axis")
    m = cell_matrix(*data["cell"])
    sites = [s for s in data["sites"] if not hide_parts or s["part"] not in hide_parts]
    if not sites:
        raise ThreeDError("Every atom is in a hidden disorder part.")
    radii = np.array([_radius(s["element"]) for s in sites])
    asym = np.array([s["fract"] for s in sites])
    pieces = _components(asym @ m.T, radii)
    placed: list[tuple[np.ndarray, list[int]]] = []
    for op in data["ops"]:
        rot, shift = _op(op)
        image = asym @ rot.T + shift
        for comp in pieces:
            pts = image[comp]
            pts = pts - np.floor(pts.mean(axis=0) + 1e-9)
            if any(len(o) == len(comp) and o == comp and np.allclose(np.sort(p, axis=0), np.sort(pts, axis=0), atol=SAME) for p, o in placed):
                continue
            placed.append((pts, comp))
    placed = _join(placed, m, radii)
    fr = np.concatenate([p for p, _ in placed])
    idx = [i for _, comp in placed for i in comp]
    keep, seen = [], []
    for k, f in enumerate(fr):
        if any(np.allclose(f, g, atol=SAME) for g in seen):
            continue
        seen.append(f)
        keep.append(k)
    fr, idx = fr[keep], [idx[k] for k in keep]
    cart = fr @ m.T
    mols = _components(cart, radii[idx])
    unit_molecules = len(mols)
    atoms = []
    for i in range(cells[0]):
        for j in range(cells[1]):
            for k in range(cells[2]):
                t = np.array([i, j, k], dtype=float) @ m.T
                for mi, mol in enumerate(mols):
                    for a in mol:
                        atoms.append((cart[a] + t, sites[idx[a]], len(atoms), mi + 1 + unit_molecules * (k + cells[2] * (j + cells[1] * i))))
    if len(atoms) > MAX_ATOMS:
        raise ThreeDError(f"The packing has {len(atoms)} atoms; at most {MAX_ATOMS}.")
    parts = sorted({s["part"] for s in data["sites"] if s["part"]})
    lines = [f"CRYST1{data['cell'][0] * cells[0]:9.3f}{data['cell'][1] * cells[1]:9.3f}{data['cell'][2] * cells[2]:9.3f}"
             f"{data['cell'][3]:7.2f}{data['cell'][4]:7.2f}{data['cell'][5]:7.2f} {data['group'][:11]:<11}{1:4d}"]
    for p, s, serial, molno in atoms:
        resn = f"DS{s['part']}" if s["part"] else ("PRT" if s["occupancy"] < 0.999 else "MOL")
        name = s["label"][:4]
        el = s["element"].upper()
        lines.append(f"HETATM{(serial + 1) % 100000:5d} {name:<4} {resn:>3} A{molno % 10000:4d}    {p[0]:8.3f}{p[1]:8.3f}{p[2]:8.3f}"
                     f"{s['occupancy']:6.2f}{0.0:6.2f}          {el:>2}")
    lines.append("END")
    notes = []
    if data["z"] is not None and data["z"] != unit_molecules and not parts:
        notes.append(warning("z_mismatch", f"The file gives Z = {data['z']}; {unit_molecules} molecules were found in the cell."))
    disordered = sum(1 for s in data["sites"] if s["occupancy"] < 0.999 or s["part"])
    return {"text": "\n".join(lines) + "\n", "format": "pdb", "cell": [round(v, 4) for v in data["cell"]], "space_group": data["group"],
            "operations": len(data["ops"]), "asymmetric_atoms": len(data["sites"]), "z": data["z"], "molecules_in_cell": unit_molecules,
            "cells": list(cells), "atoms": len(atoms), "parts": parts, "hidden_parts": sorted(hide_parts or []), "disordered_sites": disordered,
            "name": data["name"], "warnings": notes, "engine": ENGINE,
            "method": "symmetry operations applied to each asymmetric-unit fragment, fragments placed with their centroid in the cell, joined by covalent radii + 0.45 Å"}

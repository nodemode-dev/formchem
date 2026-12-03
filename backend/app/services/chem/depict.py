import os
import re
import struct
import zlib
from dataclasses import dataclass
from pathlib import Path

from rdkit import Chem
from rdkit.Chem import rdChemReactions, rdDepictor
from rdkit.Chem.Draw import rdMolDraw2D

FORMATS = ("svg", "png")
PNG_DPI = 300
POINTS_PER_INCH = 72.0
FONT_NAME = "Arimo-VariableFont_wght.ttf"
MOL_BOND = 1.5


@dataclass(frozen=True)
class Style:
    bond_length: float = 14.4
    line_width: float = 0.6
    bond_spacing: float = 0.18
    font_size: float = 10.0
    label_padding: float = 0.16
    padding: float = 0.06


JOURNAL = Style()


def font_file() -> str | None:
    roots = [os.environ.get("FORMCHEM_DIST"), os.environ.get("FORMCHEM_FONTS")]
    here = Path(__file__).resolve()
    roots += [str(here.parents[4] / "frontend" / "public"), str(here.parents[4] / "frontend" / "dist")]
    for root in filter(None, roots):
        for p in (Path(root) / "fonts" / FONT_NAME, Path(root) / FONT_NAME):
            if p.is_file():
                return str(p)
    return None


def _options(d: rdMolDraw2D.MolDraw2D, style: Style, scale: float, transparent: bool) -> None:
    o = d.drawOptions()
    o.useBWAtomPalette()
    o.fixedBondLength = style.bond_length * scale
    o.scalingFactor = style.bond_length * scale / MOL_BOND
    o.bondLineWidth = style.line_width * scale
    o.scaleBondWidth = False
    o.multipleBondOffset = style.bond_spacing
    o.fixedFontSize = max(1, round(style.font_size * scale))
    o.minFontSize = max(1, round(style.font_size * scale * 0.5))
    o.maxFontSize = max(2, round(style.font_size * scale * 2))
    o.additionalAtomLabelPadding = style.label_padding
    o.padding = style.padding
    o.clearBackground = not transparent
    found = font_file()
    if found:
        o.fontFile = found


def _size(text: str | None) -> tuple[int, int]:
    if not text:
        return -1, -1
    m = re.fullmatch(r"\s*(\d+)\s*(?:[x,]\s*(\d+))?\s*", text)
    if not m:
        raise ValueError("size must be WIDTH or WIDTHxHEIGHT in pixels, for example 400 or 600x300")
    w = int(m.group(1))
    h = int(m.group(2) or m.group(1))
    if not (16 <= w <= 10000 and 16 <= h <= 10000):
        raise ValueError("size must be between 16 and 10000 pixels")
    return w, h


def parse_size(text: str | None) -> tuple[int, int]:
    return _size(text)


def _prepared(mol: Chem.Mol) -> Chem.Mol:
    out = Chem.Mol(mol)
    if not out.GetNumConformers() or out.GetConformer().Is3D():
        if out.GetNumConformers():
            Chem.AssignStereochemistryFrom3D(out)
        rdDepictor.Compute2DCoords(out)
    conf = out.GetConformer()
    lengths = sorted((conf.GetAtomPosition(b.GetBeginAtomIdx()) - conf.GetAtomPosition(b.GetEndAtomIdx())).Length() for b in out.GetBonds())
    lengths = [x for x in lengths if x > 1e-4]
    if lengths:
        k = MOL_BOND / lengths[len(lengths) // 2]
        for i in range(out.GetNumAtoms()):
            p = conf.GetAtomPosition(i)
            conf.SetAtomPosition(i, (p.x * k, p.y * k, 0.0))
    return out


def _reaction_size(rxn: rdChemReactions.ChemicalReaction, style: Style, scale: float) -> tuple[int, int]:
    heavy = sum(t.GetNumAtoms() for t in list(rxn.GetReactants()) + list(rxn.GetProducts()))
    w = int((heavy * 1.1 + 8) * style.bond_length * scale)
    return max(200, min(w, 6000)), max(120, int(8 * style.bond_length * scale))


def _draw(d: rdMolDraw2D.MolDraw2D, item: Chem.Mol | rdChemReactions.ChemicalReaction, legend: str) -> None:
    if isinstance(item, rdChemReactions.ChemicalReaction):
        d.DrawReaction(item)
    else:
        d.DrawMolecule(_prepared(item), legend=legend)
    d.FinishDrawing()


def svg(item: Chem.Mol | rdChemReactions.ChemicalReaction, size: tuple[int, int] = (-1, -1), legend: str = "", style: Style = JOURNAL,
        transparent: bool = False) -> str:
    w, h = size
    if isinstance(item, rdChemReactions.ChemicalReaction) and w < 0:
        w, h = _reaction_size(item, style, 1.0)
    if not isinstance(item, rdChemReactions.ChemicalReaction) and not item.GetNumAtoms():
        raise ValueError("the structure has no atoms")
    d = rdMolDraw2D.MolDraw2DSVG(w, h)
    _options(d, style, 1.0, transparent)
    _draw(d, item, legend)
    text = d.GetDrawingText()
    if size[0] < 0:
        text = re.sub(r"(<svg\b[^>]*?\bwidth=['\"])([\d.]+)px(['\"][^>]*?\bheight=['\"])([\d.]+)px", r"\g<1>\g<2>pt\g<3>\g<4>pt", text, count=1)
    return text


def _png_dpi(data: bytes, dpi: int) -> bytes:
    if data[:8] != b"\x89PNG\r\n\x1a\n" or b"pHYs" in data[:256]:
        return data
    per_metre = round(dpi / 0.0254)
    body = b"pHYs" + struct.pack(">IIB", per_metre, per_metre, 1)
    chunk = struct.pack(">I", 9) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)
    end = 8 + 8 + 13 + 4
    return data[:end] + chunk + data[end:]


def png(item: Chem.Mol | rdChemReactions.ChemicalReaction, size: tuple[int, int] = (-1, -1), legend: str = "", style: Style = JOURNAL,
        dpi: int = PNG_DPI, transparent: bool = False) -> bytes:
    scale = dpi / POINTS_PER_INCH
    w, h = size
    if isinstance(item, rdChemReactions.ChemicalReaction) and w < 0:
        w, h = _reaction_size(item, style, scale)
    if not isinstance(item, rdChemReactions.ChemicalReaction) and not item.GetNumAtoms():
        raise ValueError("the structure has no atoms")
    d = rdMolDraw2D.MolDraw2DCairo(w, h)
    _options(d, style, scale, transparent)
    _draw(d, item, legend)
    return _png_dpi(d.GetDrawingText(), dpi)

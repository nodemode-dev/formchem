from rdkit import Chem
from rdkit.Chem import rdDepictor
from rdkit.Chem.Draw import rdMolDraw2D

from app.services.database import store
from app.services.database.store import DatabaseError

MIN_SIZE, MAX_SIZE = 64, 512
THEMES = ("dark", "light")
METHOD = "RDKit MolDraw2DSVG"
_GROUPS = {6: 1, 1: 1, 7: 2, 8: 3, 16: 4, 15: 5, 9: 6, 17: 7, 35: 8, 53: 9}
_PALETTES = {
    "light": ("#1d1f24", "#2f4fd0", "#d0312d", "#a37d00", "#c06a00", "#23893a", "#23893a", "#8a3b1d", "#6a2ca0"),
    "dark": ("#e8e9ec", "#7d9bff", "#ff6b66", "#f0c94a", "#ffa04d", "#74d98a", "#5fcf7a", "#e0866a", "#c58cf2"),
}


def _sentinel(k: int) -> tuple[float, float, float]:
    v = (k + 0.5) / 255.0
    return (v, v, v)


def _sentinel_hex(k: int) -> str:
    return f"#{k:02X}{k:02X}{k:02X}"


def _mol(molfile: str) -> Chem.Mol:
    mol = Chem.MolFromMolBlock(molfile, sanitize=True, removeHs=False, strictParsing=False)
    if mol is None:
        mol = Chem.MolFromMolBlock(molfile, sanitize=False, removeHs=False, strictParsing=False)
    if mol is None:
        raise DatabaseError("The stored structure could not be drawn.", 422)
    try:
        mol = Chem.RemoveHs(mol, sanitize=False)
    except Exception:
        pass
    if mol.GetNumConformers() == 0 or (mol.GetNumAtoms() > 1 and not any(abs(x) + abs(y) > 1e-6 for x, y, _ in mol.GetConformer().GetPositions())):
        rdDepictor.Compute2DCoords(mol)
    return mol


def render(molfile: str, size: int) -> str:
    mol = _mol(molfile)
    drawer = rdMolDraw2D.MolDraw2DSVG(size, size)
    opts = drawer.drawOptions()
    opts.clearBackground = False
    opts.padding = 0.08
    opts.bondLineWidth = 1.5 if size <= 160 else 2.0
    opts.fixedBondLength = max(14.0, size / 5.0)
    palette = {-1: _sentinel(1)}
    palette.update({z: _sentinel(k) for z, k in _GROUPS.items()})
    opts.setAtomPalette(palette)
    try:
        prepared = rdMolDraw2D.PrepareMolForDrawing(mol)
    except Exception:
        prepared = mol
    drawer.DrawMolecule(prepared)
    drawer.FinishDrawing()
    text = drawer.GetDrawingText()
    start = text.find("<svg")
    return text[start:] if start >= 0 else text


def themed(svg: str, theme: str) -> str:
    colours = _PALETTES["light" if theme == "light" else "dark"]
    for k, colour in enumerate(colours, start=1):
        svg = svg.replace(_sentinel_hex(k), colour)
    return svg


def svg(db: store.Database, uid: str, size: int = 128, theme: str = "dark") -> str:
    size = max(MIN_SIZE, min(MAX_SIZE, int(size)))
    with store.reading(db):
        row = db.conn.execute("SELECT c.id, c.molfile, t.svg FROM compounds c LEFT JOIN thumbs t ON t.compound = c.id AND t.size = ? WHERE c.uid = ?",
                              (size, uid)).fetchone()
    if row is None:
        raise DatabaseError(f"There is no record {uid}.", 404)
    cached = row["svg"]
    if cached is None:
        cached = render(row["molfile"], size)
        if not db.readonly:
            with store.writing(db) as conn:
                if conn.execute("SELECT 1 FROM compounds WHERE id = ?", (row["id"],)).fetchone():
                    conn.execute("INSERT OR REPLACE INTO thumbs (compound, size, svg) VALUES (?, ?, ?)", (row["id"], size, cached))
    return themed(cached, theme)

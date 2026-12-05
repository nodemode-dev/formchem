import argparse
import io
import struct
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
MASTERS = ROOT / "assets" / "icon_src" / "masters"
APP = MASTERS / "formchem_icon_dark.png"
CARD = MASTERS / "formchem_dark_transparent_noshadow.png"
SMALL = 48
ICNS_TYPES = [("icp4", 16), ("icp5", 32), ("icp6", 64), ("ic07", 128), ("ic08", 256), ("ic09", 512), ("ic10", 1024), ("ic11", 32), ("ic12", 64), ("ic13", 256), ("ic14", 512)]
ICO_SIZES = [16, 24, 32, 48, 64, 128, 256]
FAVICON_SIZES = [16, 32, 48]
FONT = ROOT / "frontend" / "public" / "fonts" / "Arimo-VariableFont_wght.ttf"
DOCUMENTS = {"fchem": ("FCHEM", False), "fcdb": ("FCDB", True)}
DOC_DIR = "src-tauri/icons/documents"
DOC_PNG_SIZES = [16, 32, 48, 64, 128, 256, 512]
DOC_SIDE = 1024
SHEET = (236, 80, 788, 944)
SHEET_RADIUS = 44
FOLD = 168
STACK_OFFSET = 40
PAPER = (246, 245, 250, 255)
PAPER_BACK = (222, 219, 231, 255)
PAPER_EDGE = (196, 192, 208, 255)
FOLD_FILL = (214, 210, 225, 255)
INK = (43, 40, 56, 255)


def load(path: Path) -> Image.Image:
    return Image.open(path).convert("RGBA")


def card_square(card: Image.Image) -> Image.Image:
    box = card.getbbox() or (0, 0, card.width, card.height)
    piece = card.crop(box)
    side = max(piece.size)
    square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    square.alpha_composite(piece, ((side - piece.width) // 2, (side - piece.height) // 2))
    return square


def sized(app: Image.Image, card: Image.Image, size: int) -> Image.Image:
    source = card if size <= SMALL else app
    return source.resize((size, size), Image.LANCZOS)


def png_bytes(image: Image.Image) -> bytes:
    out = io.BytesIO()
    image.save(out, "PNG", optimize=True)
    return out.getvalue()


def ico(images: list[tuple[int, bytes]]) -> bytes:
    header = struct.pack("<HHH", 0, 1, len(images))
    offset = 6 + 16 * len(images)
    entries = b""
    for size, data in images:
        entries += struct.pack("<BBBBHHII", size % 256, size % 256, 0, 0, 1, 32, len(data), offset)
        offset += len(data)
    return header + entries + b"".join(data for _, data in images)


def icns(master: Image.Image, small: Image.Image | None = None) -> bytes:
    body = b""
    for kind, size in ICNS_TYPES:
        source = small if small is not None and size <= SMALL else master
        data = png_bytes(source.resize((size, size), Image.LANCZOS))
        body += kind.encode() + struct.pack(">I", 8 + len(data)) + data
    return b"icns" + struct.pack(">I", 8 + len(body)) + body


def sheet(box: tuple[int, int, int, int], fill: tuple[int, ...], folded: bool) -> Image.Image:
    x0, y0, x1, y1 = box
    layer = Image.new("RGBA", (DOC_SIDE, DOC_SIDE), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    draw.rounded_rectangle(box, SHEET_RADIUS, fill=fill, outline=PAPER_EDGE, width=6)
    if folded:
        draw.polygon([(x1 - FOLD, y0 - 2), (x1 + 2, y0 - 2), (x1 + 2, y0 + FOLD)], fill=(0, 0, 0, 0))
        draw.line([(x1 - FOLD, y0 + 1), (x1 - 1, y0 + FOLD)], fill=PAPER_EDGE, width=6)
        draw.polygon([(x1 - FOLD, y0), (x1 - FOLD, y0 + FOLD - 24), (x1 - 24, y0 + FOLD)], fill=FOLD_FILL, outline=PAPER_EDGE)
    return layer


def document_icon(card: Image.Image, label: str, stacked: bool, small: bool) -> Image.Image:
    canvas = Image.new("RGBA", (DOC_SIDE, DOC_SIDE), (0, 0, 0, 0))
    x0, y0, x1, y1 = SHEET
    layers = []
    if stacked:
        layers.append(sheet((x0 + STACK_OFFSET, y0 - STACK_OFFSET, x1 + STACK_OFFSET, y1 - STACK_OFFSET), PAPER_BACK, False))
    layers.append(sheet(SHEET, PAPER, True))
    for layer in layers:
        shadow = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        shadow.putalpha(layer.getchannel("A").point(lambda a: a * 70 // 255))
        canvas.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(14)), (0, 10))
        canvas.alpha_composite(layer)
    width = (x1 - x0) - (40 if small else 90)
    mark = card.resize((width, width), Image.LANCZOS)
    top = (y0 + y1) // 2 - width // 2 if small else y0 + 150
    canvas.alpha_composite(mark, ((x0 + x1) // 2 - width // 2, top))
    if not small:
        font = ImageFont.truetype(str(FONT), 132)
        try:
            font.set_variation_by_name("Bold")
        except (OSError, ValueError):
            pass
        draw = ImageDraw.Draw(canvas)
        draw.text(((x0 + x1) // 2, y1 - 150), label, font=font, fill=INK, anchor="mm")
    return canvas


def document_sized(card: Image.Image, label: str, stacked: bool, size: int) -> Image.Image:
    return document_icon(card, label, stacked, size <= SMALL).resize((size, size), Image.LANCZOS)


def save(image: Image.Image, relative: str) -> None:
    target = ROOT / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    image.save(target, "PNG", optimize=True)
    print(relative)


def write(data: bytes, relative: str) -> None:
    target = ROOT / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    print(relative)


def main() -> None:
    parser = argparse.ArgumentParser(description="Regenerate the FormChem raster icons from the owner's masters in assets/icon_src/masters.")
    parser.add_argument("--web", action="store_true", help="also write the favicon and web app icons into frontend/public")
    args = parser.parse_args()
    app = load(APP)
    card = card_square(load(CARD))

    save(sized(app, card, 256), "assets/app-icon/formchem-256.png")
    save(app, "assets/formchem_icon.png")
    save(app, "assets/formchem_icon_macos.png")
    save(sized(app, card, 512), "assets/formchem_folder_icon.png")

    save(sized(app, card, 32), "src-tauri/icons/32x32.png")
    save(sized(app, card, 128), "src-tauri/icons/128x128.png")
    save(sized(app, card, 256), "src-tauri/icons/128x128@2x.png")
    save(app, "src-tauri/icons/icon.png")
    write(ico([(n, png_bytes(sized(app, card, n))) for n in ICO_SIZES]), "src-tauri/icons/icon.ico")
    write(icns(app), "src-tauri/icons/icon.icns")

    for ext, (label, stacked) in DOCUMENTS.items():
        large = document_icon(card, label, stacked, False)
        for n in DOC_PNG_SIZES:
            save(document_sized(card, label, stacked, n), f"{DOC_DIR}/{ext}-{n}.png")
        write(ico([(n, png_bytes(document_sized(card, label, stacked, n))) for n in ICO_SIZES]), f"{DOC_DIR}/{ext}.ico")
        write(icns(large, document_icon(card, label, stacked, True)), f"{DOC_DIR}/{ext}.icns")

    if args.web:
        save(sized(app, card, 192), "frontend/public/icon-192.png")
        save(sized(app, card, 512), "frontend/public/icon-512.png")
        save(sized(app, card, 64), "frontend/public/favicon.png")
        touch = Image.new("RGBA", (180, 180), (16, 15, 20, 255))
        touch.alpha_composite(sized(app, card, 180))
        save(touch.convert("RGB"), "frontend/public/apple-touch-icon.png")
        write(ico([(n, png_bytes(sized(app, card, n))) for n in FAVICON_SIZES]), "frontend/public/favicon.ico")


if __name__ == "__main__":
    main()

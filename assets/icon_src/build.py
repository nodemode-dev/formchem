import argparse
import io
import struct
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
MASTERS = ROOT / "assets" / "icon_src" / "masters"
APP = MASTERS / "formchem_icon_dark.png"
CARD = MASTERS / "formchem_dark_transparent_noshadow.png"
SMALL = 48
ICNS_TYPES = [("icp4", 16), ("icp5", 32), ("icp6", 64), ("ic07", 128), ("ic08", 256), ("ic09", 512), ("ic10", 1024), ("ic11", 32), ("ic12", 64), ("ic13", 256), ("ic14", 512)]
ICO_SIZES = [16, 24, 32, 48, 64, 128, 256]
FAVICON_SIZES = [16, 32, 48]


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


def icns(master: Image.Image) -> bytes:
    body = b""
    for kind, size in ICNS_TYPES:
        data = png_bytes(master.resize((size, size), Image.LANCZOS))
        body += kind.encode() + struct.pack(">I", 8 + len(data)) + data
    return b"icns" + struct.pack(">I", 8 + len(body)) + body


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

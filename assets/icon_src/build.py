import argparse
import io
import struct
from pathlib import Path

import cairosvg
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
MARK = ROOT / "assets" / "formchem_mark.svg"
CANVAS = 1024
MAC_TILE = 824
MAC_MARGIN = (CANVAS - MAC_TILE) // 2
SHADOW_DY = 12
SHADOW_BLUR = 14
SHADOW_ALPHA = 0.5
ICNS_TYPES = [("icp4", 16), ("icp5", 32), ("icp6", 64), ("ic07", 128), ("ic08", 256), ("ic09", 512), ("ic10", 1024), ("ic11", 32), ("ic12", 64), ("ic13", 256), ("ic14", 512)]
ICO_SIZES = [16, 24, 32, 48, 64, 128, 256]
FAVICON_SIZES = [16, 32, 48]


def render(svg: str, size: int) -> Image.Image:
    data = cairosvg.svg2png(bytestring=svg.encode(), output_width=size, output_height=size)
    return Image.open(io.BytesIO(data)).convert("RGBA")


def full(svg: str, size: int) -> Image.Image:
    return render(svg, size)


def mac_master(svg: str) -> Image.Image:
    tile = render(svg.replace('viewBox="0 0 64 64"', 'viewBox="4 4 56 56"'), MAC_TILE)
    shadow = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    alpha = tile.getchannel("A").point(lambda a: int(a * SHADOW_ALPHA))
    dark = Image.new("RGBA", tile.size, (0, 0, 0, 255))
    dark.putalpha(alpha)
    shadow.alpha_composite(dark, (MAC_MARGIN, MAC_MARGIN + SHADOW_DY))
    shadow = shadow.filter(ImageFilter.GaussianBlur(SHADOW_BLUR))
    shadow.alpha_composite(tile, (MAC_MARGIN, MAC_MARGIN))
    return shadow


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
    parser = argparse.ArgumentParser(description="Regenerate the FormChem raster icons from assets/formchem_mark.svg.")
    parser.add_argument("--web", action="store_true", help="also write the favicon and web app icons into frontend/public")
    args = parser.parse_args()
    svg = MARK.read_text(encoding="utf-8")
    mac = mac_master(svg)

    save(full(svg, 256), "assets/app-icon/formchem-256.png")
    save(full(svg, 1024), "assets/formchem_icon.png")
    save(mac, "assets/formchem_icon_macos.png")
    save(full(svg, 512), "assets/formchem_folder_icon.png")

    save(full(svg, 32), "src-tauri/icons/32x32.png")
    save(full(svg, 128), "src-tauri/icons/128x128.png")
    save(full(svg, 256), "src-tauri/icons/128x128@2x.png")
    save(full(svg, 1024), "src-tauri/icons/icon.png")
    write(ico([(n, png_bytes(full(svg, n))) for n in ICO_SIZES]), "src-tauri/icons/icon.ico")
    write(icns(mac), "src-tauri/icons/icon.icns")

    if args.web:
        save(full(svg, 192), "frontend/public/icon-192.png")
        save(full(svg, 512), "frontend/public/icon-512.png")
        save(full(svg, 64), "frontend/public/favicon.png")
        touch = Image.new("RGBA", (180, 180), (16, 15, 20, 255))
        touch.alpha_composite(full(svg, 180))
        save(touch.convert("RGB"), "frontend/public/apple-touch-icon.png")
        write(ico([(n, png_bytes(full(svg, n))) for n in FAVICON_SIZES]), "frontend/public/favicon.ico")


if __name__ == "__main__":
    main()

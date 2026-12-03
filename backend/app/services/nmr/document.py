from app.services import model
from app.services.agent_out import free_spot, page_of
from app.services.chem import DEFAULT_BOND_LENGTH, geometry
from app.services.chem.reactions import fresh_id, used_ids
from app.services.nmr import METHOD, VERSION, predict, simulate

WIDTH_BONDS = 25.0
HEIGHT_BONDS = 13.0
GAP_BONDS = 2.0
LABEL_ROOM_BONDS = (0.5, 1.5, 0.5, 3.0)


class DocumentError(ValueError):
    def __init__(self, message: str, status: int = 422) -> None:
        super().__init__(message)
        self.status = status


def _bond(doc: dict) -> float:
    return float(model.resolve_style(doc).get("bond_length") or DEFAULT_BOND_LENGTH)


def fragment(doc: dict, fid: str) -> dict:
    frag = (doc.get("objects") or {}).get(fid)
    if not isinstance(frag, dict):
        raise DocumentError(f"{fid} is not an object of this drawing.", 404)
    if frag.get("kind") != "fragment":
        raise DocumentError(f"{fid} is a {frag.get('kind')}, not a structure.")
    if not frag.get("atoms"):
        raise DocumentError(f"{fid} has no atoms.")
    return frag


def _labelled(box: geometry.Box, bond: float) -> geometry.Box:
    left, top, right, bottom = LABEL_ROOM_BONDS
    return (box[0] - left * bond, box[1] - top * bond, box[2] + right * bond, box[3] + bottom * bond)


def _clear(doc: dict, page: dict, box: geometry.Box, style: dict, skip: set[str]) -> bool:
    bond = _bond(doc)
    want = _labelled(box, bond)
    objects = doc.get("objects") or {}
    for oid in page.get("order") or []:
        if not isinstance(oid, str) or oid in skip:
            continue
        b = geometry.object_box(doc, oid, style)
        if b and (objects.get(oid) or {}).get("kind") == "spectrum":
            b = _labelled(b, bond)
        if b and b[0] < want[2] and want[0] < b[2] and b[1] < want[3] and want[1] < b[3]:
            return False
    return True


def _page_width(page: dict) -> float:
    size = page.get("size")
    return float(size["w"]) if isinstance(size, dict) and isinstance(size.get("w"), (int, float)) else float("inf")


def _on_page(page: dict, x: float, w: float, margin: float) -> bool:
    return x + w <= _page_width(page) - margin


def place(doc: dict, page: dict, fid: str, w: float, h: float) -> tuple[float, float]:
    style = model.resolve_style(doc)
    gap = GAP_BONDS * _bond(doc)
    box = geometry.object_box(doc, fid, style)
    if box is None:
        return free_spot(doc, page.get("id"), w, h)
    margin = float(page.get("margins", 36) or 0)
    middle = (box[1] + box[3]) / 2
    left = max(margin, min(box[0], _page_width(page) - margin - w))
    below = [(left, box[3] + gap)]
    below += [(left, b[3] + LABEL_ROOM_BONDS[3] * _bond(doc) + gap) for b in _spectra_below(doc, page, box, style)]
    for x, y in [(box[2] + gap, max(margin, middle - h / 2))] + below:
        if _on_page(page, x, w, margin) and _clear(doc, page, (x, y, x + w, y + h), style, {fid}):
            return round(x, 3), round(y, 3)
    return free_spot(doc, page.get("id"), w, h)


def _spectra_below(doc: dict, page: dict, box: geometry.Box, style: dict) -> list[geometry.Box]:
    objects = doc.get("objects") or {}
    found = [geometry.object_box(doc, oid, style) for oid in page.get("order") or [] if isinstance(oid, str) and (objects.get(oid) or {}).get("kind") == "spectrum"]
    return sorted((b for b in found if b and b[3] >= box[1]), key=lambda b: b[3])


def annotations(result: dict, fid: str, used: set[str], old: dict | None = None) -> dict:
    old = old or {}
    prior = {(key, tuple((m.get("atoms") or {}).get("atoms") or [])): m.get("id")
             for key in ("multiplets", "peaks", "integrals") for m in old.get(key) or [] if isinstance(m, dict)}

    def ident(atoms: list[str], key: str) -> str:
        found = prior.get((key, tuple(atoms)))
        if found and found not in used:
            used.add(found)
            return found
        return fresh_id(used, "k")

    out: dict = {}
    marks = simulate.multiplets(result, fid)
    if result["nucleus"] == "1H":
        out["multiplets"] = [{"id": ident(m["atoms"]["atoms"], "multiplets"), "from": m["from"], "to": m["to"], "shift": m["shift"], "kind": m["kind"],
                              "j": m["j"], "atoms": m["atoms"]} for m in marks]
        out["integrals"] = [{"id": ident(m["atoms"]["atoms"], "integrals"), "from": m["integral"][0], "to": m["integral"][1], "value": m["count"],
                             "atoms": m["atoms"]} for m in marks]
    else:
        heights = simulate.spectrum(result)
        tops = {}
        for ln in heights["lines"]:
            tops[ln["signal"]] = max(tops.get(ln["signal"], 0.0), ln["height"])
        out["peaks"] = [{"id": ident(m["atoms"]["atoms"], "peaks"), "x": m["shift"], "y": round(min(100.0, tops.get(m["id"], 0.0)), 2),
                         "label": f"{m['shift']:.1f}", "atoms": m["atoms"]} for m in marks]
    return out


def spectrum_ops(doc: dict, fid: str, nucleus: str = "1H", frequency: float | None = None, x: float | None = None, y: float | None = None,
                 w: float | None = None, h: float | None = None, name: str | None = None) -> tuple[list[dict], dict, dict]:
    frag = fragment(doc, fid)
    try:
        result = predict.predict(frag, nucleus, frequency, doc.get("expansions"))
    except predict.PredictError as exc:
        raise DocumentError(str(exc)) from exc
    page = page_of(doc, [fid])
    if page is None:
        raise DocumentError("The drawing has no page.")
    bond = _bond(doc)
    width = float(w) if w else round(WIDTH_BONDS * bond, 2)
    height = float(h) if h else round(HEIGHT_BONDS * bond, 2)
    if width <= 0 or height <= 0:
        raise DocumentError("w and h must be positive")
    if x is None or y is None:
        px, py = place(doc, page, fid, width, height)
        x = px if x is None else x
        y = py if y is None else y
    used = used_ids(doc)
    oid = fresh_id(used, "o")
    obj = {
        "id": oid, "kind": "spectrum", "name": name or f"Predicted {nucleus} NMR",
        "x": float(x), "y": float(y), "w": width, "h": height,
        "technique": "nmr", "nucleus": nucleus,
        "source": {"predicted": {"fragment": fid, "method": METHOD, "version": VERSION, "frequency": result["frequency"]}},
        **annotations(result, fid, used),
    }
    ops = [{"op": "set", "path": ["objects", oid], "value": obj},
           {"op": "ins", "path": ["pages", {"id": page["id"]}, "order"], "value": oid}]
    return ops, obj, result


def refresh_ops(doc: dict, oid: str) -> tuple[list[dict], dict, dict]:
    obj = (doc.get("objects") or {}).get(oid)
    if not isinstance(obj, dict) or obj.get("kind") != "spectrum":
        raise DocumentError(f"{oid} is not a spectrum of this drawing.", 404)
    src = (obj.get("source") or {}).get("predicted")
    if not isinstance(src, dict):
        raise DocumentError(f"{oid} is a measured spectrum; only predicted spectra are recomputed.")
    frag = fragment(doc, src.get("fragment"))
    try:
        result = predict.predict(frag, obj.get("nucleus") or "1H", src.get("frequency"), doc.get("expansions"))
    except predict.PredictError as exc:
        raise DocumentError(str(exc)) from exc
    used = used_ids(doc) - {m.get("id") for key in ("multiplets", "peaks", "integrals") for m in obj.get(key) or []}
    fresh = annotations(result, src["fragment"], used, obj)
    ops = []
    base = ["objects", oid]
    for key in ("multiplets", "integrals", "peaks"):
        if key in fresh and fresh[key] != obj.get(key):
            ops.append({"op": "set", "path": base + [key], "value": fresh[key]})
        elif key not in fresh and key in obj:
            ops.append({"op": "set", "path": base + [key]})
    if src.get("version") != VERSION or src.get("method") != METHOD:
        ops.append({"op": "set", "path": base + ["source"], "value": {"predicted": {**src, "method": METHOD, "version": VERSION}}})
    return ops, fresh, result

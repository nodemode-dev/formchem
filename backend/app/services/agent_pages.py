import copy

from app.services import mcp_contract, model
from app.services.chem import geometry

SIDE = (36.0, 5000.0)
MARGIN = (0.0, 288.0)
PAPERS = {"letter": (612.0, 792.0), "a4": (595.28, 841.89), "a5": (419.53, 595.28), "a3": (841.89, 1190.55), "legal": (612.0, 1008.0), "tabloid": (792.0, 1224.0)}


class ToolError(Exception):
    pass


_tool = mcp_contract.described


def _ok(text: str, data: dict | None = None) -> dict:
    out = {"content": [{"type": "text", "text": text}]}
    if data is not None:
        out["structuredContent"] = data
    return out


def _fail(text: str) -> dict:
    return {"content": [{"type": "text", "text": text}], "isError": True}


_DOC = {"type": "string", "description": "Drawing id from list_open_documents; may be left out when one drawing is open"}
_PAGE = {"type": "integer", "description": "Page number, 1 based (default 1)"}

TOOLS = [
    _tool("list_pages", "The pages of a drawing in order: number, id, name, size in points (or auto for an auto-grow canvas), orientation, margins, header, "
          "footer and how many top-level objects each holds.", {"doc": _DOC},
          title="List a drawing's pages", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("add_page", "Adds an empty page to a drawing after page after (default the last), with that page's size, margins, header and footer unless given. "
          "One undo step labelled with the tool name.",
          {"doc": _DOC, "after": {"type": "integer", "description": "Page number to add after, 1 based; 0 adds a first page"},
           "paper": {"type": "string", "enum": sorted(PAPERS)}, "orientation": {"type": "string", "enum": ["portrait", "landscape"]}},
          title="Add a page", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("delete_page", "Deletes a page and every object on it as one undo step. A drawing keeps at least one page.", {"doc": _DOC, "page": _PAGE}, ["page"],
          title="Delete a page", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("set_page", "Changes a page's setup: size (width and height in points, 36 to 5000, or paper with orientation), auto (an auto-grow canvas that "
          "fits the drawing plus the margin), margins, header and footer (fields {page}, {pages}, {file}, {date}) and name. all applies the size, margins, "
          "header and footer to every page. Objects never move.",
          {"doc": _DOC, "page": _PAGE, "width": {"type": "number"}, "height": {"type": "number"}, "paper": {"type": "string", "enum": sorted(PAPERS)},
           "orientation": {"type": "string", "enum": ["portrait", "landscape"]}, "auto": {"type": "boolean"}, "margins": {"type": "number"},
           "header": {"type": "string"}, "footer": {"type": "string"}, "name": {"type": "string"}, "all": {"type": "boolean"}},
          title="Change a page's setup", readOnlyHint=False, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("fit_page_to_drawing", "Shrinks a page to its drawing plus the page margin and moves the drawing to the top left margin, for a single-figure "
          "journal file. Bounds are the engine's estimate (fragment atoms and labels, text, arrows, shapes).", {"doc": _DOC, "page": _PAGE},
          title="Fit a page to its drawing", readOnlyHint=False, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("list_objects", "The objects on a page, top level first, with id, kind, name, parent group, hidden and locked flags and the bounding box in "
          "points (x, y, w, h, the engine's estimate). kind filters by object kind.",
          {"doc": _DOC, "page": _PAGE, "kind": {"type": "string", "description": "Only objects of this kind (fragment, text, arrow, table, tlc ...)"}},
          title="List the objects on a page", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("undo_agent_changes", "Takes back agent changes in a drawing: without step it lists the agent steps still on the undo stack (newest first, with "
          "how many steps going back to each costs and how many of those are the person's); with step it undoes every step back to before it. "
          "Every undone step can be redone.", {"doc": _DOC, "step": {"type": "string", "description": "Agent step id from the listing"}},
          title="Take back agent changes", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
]
NAMES = frozenset(t["name"] for t in TOOLS)
MUTATING = frozenset({"add_page", "delete_page", "set_page", "fit_page_to_drawing"})


def mutating(name: str, args: dict) -> bool:
    if name == "undo_agent_changes":
        return bool(args.get("step"))
    return name in MUTATING


def _session(args: dict):
    from app.services.store import STORE
    wanted = str(args.get("doc") or "").strip()
    if wanted:
        if wanted not in STORE.sessions:
            raise ToolError(f"No open drawing has the id {wanted}. list_open_documents lists the open drawings.")
        return STORE.get(wanted)
    if len(STORE.sessions) == 1:
        return next(iter(STORE.sessions.values()))
    raise ToolError("Give doc, an id from list_open_documents." if STORE.sessions else "No drawing is open.")


def _page(doc: dict, args: dict, key: str = "page") -> tuple[int, dict]:
    pages = doc.get("pages") or []
    n = args.get(key, 1)
    if isinstance(n, bool) or not isinstance(n, int) or not 1 <= n <= len(pages):
        raise ToolError(f"The drawing has {len(pages)} page{'' if len(pages) == 1 else 's'}; give a page number from 1 to {len(pages)}.")
    return n - 1, pages[n - 1]


def _size_text(size) -> str:
    if size == "auto":
        return "auto-grow"
    w, h = size["w"], size["h"]
    return f"{w:g} x {h:g} pt {'landscape' if w > h else 'portrait'}"


def _page_row(doc: dict, i: int, p: dict) -> dict:
    return {"number": i + 1, "id": p["id"], "name": p.get("name"), "size": p.get("size"), "margins": p.get("margins", 36), "header": p.get("header"),
            "footer": p.get("footer"), "objects": len(p.get("order") or [])}


def _walk(doc: dict, ids: list, parent: str | None, out: list, depth: int = 0) -> None:
    for oid in ids:
        o = (doc.get("objects") or {}).get(oid)
        if not isinstance(o, dict) or depth > 32:
            continue
        out.append((oid, parent))
        if o.get("kind") == "group":
            _walk(doc, o.get("children") or [], oid, out, depth + 1)


def _clamp(v, low: float, high: float) -> float:
    return round(min(high, max(low, float(v))), 2)


def _size_from(args: dict, current) -> object:
    if args.get("auto") is True:
        return "auto"
    w, h = args.get("width"), args.get("height")
    paper = PAPERS.get(str(args.get("paper") or "").lower())
    if paper:
        w, h = paper
    if not (isinstance(w, (int, float)) and isinstance(h, (int, float))):
        if args.get("orientation") and isinstance(current, dict):
            w, h = current["w"], current["h"]
        else:
            return None
    lo, hi = sorted((float(w), float(h)))
    orient = args.get("orientation")
    if orient == "landscape":
        w, h = hi, lo
    elif orient == "portrait":
        w, h = lo, hi
    return {"w": _clamp(w, *SIDE), "h": _clamp(h, *SIDE)}


def _page_ops(page: dict, args: dict) -> list[dict]:
    ops = []
    path = ["pages", {"id": page["id"]}]
    size = _size_from(args, page.get("size"))
    if size is not None and size != page.get("size"):
        ops.append({"op": "set", "path": [*path, "size"], "value": size})
    m = args.get("margins")
    if isinstance(m, (int, float)) and not isinstance(m, bool) and _clamp(m, *MARGIN) != page.get("margins", 36):
        ops.append({"op": "set", "path": [*path, "margins"], "value": _clamp(m, *MARGIN)})
    for key in ("header", "footer"):
        v = args.get(key)
        if isinstance(v, str) and v.strip() != (page.get(key) or ""):
            ops.append({"op": "set", "path": [*path, key], **({"value": v.strip()} if v.strip() else {})})
    return ops


async def _apply(s, label: str, ops: list[dict], agent: str) -> dict:
    from app.services.store import STORE
    return await STORE.apply(s.id, {"label": label, "ops": ops}, "agent", agent=agent)


async def call(name: str, args: dict, agent_name: str) -> dict:
    args = args if isinstance(args, dict) else {}
    try:
        s = _session(args)
        with s.lock:
            doc = copy.deepcopy(s.doc)
        style = model.resolve_style(doc)
        if name == "list_pages":
            rows = [_page_row(doc, i, p) for i, p in enumerate(doc["pages"])]
            lines = [f"{r['number']}. {r['name'] or 'Page ' + str(r['number'])} ({r['id']}): {_size_text(r['size'])}, margins {r['margins']:g} pt, "
                     f"{r['objects']} object{'' if r['objects'] == 1 else 's'}" + (f", header \"{r['header']}\"" if r['header'] else "") for r in rows]
            return _ok(f"\"{doc.get('title') or 'Untitled'}\" ({s.id}) has {len(rows)} page{'' if len(rows) == 1 else 's'}:\n" + "\n".join(lines), {"doc": s.id, "pages": rows})
        if name == "list_objects":
            i, page = _page(doc, args)
            found: list = []
            _walk(doc, page.get("order") or [], None, found)
            kind = args.get("kind")
            rows = []
            for oid, parent in found:
                o = doc["objects"][oid]
                if kind and o.get("kind") != kind:
                    continue
                box = geometry.object_box(doc, oid, style)
                rows.append({"id": oid, "kind": o.get("kind"), "name": o.get("name"), "parent": parent, "hidden": bool(o.get("hidden")), "locked": bool(o.get("locked")),
                             "box": None if box is None else {"x": round(box[0], 2), "y": round(box[1], 2), "w": round(box[2] - box[0], 2), "h": round(box[3] - box[1], 2)}})
            lines = [f"{r['id']} {r['kind']}" + (f" in {r['parent']}" if r['parent'] else "") + (f" at {r['box']['x']:g},{r['box']['y']:g} size {r['box']['w']:g} x {r['box']['h']:g} pt" if r['box'] else "")
                     for r in rows[:80]]
            more = f"\n... and {len(rows) - 80} more" if len(rows) > 80 else ""
            return _ok(f"Page {i + 1} holds {len(rows)} object{'' if len(rows) == 1 else 's'} (boxes by FormChem geometry.object_box, an estimate):\n" + "\n".join(lines) + more,
                       {"doc": s.id, "page": page["id"], "objects": rows, "method": "geometry.object_box"})
        if name == "add_page":
            pages = doc["pages"]
            after = args.get("after", len(pages))
            if isinstance(after, bool) or not isinstance(after, int) or not 0 <= after <= len(pages):
                raise ToolError(f"after goes from 0 to {len(pages)}.")
            like = pages[after - 1] if after else pages[0]
            page = {"id": model.new_id("p"), "size": copy.deepcopy(like.get("size")), "margins": like.get("margins", 36), "order": []}
            for key in ("header", "footer"):
                if like.get(key):
                    page[key] = like[key]
            size = _size_from(args, page["size"])
            if size is not None:
                page["size"] = size
            res = await _apply(s, "add_page", [{"op": "ins", "path": ["pages"], "index": after, "value": page}], agent_name)
            return _ok(f"Added page {after + 1} ({page['id']}, {_size_text(page['size'])}) to {s.id}; undo step {res['tx']['id']}.", {"page": page["id"], "number": after + 1, "tx": res["tx"]["id"]})
        if name == "delete_page":
            if len(doc["pages"]) < 2:
                raise ToolError("A drawing keeps at least one page.")
            i, page = _page(doc, args)
            found: list = []
            _walk(doc, page.get("order") or [], None, found)
            ops = [{"op": "del", "path": ["pages"], "id": page["id"]}] + [{"op": "set", "path": ["objects", oid]} for oid, _ in found]
            res = await _apply(s, "delete_page", ops, agent_name)
            return _ok(f"Deleted page {i + 1} ({page['id']}) and its {len(found)} object{'' if len(found) == 1 else 's'}; undo step {res['tx']['id']}.",
                       {"deleted": page["id"], "objects": [oid for oid, _ in found], "tx": res["tx"]["id"]})
        if name == "set_page":
            targets = doc["pages"] if args.get("all") is True else [_page(doc, args)[1]]
            ops = [op for p in targets for op in _page_ops(p, args)]
            if not args.get("all") and isinstance(args.get("name"), str) and args["name"].strip() != (targets[0].get("name") or ""):
                v = args["name"].strip()
                ops.append({"op": "set", "path": ["pages", {"id": targets[0]["id"]}, "name"], **({"value": v} if v else {})})
            if not ops:
                return _ok("The page already has that setup; nothing changed.", {"changed": False})
            res = await _apply(s, "set_page", ops, agent_name)
            with s.lock:
                now = [p for p in s.doc["pages"] if p["id"] in {t["id"] for t in targets}]
            return _ok(f"Set up {len(now)} page{'' if len(now) == 1 else 's'}: " + "; ".join(_size_text(p["size"]) for p in now) + f"; undo step {res['tx']['id']}.",
                       {"pages": [_page_row(doc, 0, p) for p in now], "tx": res["tx"]["id"]})
        if name == "fit_page_to_drawing":
            i, page = _page(doc, args)
            box = geometry.union([geometry.object_box(doc, oid, style) for oid in page.get("order") or []
                                  if not (doc["objects"].get(oid) or {}).get("hidden")])
            if box is None:
                raise ToolError(f"Page {i + 1} has nothing to fit.")
            m = float(page.get("margins", 36))
            dx, dy = m - box[0], m - box[1]
            ops = _shift_ops(doc, page, dx, dy)
            size = {"w": round(box[2] - box[0] + 2 * m, 2), "h": round(box[3] - box[1] + 2 * m, 2)}
            ops.append({"op": "set", "path": ["pages", {"id": page["id"]}, "size"], "value": size})
            res = await _apply(s, "fit_page_to_drawing", ops, agent_name)
            return _ok(f"Page {i + 1} is now {_size_text(size)}, the drawing plus {m:g} pt (bounds by geometry.object_box); undo step {res['tx']['id']}.",
                       {"size": size, "moved": [round(dx, 2), round(dy, 2)], "tx": res["tx"]["id"], "method": "geometry.object_box"})
        if name == "undo_agent_changes":
            from app.services.store import STORE, StoreError
            step = args.get("step")
            if not step:
                steps = STORE.agent_steps(s.id)
                if not steps:
                    return _ok("No agent change is left in the undo history of this drawing.", {"agent_steps": []})
                lines = [f"{a['step']} {a['at']} {a['label']}" + (f" by {a['agent']}" if a.get("agent") else "") + f": going back costs {a['steps']} step{'' if a['steps'] == 1 else 's'}"
                         + (f" ({a['user_steps']} by the person)" if a["user_steps"] else "") for a in steps[:40]]
                return _ok("Agent steps, newest first:\n" + "\n".join(lines), {"agent_steps": steps})
            try:
                res = await STORE.undo_agent_since(s.id, str(step))
            except StoreError as exc:
                raise ToolError(str(exc)) from None
            return _ok(f"Undid {res['undone']} steps ({res['agent_steps']} by agents, {res['user_steps']} by the person); Redo brings them back.", res)
    except ToolError as exc:
        return _fail(str(exc))
    return _fail(f"Unknown tool {name}.")


def _shift_ops(doc: dict, page: dict, dx: float, dy: float) -> list[dict]:
    if abs(dx) < 1e-3 and abs(dy) < 1e-3:
        return []
    found: list = []
    _walk(doc, page.get("order") or [], None, found)
    ops = []
    for oid, _ in found:
        o = doc["objects"][oid]
        kind = o.get("kind")
        if kind == "fragment":
            for aid, a in (o.get("atoms") or {}).items():
                ops.append({"op": "set", "path": ["objects", oid, "atoms", aid, "x"], "value": round(a["x"] + dx, 3)})
                ops.append({"op": "set", "path": ["objects", oid, "atoms", aid, "y"], "value": round(a["y"] + dy, 3)})
        elif kind == "line":
            ops.append({"op": "set", "path": ["objects", oid, "points"], "value": [[round(p[0] + dx, 3), round(p[1] + dy, 3)] for p in o.get("points") or []]})
        elif kind == "arrow":
            for key, d in (("x1", dx), ("y1", dy), ("x2", dx), ("y2", dy)):
                if isinstance(o.get(key), (int, float)):
                    ops.append({"op": "set", "path": ["objects", oid, key], "value": round(o[key] + d, 3)})
        elif kind != "group":
            for key, d in (("x", dx), ("y", dy)):
                if isinstance(o.get(key), (int, float)):
                    ops.append({"op": "set", "path": ["objects", oid, key], "value": round(o[key] + d, 3)})
    return ops

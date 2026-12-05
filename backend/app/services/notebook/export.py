import base64
import html
import re
import time
from datetime import datetime, timezone
from pathlib import Path

from app import __version__
from app.core import files
from app.services.database import store
from app.services.database.store import Database, DatabaseError
from app.services.notebook import attachments, content, entries, markup, scheme

FORMATS = {"html": (".html", "text/html"), "json": (".json", "application/json")}
FORMAT_NAME = "formchem-entry"
FORMAT_VERSION = 1
INLINE_IMAGES = {"image/png", "image/jpeg", "image/gif", "image/webp", "image/svg+xml"}
INLINE_LIMIT = 4 * 1024 * 1024
PICTURE_LIMIT = 8 * 1024 * 1024
STATUS_TEXT = {"open": "Open", "signed": "Signed", "modified": "Modified after signing"}

STYLE = """
:root{color-scheme:light}
body{margin:0;background:#fff;color:#1b1b1f;font:14px/1.5 -apple-system,"Segoe UI",Arimo,Arial,sans-serif}
main{max-width:860px;margin:0 auto;padding:32px 28px 48px}
h1{margin:0 0 4px;font-size:24px;line-height:1.25}
h2{margin:28px 0 8px;padding-bottom:4px;border-bottom:1px solid #d6d6dc;font-size:15px;letter-spacing:.3px;text-transform:uppercase;color:#45454d}
.kicker{margin:0;color:#6b6b74;font-size:12px;letter-spacing:.4px;text-transform:uppercase}
.meta{display:grid;grid-template-columns:max-content 1fr;gap:2px 16px;margin:16px 0 0;font-size:13px}
.meta dt{color:#6b6b74}
.meta dd{margin:0}
.badge{display:inline-block;padding:1px 8px;border:1px solid currentColor;border-radius:10px;font-size:12px;font-weight:600}
.badge.signed{color:#1d7a3e}.badge.modified{color:#a4500b}.badge.open{color:#45454d}
.banner{margin:16px 0 0;padding:8px 12px;border-left:3px solid #a4500b;background:#fdf3ea;color:#6a3205}
.sig{margin:16px 0 0;padding:8px 12px;border:1px solid #d6d6dc;border-radius:6px;font-size:13px}
.hash{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;word-break:break-all}
.scheme{display:flex;flex-wrap:wrap;gap:16px;align-items:center;margin:8px 0}
.scheme svg{max-width:100%;height:auto}
table{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}
th,td{padding:4px 8px;border-bottom:1px solid #e4e4e8;text-align:left;vertical-align:top}
th{color:#45454d;font-weight:600;border-bottom-color:#c9c9cf}
td.num,th.num{text-align:right}
.method{margin:6px 0 0;color:#6b6b74;font-size:12px}
.att img{display:block;max-width:100%;max-height:420px;margin:6px 0 12px}
.empty{color:#6b6b74;font-style:italic}
footer{margin-top:36px;padding-top:8px;border-top:1px solid #d6d6dc;color:#6b6b74;font-size:12px}
@media print{main{max-width:none;padding:0}h2{break-after:avoid}table,tr,.scheme,.sig,.att img{break-inside:avoid}a{color:inherit}}
"""


def _when(t: float | None, with_time: bool = True) -> str:
    if t is None:
        return ""
    d = datetime.fromtimestamp(t, timezone.utc)
    return d.strftime("%Y-%m-%d %H:%M UTC") if with_time else d.strftime("%Y-%m-%d")


def _num(v: float | None, places: int = 3) -> str:
    if v is None:
        return ""
    return f"{v:.{places}g}" if abs(v) < 1e5 else f"{v:,.0f}"


def _size(n: int | None) -> str:
    if n is None:
        return ""
    for unit, k in (("MB", 1024 * 1024), ("KB", 1024)):
        if n >= k:
            return f"{n / k:.1f} {unit}"
    return f"{n} bytes"


def _clean_svg(svg: str) -> str:
    svg = re.sub(r"<\?xml[^>]*\?>", "", svg)
    svg = re.sub(r"<!DOCTYPE[^>]*>", "", svg, flags=re.I)
    svg = re.sub(r"<script\b.*?</script\s*>", "", svg, flags=re.I | re.S)
    svg = re.sub(r"<foreignObject\b.*?</foreignObject\s*>", "", svg, flags=re.I | re.S)
    svg = re.sub(r"\son[a-z]+\s*=\s*(\"[^\"]*\"|'[^']*')", "", svg, flags=re.I)
    return re.sub(r"(href\s*=\s*[\"'])\s*javascript:[^\"']*", r"\1#", svg, flags=re.I).strip()


def _scheme_html(doc: dict | None, picture: str | None) -> str:
    if picture:
        return f'<div class="scheme">{_clean_svg(picture)}</div>'
    pics = scheme.pictures(doc)
    if not pics:
        return '<p class="empty">No scheme.</p>'
    return '<div class="scheme">' + "".join(_clean_svg(p) for p in pics) + "</div>"


def _stoich_html(st: dict | None) -> str:
    if not st or not st.get("steps"):
        return ""
    e = html.escape
    parts = ["<h2>Stoichiometry</h2>"]
    head = "<tr><th>Compound</th><th>Formula</th><th>Role</th><th class=num>MW (g/mol)</th><th class=num>Equiv</th><th class=num>Amount (mmol)</th><th class=num>Mass (mg)</th><th class=num>Volume (mL)</th><th class=num>Yield (%)</th></tr>"
    for n, step in enumerate(st["steps"], 1):
        if len(st["steps"]) > 1:
            parts.append(f"<p><strong>Step {n}</strong></p>")
        rows = []
        for r in step.get("rows") or []:
            role = {"agent": "reagent"}.get(r.get("role"), r.get("role") or "")
            if r.get("limiting"):
                role += " (limiting)"
            rows.append(f"<tr><td>{e(str(r.get('label') or ''))}</td><td>{e(str(r.get('formula') or ''))}</td><td>{e(role)}</td>"
                        f"<td class=num>{_num(r.get('mw'), 6)}</td><td class=num>{_num(r.get('equiv'))}</td><td class=num>{_num(r.get('mmol'))}</td>"
                        f"<td class=num>{_num(r.get('mass_mg'))}</td><td class=num>{_num(r.get('volume_ml'))}</td><td class=num>{_num(r.get('yield_pct'))}</td></tr>")
        parts.append(f"<table>{head}{''.join(rows)}</table>")
        for w in step.get("warnings") or []:
            parts.append(f'<p class="method">{e(str(w.get("text") or ""))}</p>')
    parts.append(f'<p class="method">Computed by {e(st.get("method") or "")}.</p>')
    return "".join(parts)


def _products_html(items: list[dict]) -> str:
    e = html.escape
    if not items:
        return '<p class="empty">No products recorded.</p>'
    rows = "".join(
        f"<tr><td>{e(p.get('name') or '')}</td><td>{e(p.get('compound') or '')}</td><td>{e(p.get('sample') or '')}</td>"
        f"<td class=num>{_num(p.get('mass_g'), 4)}</td><td class=num>{_num(p.get('yield_pct'))}</td><td class=num>{_num(p.get('purity_pct'))}</td><td>{e(p.get('notes') or '')}</td></tr>"
        for p in items)
    return f"<table><tr><th>Product</th><th>Record</th><th>Sample</th><th class=num>Mass (g)</th><th class=num>Yield (%)</th><th class=num>Purity (%)</th><th>Notes</th></tr>{rows}</table>"


def _attachments_html(db: Database, items: list[dict]) -> str:
    e = html.escape
    if not items:
        return '<p class="empty">No attachments.</p>'
    rows, shown = [], []
    for a in items:
        where = "linked" if a["linked"] else "stored"
        rows.append(f"<tr><td>{e(a['name'])}</td><td>{e(a.get('mime') or '')}</td><td class=num>{_size(a.get('size'))}</td><td>{where}</td><td class=hash>{e(a.get('sha256') or '')}</td></tr>")
        if a.get("mime") in INLINE_IMAGES and (a.get("size") or 0) <= INLINE_LIMIT:
            try:
                _, mime, data = attachments.read(db, a["id"])
            except DatabaseError:
                continue
            shown.append(f'<figure class="att"><img alt="{e(a["name"])}" src="data:{mime};base64,{base64.b64encode(data).decode("ascii")}"><figcaption>{e(a["name"])}</figcaption></figure>')
    table = f"<table><tr><th>File</th><th>Type</th><th class=num>Size</th><th>Kept</th><th>SHA-256</th></tr>{''.join(rows)}</table>"
    return table + "".join(shown)


def _versions_html(items: list[dict]) -> str:
    if not items:
        return ""
    reasons = {"signed": "Signed", "edited-after-signing": "Signed content kept when the entry was changed"}
    rows = "".join(f"<tr><td>{v['id']}</td><td>{_when(v['at'])}</td><td>{html.escape(reasons.get(v['reason'], v['reason']))}</td><td class=hash>{html.escape(v.get('hash') or '')}</td></tr>" for v in items)
    return f"<h2>Versions</h2><table><tr><th>Version</th><th>At</th><th>Reason</th><th>Hash</th></tr>{rows}</table>"


def _versions_full(db: Database, entry: dict) -> list[dict]:
    out = []
    for v in entry["versions"]:
        found = entries.version(db, entry["uid"], v["id"])
        out.append({"id": v["id"], "at": v["at"], "reason": v["reason"], "hash": found["hash"], "content": found["content"]})
    return out


def to_html(db: Database, entry: dict, picture: str | None = None) -> str:
    e = html.escape
    status = entry["status"]
    meta = [("Entry", str(entry["number"])), ("Date", _when(entry["date"], False)), ("Author", entry.get("author") or ""),
            ("Template", entry.get("template") or ""), ("Tags", ", ".join(entry["tags"])), ("Created", _when(entry["created"])),
            ("Modified", _when(entry["modified"])), ("Identifier", entry["uid"])]
    meta_html = "".join(f"<dt>{e(k)}</dt><dd>{e(v)}</dd>" for k, v in meta if v)
    banner = ""
    if status == "modified":
        banner = '<p class="banner"><strong>Modified after signing.</strong> The signed content is kept in the versions below; the hash of the entry as it is now differs from the signed hash.</p>'
    sig = ""
    if entry.get("signed_hash"):
        sig = (f'<div class="sig">Signed by <strong>{e(entry.get("signed_by") or "")}</strong> on {_when(entry.get("signed_at"))}<br>'
               f'Signed hash <span class="hash">{e(entry["signed_hash"])}</span></div>')
    versions = _versions_full(db, entry)
    body = (
        f'<p class="kicker">FormChem notebook entry {entry["number"]} <span class="badge {e(status)}">{e(STATUS_TEXT.get(status, status))}</span></p>'
        f"<h1>{e(entry['title'])}</h1><dl class=meta>{meta_html}</dl>{banner}{sig}"
        f"<h2>Scheme</h2>{_scheme_html(entry.get('scheme'), picture)}"
        f"{_stoich_html(entry.get('stoichiometry'))}"
        f"<h2>Procedure</h2>{markup.to_html(entry['procedure']) or '<p class=empty>No procedure.</p>'}"
        f"<h2>Observations</h2>{markup.to_html(entry['observations']) or '<p class=empty>No observations.</p>'}"
        f"<h2>Products</h2>{_products_html(entry['products'])}"
        f"<h2>Attachments</h2>{_attachments_html(db, entry['attachments'])}"
        f"{_versions_html(versions)}"
        f'<footer>Content hash <span class="hash">{e(entry["hash"])}</span><br>{e(content.HASH_METHOD)}.<br>'
        f"Exported by FormChem {e(__version__)} on {_when(time.time())}.</footer>"
    )
    title = f"Entry {entry['number']}: {entry['title']}"
    return f'<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{e(title)}</title><style>{STYLE}</style></head><body><main>{body}</main></body></html>\n'


def to_json(db: Database, entry: dict) -> str:
    with db.lock:
        r = entries._row(db.conn, entry["uid"])
        now = content.of_row(db.conn, r)
    out = {"format": FORMAT_NAME, "format_version": FORMAT_VERSION, **now, "hash": content.digest(now), "hash_method": content.HASH_METHOD,
           "status": entry["status"], "template": entry.get("template"), "created": entry["created"], "modified": entry["modified"],
           "signed_at": entry.get("signed_at"), "signed_by": entry.get("signed_by"), "signed_hash": entry.get("signed_hash"),
           "attachment_files": [{k: a[k] for k in ("name", "mime", "size", "sha256", "linked", "created")} for a in entry["attachments"]],
           "stoichiometry": entry.get("stoichiometry"), "versions": _versions_full(db, entry),
           "exported": time.time(), "app": f"formchem {__version__}"}
    return content.dumps(out) + "\n"


def render(db: Database, uid: str, fmt: str, picture: str | None = None) -> tuple[str, str, bytes]:
    if fmt not in FORMATS:
        raise DatabaseError("Export an entry as html or json.", 400)
    if picture is not None and (not isinstance(picture, str) or len(picture) > PICTURE_LIMIT or "<svg" not in picture[:4096]):
        raise DatabaseError("The scheme picture must be an SVG document.", 400)
    entry = entries.get(db, uid)
    text = to_html(db, entry, picture) if fmt == "html" else to_json(db, entry)
    suffix, mime = FORMATS[fmt]
    name = files.safe_name(f"Entry {entry['number']} {entry['title']}", "Entry") + suffix
    return name, mime, text.encode("utf-8")


def export(db: Database, uid: str, fmt: str, path: str | None = None, picture: str | None = None, actor: str = "person") -> dict:
    name, _, data = render(db, uid, fmt, picture)
    if path:
        target = files.with_suffix(Path(path), FORMATS[fmt][0])
        if not target.is_absolute():
            raise DatabaseError("Give the absolute path to write the entry to.", 400)
    else:
        folder = store.databases_dir() / ".exports"
        folder.mkdir(parents=True, exist_ok=True)
        target = files.free_name(folder, name)
    try:
        files.write_atomic(target, data)
    except OSError as exc:
        raise DatabaseError(f"Could not write {target.name}: {exc.strerror or exc}.", 400)
    if not db.readonly:
        with db.lock:
            store.audit(db, actor, "entry.export", uid, {"format": fmt, "path": str(target)})
    return {"path": str(target)}

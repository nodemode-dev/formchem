import html
import re

_BOLD = re.compile(r"\*\*(?=\S)(.+?)(?<=\S)\*\*")
_ITALIC = re.compile(r"(?<!\*)\*(?=[^\s*])(.+?)(?<=[^\s*])\*(?!\*)")


def inline(text: str) -> str:
    out = html.escape(text, quote=False)
    out = _BOLD.sub(r"<strong>\1</strong>", out)
    return _ITALIC.sub(r"<em>\1</em>", out)


def blocks(text: str) -> list[tuple[str, list[str]]]:
    out: list[tuple[str, list[str]]] = []
    for para in re.split(r"\n\s*\n", (text or "").replace("\r\n", "\n").strip()):
        lines = [ln.rstrip() for ln in para.split("\n") if ln.strip()]
        if not lines:
            continue
        run: list[str] = []
        kind = None
        for ln in lines:
            this = "list" if ln.lstrip().startswith("- ") else "p"
            if kind is not None and this != kind:
                out.append((kind, run))
                run = []
            kind = this
            run.append(ln.lstrip()[2:] if this == "list" else ln.strip())
        if run:
            out.append((kind or "p", run))
    return out


def to_html(text: str) -> str:
    parts = []
    for kind, lines in blocks(text):
        if kind == "list":
            parts.append("<ul>" + "".join(f"<li>{inline(ln)}</li>" for ln in lines) + "</ul>")
        else:
            parts.append("<p>" + "<br>".join(inline(ln) for ln in lines) + "</p>")
    return "\n".join(parts)

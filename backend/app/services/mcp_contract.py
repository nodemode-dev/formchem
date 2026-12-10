import os
import re

HINTS = ("readOnlyHint", "destructiveHint", "idempotentHint", "openWorldHint")
PATHLIKE = frozenset({"path", "paths", "file", "files", "folder", "dir", "directory", "out", "output", "dest", "target", "input_dir", "output_dir"})
_JSON_TYPES = {"string": str, "integer": int, "number": (int, float), "boolean": bool, "array": list, "object": dict, "null": type(None)}
SECRET_WORDS = frozenset({"token", "secret", "password", "passwd", "credential", "credentials", "auth", "bearer", "cookie", "apikey"})
SECRET_PAIRS = frozenset({"api", "access", "secret", "private", "signing"})
PATH_WORDS = frozenset({"path", "paths", "file", "files", "filename", "folder", "dir", "directory", "out", "output", "dest", "target", "src", "save"})


def words_of(name: object) -> list[str]:
    return [w.lower() for w in re.findall(r"[A-Z]+(?![a-z])|[A-Z]?[a-z]+|\d+", re.sub(r"[_\-]", " ", str(name)))]


def secret_name(name: object) -> bool:
    words = words_of(name)
    return any(w in SECRET_WORDS for w in words) or any(a in SECRET_PAIRS and b == "key" for a, b in zip(words, words[1:]))


def path_keys(value: object, at: str = "") -> list[str]:
    found: list[str] = []
    if isinstance(value, dict):
        for k, v in value.items():
            where = f"{at}.{k}" if at else str(k)
            if str(k).lower() in PATHLIKE or any(w in PATH_WORDS for w in words_of(k)):
                found.append(where)
            found.extend(path_keys(v, where))
    elif isinstance(value, list):
        for i, v in enumerate(value):
            found.extend(path_keys(v, f"{at}[{i}]"))
    elif isinstance(value, str) and (os.path.isabs(value.strip()) or value.strip().startswith("~")) and "\n" not in value:
        found.append(at or "value")
    return found


def tool(name: str, title: str, description: str, props: dict, required: list[str] | None = None, *,
         readOnlyHint: bool, destructiveHint: bool, idempotentHint: bool, openWorldHint: bool) -> dict:
    hints = {"readOnlyHint": readOnlyHint, "destructiveHint": destructiveHint, "idempotentHint": idempotentHint, "openWorldHint": openWorldHint}
    bad = [k for k, v in hints.items() if not isinstance(v, bool)]
    if bad:
        raise TypeError(f"tool {name}: {', '.join(bad)} must be true or false")
    if readOnlyHint and destructiveHint:
        raise ValueError(f"tool {name} cannot be both read-only and destructive")
    if not isinstance(title, str) or not title.strip() or title == name:
        raise ValueError(f"tool {name} needs a human title")
    unknown = sorted(set(required or []) - set(props))
    if unknown:
        raise ValueError(f"tool {name} requires arguments it does not list: {', '.join(unknown)}")
    return {"name": name, "title": title, "description": description,
            "inputSchema": {"type": "object", "properties": props, "required": list(required or []), "additionalProperties": False},
            "annotations": {"title": title, **hints}}


def described(name: str, description: str, props: dict, required: list[str] | None = None, *, title: str,
              readOnlyHint: bool, destructiveHint: bool, idempotentHint: bool, openWorldHint: bool) -> dict:
    return tool(name, title, description, props, required, readOnlyHint=readOnlyHint, destructiveHint=destructiveHint,
                idempotentHint=idempotentHint, openWorldHint=openWorldHint)


def checked(spec: dict) -> dict:
    schema = spec.get("inputSchema") or {}
    hints = {k: v for k, v in (spec.get("annotations") or {}).items() if k != "title"}
    if set(hints) != set(HINTS):
        raise ValueError(f"tool {spec.get('name')} must declare exactly {', '.join(HINTS)}")
    return tool(spec["name"], spec.get("title"), spec["description"], schema.get("properties") or {}, schema.get("required"), **hints)


def _type_ok(value, spec: dict) -> bool:
    if "anyOf" in spec:
        return any(_type_ok(value, branch) for branch in spec["anyOf"] if isinstance(branch, dict))
    wanted = spec.get("type")
    if wanted is None:
        return True
    for t in wanted if isinstance(wanted, list) else [wanted]:
        if t in ("integer", "number") and isinstance(value, bool):
            continue
        if t == "integer" and isinstance(value, float) and value.is_integer():
            return True
        if isinstance(value, _JSON_TYPES.get(t, object)):
            return True
    return False


def _wanted(spec: dict) -> str:
    if "anyOf" in spec:
        return " or ".join(_wanted(b) for b in spec["anyOf"] if isinstance(b, dict))
    wanted = spec.get("type", "any value")
    return " or ".join(wanted) if isinstance(wanted, list) else str(wanted)


def bad_args(schema_tool: dict, args: dict) -> str | None:
    name = schema_tool["name"]
    schema = schema_tool["inputSchema"]
    props, required = schema.get("properties") or {}, schema.get("required") or []
    takes = ", ".join(props) or "no arguments"
    unknown = sorted(str(k) for k in args if k not in props)
    if unknown:
        return f"{name} does not take {', '.join(unknown)}. It takes: {takes}."
    missing = [k for k in required if args.get(k) is None]
    if missing:
        return f"{name} needs {', '.join(missing)}. It takes: {takes}."
    for key, value in args.items():
        spec = props[key]
        if value is None or not isinstance(spec, dict):
            continue
        if not _type_ok(value, spec):
            return f"{name}: {key} must be {_wanted(spec)}. It takes: {takes}."
        if "enum" in spec and value not in spec["enum"]:
            return f"{name}: {key} is one of {', '.join(str(x) for x in spec['enum'])}."
    return None

import math
import re
from datetime import datetime, timezone

from app.services.database.store import DatabaseError

GROUP_OPS = ("and", "or", "not")
KINDS = ("exact", "substructure", "similarity", "formula", "mass", "text", "number", "date", "choice", "empty", "hitlist")
STRUCTURE_KINDS = frozenset({"exact", "substructure", "similarity"})
TEXT_MATCHES = ("contains", "starts", "word", "equals", "regex")
COMPARISONS = ("<", "<=", "=", ">=", ">", "between")
MASS_FIELDS = ("mw", "exact_mass")
TEXT_BUILTINS = frozenset({"smiles", "uid", "formula", "inchikey"})
NUMBER_BUILTINS = frozenset({"number", "batch", "mw", "exact_mass", "heavy_atoms"})
DATE_BUILTINS = frozenset({"created", "modified"})
EMPTY_BUILTINS = frozenset({"smiles", "formula", "inchikey", "mw", "exact_mass"})
TEXT_TYPES = frozenset({"text", "richtext", "choice", "multichoice", "link", "structure", "reaction", "computed"})
NUMBER_TYPES = frozenset({"integer", "real", "datetime", "boolean", "computed"})
DATE_TYPES = frozenset({"datetime"})
CHOICE_TYPES = frozenset({"choice", "multichoice"})
MAX_DEPTH = 16
MAX_TERMS = 200
MAX_TEXT = 2000
MAX_STRUCTURE = 2_000_000
DEFAULT_THRESHOLD = 0.7


class QueryError(DatabaseError):
    def __init__(self, message: str):
        super().__init__(message, 422)


def _num(v, what: str, required: bool = True) -> float | None:
    if v is None or v == "":
        if required:
            raise QueryError(f"{what} needs a number.")
        return None
    if isinstance(v, bool) or not isinstance(v, (int, float, str)):
        raise QueryError(f"{what} must be a number.")
    try:
        out = float(v)
    except ValueError:
        raise QueryError(f"{what} must be a number, not {str(v)[:40]!r}.")
    if not math.isfinite(out):
        raise QueryError(f"{what} must be a finite number.")
    return out


def _time(v, what: str) -> float | None:
    if v is None or v == "":
        return None
    if isinstance(v, str) and not re.fullmatch(r"\s*-?\d+(\.\d+)?\s*", v):
        try:
            when = datetime.fromisoformat(v.strip().replace("Z", "+00:00"))
        except ValueError:
            raise QueryError(f"{what} must be seconds since 1970 or a date like 2026-01-31.")
        if when.tzinfo is None:
            when = when.replace(tzinfo=timezone.utc)
        return when.timestamp()
    return _num(v, what)


def _field(term: dict, fields: dict[str, str], builtins: frozenset, types: frozenset, kind: str) -> str:
    name = term.get("field")
    if not isinstance(name, str) or not name.strip():
        raise QueryError(f"A {kind} term needs field.")
    name = name.strip()
    if name in builtins:
        return name
    if name not in fields:
        lowered = {k.lower(): k for k in fields}
        name = lowered.get(name.lower(), name)
    ftype = fields.get(name)
    if ftype is None:
        known = sorted(builtins) + sorted(k for k, t in fields.items() if t in types)
        raise QueryError(f"There is no field {name!r} for a {kind} term. Fields that fit: {', '.join(known) or 'none'}.")
    if ftype not in types:
        raise QueryError(f"Field {name!r} holds {ftype}, which a {kind} term cannot search.")
    return name


def _structure(term: dict, kind: str) -> dict:
    s = term.get("structure")
    if isinstance(s, str):
        s = {"molfile": s} if "\n" in s else {"smiles": s}
    if not isinstance(s, dict):
        raise QueryError(f"A {kind} term needs structure: {{smiles}}, {{molfile}} or, for substructure, {{smarts}}.")
    for key in ("smarts", "molfile", "smiles"):
        v = s.get(key)
        if isinstance(v, str) and v.strip():
            if key == "smarts" and kind != "substructure":
                raise QueryError(f"SMARTS works only in a substructure term, not {kind}.")
            if len(v) > MAX_STRUCTURE:
                raise QueryError("The query structure is too large.")
            return {key: v if key == "molfile" else v.strip()}
    raise QueryError(f"A {kind} term needs structure: {{smiles}}, {{molfile}} or, for substructure, {{smarts}}.")


def _choice(v, allowed: tuple, what: str, default):
    if v is None:
        return default
    if v not in allowed:
        raise QueryError(f"{what} is one of {', '.join(map(str, allowed))}.")
    return v


def _term(term: dict, fields: dict[str, str]) -> dict:
    kind = term.get("kind")
    if kind not in KINDS:
        raise QueryError(f"Unknown term kind {str(kind)[:40]!r}. Kinds: {', '.join(KINDS)}.")
    if kind == "exact":
        return {"kind": kind, "structure": _structure(term, kind),
                "stereo": _choice(term.get("stereo"), ("match", "ignore"), "stereo", None),
                "salts": _choice(term.get("salts"), ("strip", "keep"), "salts", None),
                "charges": _choice(term.get("charges"), ("match", "ignore"), "charges", "match"),
                "tautomers": _choice(term.get("tautomers"), ("match", "ignore"), "tautomers", "ignore")}
    if kind == "substructure":
        return {"kind": kind, "structure": _structure(term, kind), "chirality": term.get("chirality") is True}
    if kind == "similarity":
        t = _num(term.get("threshold"), "threshold", required=False)
        t = DEFAULT_THRESHOLD if t is None else t
        if t > 1 and t <= 100:
            t = t / 100.0
        if not 0 <= t <= 1:
            raise QueryError("threshold is between 0 and 1.")
        return {"kind": kind, "structure": _structure(term, kind), "threshold": round(t, 4)}
    if kind == "formula":
        text = term.get("formula")
        if not isinstance(text, str) or not text.strip():
            raise QueryError("A formula term needs formula, for example C6-8H*N1O0-2.")
        parse_formula(text)
        return {"kind": kind, "formula": "".join(text.split()), "mode": _choice(term.get("mode"), ("contains", "exact"), "mode", "contains")}
    if kind == "mass":
        lo, hi = _num(term.get("min"), "min", False), _num(term.get("max"), "max", False)
        if lo is None and hi is None:
            raise QueryError("A mass term needs min, max or both.")
        if lo is not None and hi is not None and lo > hi:
            lo, hi = hi, lo
        return {"kind": kind, "field": _choice(term.get("field"), MASS_FIELDS, "field", "mw"), "min": lo, "max": hi}
    if kind == "text":
        value = term.get("value")
        if not isinstance(value, str) or value == "":
            raise QueryError("A text term needs value.")
        if len(value) > MAX_TEXT:
            raise QueryError(f"value is longer than {MAX_TEXT} characters.")
        match = _choice(term.get("match"), TEXT_MATCHES, "match", "contains")
        if match == "regex":
            try:
                re.compile(value)
            except re.error as exc:
                raise QueryError(f"The regular expression does not read: {exc}.")
        return {"kind": kind, "field": _field(term, fields, TEXT_BUILTINS, TEXT_TYPES, kind), "match": match, "value": value, "case": term.get("case") is True}
    if kind == "number":
        cmp = _choice(term.get("cmp"), COMPARISONS, "cmp", "=")
        value = _num(term.get("value"), "value")
        value2 = _num(term.get("value2"), "value2", required=cmp == "between")
        if cmp == "between" and value > value2:
            value, value2 = value2, value
        return {"kind": kind, "field": _field(term, fields, NUMBER_BUILTINS, NUMBER_TYPES, kind), "cmp": cmp, "value": value, "value2": value2 if cmp == "between" else None}
    if kind == "date":
        lo, hi = _time(term.get("from"), "from"), _time(term.get("to"), "to")
        if lo is None and hi is None:
            raise QueryError("A date term needs from, to or both.")
        if lo is not None and hi is not None and lo > hi:
            lo, hi = hi, lo
        return {"kind": kind, "field": _field(term, fields, DATE_BUILTINS, DATE_TYPES, kind), "from": lo, "to": hi}
    if kind == "choice":
        wanted = term.get("any")
        if isinstance(wanted, str):
            wanted = [wanted]
        if not isinstance(wanted, list) or not wanted or not all(isinstance(w, str) for w in wanted):
            raise QueryError("A choice term needs any, a list of choices.")
        return {"kind": kind, "field": _field(term, fields, frozenset(), CHOICE_TYPES, kind), "any": list(dict.fromkeys(wanted))}
    if kind == "empty":
        return {"kind": kind, "field": _field(term, fields, EMPTY_BUILTINS, frozenset(fields.values()), kind), "empty": term.get("empty") is not False}
    hid = term.get("id")
    if isinstance(hid, bool) or not isinstance(hid, (int, float, str)) or not str(hid).strip().isdigit():
        raise QueryError("A hitlist term needs id, a hit list id.")
    return {"kind": kind, "id": int(hid)}


_FORMULA_PART = re.compile(r"([A-Z][a-z]?)(\*|\d+-\d*|\d+)?")


def _elements() -> frozenset:
    global _ELEMENTS
    if _ELEMENTS is None:
        from rdkit import Chem
        table = Chem.GetPeriodicTable()
        _ELEMENTS = frozenset(table.GetElementSymbol(z) for z in range(1, 119))
    return _ELEMENTS


_ELEMENTS: frozenset | None = None


def parse_formula(text: str) -> list[tuple[str, int, int | None]]:
    elements = _elements()
    flat = "".join(str(text).split())
    if not flat:
        raise QueryError("The formula is empty.")
    out: list[tuple[str, int, int | None]] = []
    seen: set[str] = set()
    pos = 0
    while pos < len(flat):
        m = _FORMULA_PART.match(flat, pos)
        if not m:
            raise QueryError(f"The formula does not read at character {pos + 1} ({flat[pos:pos + 8]!r}). Write element symbols each with a count or range, like C6-8H*N1O0-2.")
        sym, count = m.group(1), m.group(2)
        if sym not in elements:
            raise QueryError(f"{sym} at character {pos + 1} is not an element symbol.")
        if sym in seen:
            raise QueryError(f"{sym} appears twice in the formula.")
        seen.add(sym)
        if count is None:
            lo, hi = 1, 1
        elif count == "*":
            lo, hi = 0, None
        elif "-" in count:
            a, b = count.split("-", 1)
            lo, hi = int(a), (int(b) if b else None)
            if hi is not None and hi < lo:
                raise QueryError(f"The range {count} for {sym} runs backwards.")
        else:
            lo = hi = int(count)
        out.append((sym, lo, hi))
        pos = m.end()
    return out


def formula_matches(spec: list[tuple[str, int, int | None]], counts: dict[str, int], exact: bool) -> bool:
    for sym, lo, hi in spec:
        n = counts.get(sym, 0)
        if n < lo or (hi is not None and n > hi):
            return False
    if exact:
        named = {s for s, _, _ in spec}
        return all(n == 0 or sym in named for sym, n in counts.items())
    return True


def normalise(node, fields: dict[str, str] | None = None) -> dict:
    count = [0]

    def walk(n, depth: int) -> dict:
        if not isinstance(n, dict):
            raise QueryError("A query is a JSON object: a group {op, terms} or a term {kind, ...}.")
        count[0] += 1
        if count[0] > MAX_TERMS:
            raise QueryError(f"A query has at most {MAX_TERMS} terms and groups.")
        if depth > MAX_DEPTH:
            raise QueryError(f"Groups nest at most {MAX_DEPTH} deep.")
        if "op" in n:
            op = n.get("op")
            if op not in GROUP_OPS:
                raise QueryError("op is and, or or not.")
            terms = n.get("terms")
            if not isinstance(terms, list) or not terms:
                raise QueryError(f"An {op} group needs terms, a non-empty list.")
            if op == "not" and len(terms) != 1:
                raise QueryError("A not group takes exactly one term.")
            inner = [walk(t, depth + 1) for t in terms]
            if op != "not" and len(inner) == 1:
                return inner[0]
            return {"op": op, "terms": inner}
        return _term(n, fields or {})

    return walk(node, 0)


NAME_LIMIT = 80
_CMP_WORDS = {"<": "<", "<=": "<=", "=": "=", ">=": ">=", ">": ">"}


def _short(text: str, n: int) -> str:
    text = " ".join(str(text).split())
    return text if len(text) <= n else text[: n - 3] + "..."


def structure_text(structure: dict) -> str:
    if structure.get("smarts"):
        return structure["smarts"]
    if structure.get("smiles"):
        return structure["smiles"]
    try:
        from rdkit import Chem
        from app.services.database import chem
        return Chem.MolToSmiles(Chem.RemoveHs(chem.mol_from(structure)))
    except Exception:
        return "drawn structure"


def _figure(v: float | None) -> str:
    if v is None:
        return ""
    return str(int(v)) if float(v).is_integer() else f"{v:g}"


def _day(v: float | None) -> str:
    return datetime.fromtimestamp(v, tz=timezone.utc).strftime("%Y-%m-%d") if v is not None else ""


def _term_name(t: dict) -> str:
    kind = t["kind"]
    if kind == "exact":
        return f"Exact {_short(structure_text(t['structure']), 48)}"
    if kind == "substructure":
        return f"Substructure {_short(structure_text(t['structure']), 48)}"
    if kind == "similarity":
        return f"Similarity {t['threshold']:.2f} to {_short(structure_text(t['structure']), 40)}"
    if kind == "formula":
        return f"Formula {t['formula']}" + (" exactly" if t["mode"] == "exact" else "")
    if kind == "mass":
        lo, hi = _figure(t["min"]), _figure(t["max"])
        if lo and hi:
            return f"{t['field']} {lo} to {hi}"
        return f"{t['field']} >= {lo}" if lo else f"{t['field']} <= {hi}"
    if kind == "text":
        word = {"contains": "contains", "starts": "starts with", "word": "has the word", "equals": "is", "regex": "matches"}[t["match"]]
        return f"{t['field']} {word} {_short(t['value'], 32)}"
    if kind == "number":
        if t["cmp"] == "between":
            return f"{t['field']} {_figure(t['value'])} to {_figure(t['value2'])}"
        return f"{t['field']} {_CMP_WORDS[t['cmp']]} {_figure(t['value'])}"
    if kind == "date":
        if t["from"] is not None and t["to"] is not None:
            return f"{t['field']} {_day(t['from'])} to {_day(t['to'])}"
        return f"{t['field']} from {_day(t['from'])}" if t["from"] is not None else f"{t['field']} until {_day(t['to'])}"
    if kind == "choice":
        return f"{t['field']} any of {_short(', '.join(t['any']), 40)}"
    if kind == "empty":
        return f"{t['field']} empty" if t["empty"] else f"{t['field']} not empty"
    return f"Hit list {t['id']}"


def name_of(node: dict) -> str:
    def walk(n: dict, top: bool) -> str:
        if "op" not in n:
            return _term_name(n)
        if n["op"] == "not":
            return f"not ({walk(n['terms'][0], False)})"
        inner = f" {n['op']} ".join(walk(t, False) for t in n["terms"])
        return inner if top else f"({inner})"

    return _short(walk(node, True), NAME_LIMIT)

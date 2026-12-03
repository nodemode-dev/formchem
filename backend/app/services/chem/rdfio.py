from dataclasses import dataclass, field
from datetime import datetime, timezone

CONDITIONS_FIELD = "RXN:CONDITIONS"
NAME_FIELD = "NAME"
LINE = 80
STARTS = ("$RFMT", "$MFMT")


@dataclass
class RdRecord:
    kind: str
    block: str
    data: dict = field(default_factory=dict)
    conditions: str = ""
    registry: str = ""


def _finish(rec: RdRecord | None, lines: list[str], out: list[RdRecord]) -> None:
    if rec is None:
        return
    rec.block = "\n".join(lines).rstrip("\n") + "\n"
    for key in list(rec.data):
        if key.upper().endswith("CONDITIONS"):
            rec.conditions = str(rec.data.pop(key))
    out.append(rec)


def parse(text: str) -> list[RdRecord]:
    out: list[RdRecord] = []
    rec: RdRecord | None = None
    block: list[str] = []
    key: str | None = None
    value: list[str] = []

    def flush_datum() -> None:
        nonlocal key, value
        if rec is not None and key is not None:
            joined = ""
            for raw, line in value:
                joined += line[:-1] if line.endswith("+") and len(raw) >= LINE else line + "\n"
            rec.data[key] = joined.rstrip("\n")
        key, value = None, []

    in_data = False
    for line in text.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        head = line[:5]
        if head in STARTS or line.startswith("$RIREG") or line.startswith("$MIREG") or line.startswith("$MEREG") or line.startswith("$REREG"):
            if line.startswith(STARTS) or rec is None or in_data:
                flush_datum()
                _finish(rec, block, out)
                kind = "rxn" if line.startswith(("$RFMT", "$RIREG", "$REREG")) else "mol"
                rec, block, in_data = RdRecord(kind, ""), [], False
            parts = line.split()
            if len(parts) >= 3 and parts[1].endswith("REG"):
                rec.registry = parts[2]
            elif len(parts) >= 2 and parts[0].endswith("REG"):
                rec.registry = parts[1]
            continue
        if line.startswith("$DTYPE"):
            flush_datum()
            in_data = True
            key = line[6:].strip()
            continue
        if line.startswith("$DATUM"):
            value = [(line, line[6:].lstrip(" "))]
            continue
        if line.startswith("$RDFILE") or line.startswith("$DATM"):
            continue
        if rec is None:
            continue
        if in_data:
            if key is not None and value:
                value.append((line, line))
            continue
        block.append(line)
    flush_datum()
    _finish(rec, block, out)
    return [r for r in out if r.block.strip()]


def _datum(name: str, value: object) -> list[str]:
    lines = [f"$DTYPE {name}"]
    text = str(value)
    first = True
    for part in text.split("\n"):
        while True:
            prefix = "$DATUM " if first else ""
            room = LINE - len(prefix)
            if len(part) > room:
                lines.append(prefix + part[: room - 1] + "+")
                part = part[room - 1:]
                first = False
                continue
            lines.append(prefix + part)
            first = False
            break
    return lines


def write(records: list[dict], when: datetime | None = None) -> str:
    stamp = (when or datetime.now(timezone.utc)).strftime("%m/%d/%y %H:%M")
    lines = ["$RDFILE 1", f"$DATM    {stamp}"]
    for rec in records:
        lines.append("$RFMT" if rec.get("kind") == "rxn" else "$MFMT")
        lines.extend(str(rec.get("block") or "").rstrip("\n").split("\n"))
        if rec.get("conditions"):
            lines.extend(_datum(CONDITIONS_FIELD, rec["conditions"]))
        for key, value in (rec.get("data") or {}).items():
            lines.extend(_datum(str(key), value))
    return "\n".join(lines) + "\n"

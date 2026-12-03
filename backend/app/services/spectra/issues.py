INFO, WARN, ERROR = "info", "warn", "error"
LINES_KEPT = 8


class Issues:
    def __init__(self, block: int | None = None) -> None:
        self.block = block
        self.items: list[dict] = []
        self._by: dict[tuple[str, str], dict] = {}

    def add(self, code: str, text: str, severity: str = WARN, line: int | None = None, count: int = 1) -> None:
        key = (code, text)
        found = self._by.get(key)
        if found is None:
            found = {"code": code, "severity": severity, "count": 0, "text": text}
            if self.block is not None:
                found["block"] = self.block
            self._by[key] = found
            self.items.append(found)
        found["count"] += max(1, int(count))
        if line is not None:
            lines = found.setdefault("lines", [])
            if len(lines) < LINES_KEPT:
                lines.append(int(line))

    def info(self, code: str, text: str, line: int | None = None, count: int = 1) -> None:
        self.add(code, text, INFO, line, count)

    def warn(self, code: str, text: str, line: int | None = None, count: int = 1) -> None:
        self.add(code, text, WARN, line, count)

    def error(self, code: str, text: str, line: int | None = None, count: int = 1) -> None:
        self.add(code, text, ERROR, line, count)

    def extend(self, other: "Issues") -> None:
        for item in other.items:
            self.add(item["code"], item["text"], item["severity"], None, item["count"])
            for line in item.get("lines", []):
                lines = self._by[(item["code"], item["text"])].setdefault("lines", [])
                if len(lines) < LINES_KEPT:
                    lines.append(line)

    def worst(self) -> str | None:
        order = {ERROR: 0, WARN: 1, INFO: 2}
        found = sorted((order[i["severity"]] for i in self.items if i["severity"] in order))
        return [ERROR, WARN, INFO][found[0]] if found else None

    def as_list(self) -> list[dict]:
        order = {ERROR: 0, WARN: 1, INFO: 2}
        return sorted((dict(i) for i in self.items), key=lambda i: order.get(i["severity"], 1))

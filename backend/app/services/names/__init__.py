import threading

from app.services.names.base import HIGH, LOW, MEDIUM, NONE, SYSTEMATIC, TRIVIAL, NameEngine, NameItem, NameResult, StructureResult

_ENGINES: dict[str, NameEngine] = {}
_ORDER: list[str] = []
_LOCK = threading.Lock()


def register(engine: NameEngine, first: bool = False) -> None:
    if not isinstance(engine, NameEngine):
        raise TypeError("a name engine needs id, label, version, available, to_structure and to_name")
    with _LOCK:
        _ENGINES[engine.id] = engine
        if engine.id in _ORDER:
            _ORDER.remove(engine.id)
        _ORDER.insert(0 if first else len(_ORDER), engine.id)


def _defaults() -> None:
    if _ENGINES:
        return
    from app.services.names.offline import OfflineEngine
    register(OfflineEngine())


def engines() -> list[NameEngine]:
    _defaults()
    with _LOCK:
        return [_ENGINES[i] for i in _ORDER]


def engine(engine_id: str | None = None) -> NameEngine:
    _defaults()
    with _LOCK:
        if engine_id:
            if engine_id not in _ENGINES:
                raise KeyError(f"no name engine {engine_id}; the engines are {', '.join(_ORDER)}")
            return _ENGINES[engine_id]
        for i in _ORDER:
            if _ENGINES[i].available():
                return _ENGINES[i]
        raise KeyError("no name engine is available")


def listing() -> list[dict]:
    return [{"id": e.id, "label": e.label, "version": e.version, "available": e.available()} for e in engines()]


__all__ = ["HIGH", "LOW", "MEDIUM", "NONE", "SYSTEMATIC", "TRIVIAL", "NameEngine", "NameItem", "NameResult", "StructureResult",
           "engine", "engines", "listing", "register"]

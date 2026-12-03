import hashlib
import threading
from collections import OrderedDict
from typing import Callable

import numpy as np

from app.services.spectra import jcamp
from app.services.spectra import technique as tech
from app.services.spectra.issues import Issues

CACHE_SIZE = 12
PREDICTORS: dict[str, Callable[[dict, dict], jcamp.Spectrum]] = {}
_cache: "OrderedDict[str, jcamp.JcampFile]" = OrderedDict()
_lock = threading.Lock()


class SourceError(ValueError):
    def __init__(self, message: str, status: int = 422) -> None:
        super().__init__(message)
        self.status = status


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def parsed(data: bytes) -> jcamp.JcampFile:
    key = digest(data)
    with _lock:
        hit = _cache.get(key)
        if hit is not None:
            _cache.move_to_end(key)
            return hit
    found = jcamp.parse(data)
    with _lock:
        _cache[key] = found
        while len(_cache) > CACHE_SIZE:
            _cache.popitem(last=False)
    return found


def block_index(src: dict, count: int) -> int:
    raw = src.get("block", 0)
    if raw is None:
        raw = 0
    if isinstance(raw, bool) or not isinstance(raw, int) or not 0 <= raw < count:
        raise SourceError(f"The spectrum asks for block {raw}, but its file holds {count} {'block' if count == 1 else 'blocks'}.")
    return raw


def resolve(doc: dict, obj: dict, media: Callable[[str], bytes | None]) -> tuple[jcamp.Spectrum, jcamp.JcampFile | None]:
    src = obj.get("source")
    if not isinstance(src, dict):
        raise SourceError("The spectrum has no source.")
    if isinstance(src.get("media"), str):
        data = media(src["media"])
        if data is None:
            raise SourceError(f"The spectrum's file {src['media']} is not in the drawing.", 404)
        try:
            found = parsed(data)
        except jcamp.JcampError as exc:
            raise SourceError(str(exc)) from exc
        return found.spectra[block_index(src, len(found.spectra))], found
    predicted = src.get("predicted")
    if isinstance(predicted, dict):
        method = predicted.get("method")
        fn = PREDICTORS.get(method) if isinstance(method, str) else None
        fn = fn or PREDICTORS.get("*")
        if fn is None:
            raise SourceError(f"No predictor for {method or 'this method'} is available in this engine.", 409)
        try:
            return fn(doc, obj), None
        except SourceError:
            raise
        except Exception as exc:
            raise SourceError(f"The prediction failed: {exc}", 409) from exc
    raise SourceError("The spectrum's source is neither a file nor a prediction.")


def synthetic(technique: str, x, y, *, title: str = "Predicted spectrum", kind: str = tech.CONTINUOUS, x_unit: str | None = None,
              y_quantity: str = "intensity", nucleus: str | None = None, frequency: float | None = None,
              metadata: dict | None = None, method: str | None = None) -> jcamp.Spectrum:
    units = {"ir": "cm-1", "raman": "cm-1", "uvvis": "nm", "ms": "m/z", "nmr": "ppm"}
    meta = dict(metadata or {})
    if method:
        meta.setdefault("METHOD", method)
    s = jcamp.Spectrum(0, title, f"{technique.upper()} PREDICTED", technique, kind, np.asarray(x, dtype=float), np.asarray(y, dtype=float),
                       Issues(0), None, x_unit or units.get(technique, ""), y_quantity, "", nucleus, frequency, meta,
                       data_class="PREDICTED")
    if method:
        s.issues.info("predicted", f"Predicted by {method}.")
    return s

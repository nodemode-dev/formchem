import importlib
import sys

ANDROID_NOTE = "Not available on Android"


def said(exc: BaseException) -> str:
    text = str(exc)
    return text if text.startswith(ANDROID_NOTE) else f"{type(exc).__name__}: {text}"


def available(package: str) -> bool:
    module = sys.modules.get(package)
    if module is None:
        try:
            module = importlib.import_module(package)
        except ImportError:
            return False
    return not getattr(module, "__formchem_missing__", False)

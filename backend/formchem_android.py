import importlib.abc
import importlib.machinery
import importlib.util
import logging
import os
import sys
import threading
import time
import types
from pathlib import Path

START_LIMIT = 120.0
NOT_ON_ANDROID = {"rdkit": "RDKit", "indigo": "Indigo"}
_HELD: dict = {}


class NotOnAndroid(RuntimeError):
    pass


def available(name: str) -> bool:
    top = name.split(".", 1)[0]
    module = sys.modules.get(top)
    if module is not None:
        return not getattr(module, "__formchem_missing__", False)
    return importlib.util.find_spec(top) is not None


def _refuse(package: str):
    raise NotOnAndroid(f"Not available on Android: this needs {NOT_ON_ANDROID.get(package, package)}, a chemistry library that has no Android build yet. "
                       "Open the drawing in FormChem on a computer for this.")


class _Missing:
    def __init__(self, package: str, name: str) -> None:
        self._package, self._name = package, name

    def __getattr__(self, attr: str):
        if attr.startswith("__") and attr.endswith("__"):
            raise AttributeError(attr)
        return _Missing(self._package, f"{self._name}.{attr}")

    def __call__(self, *args, **kwargs):
        _refuse(self._package)

    def __mro_entries__(self, bases):
        return (object,)

    def __iter__(self):
        _refuse(self._package)

    def __bool__(self) -> bool:
        return False

    def __int__(self) -> int:
        return 0

    __index__ = __int__

    def __or__(self, other):
        return self

    __ror__ = __or__

    def __repr__(self) -> str:
        return f"<{self._name}: not available on Android>"


class _MissingModule(types.ModuleType):
    __formchem_missing__ = True

    def __getattr__(self, attr: str):
        if attr.startswith("__") and attr.endswith("__"):
            raise AttributeError(attr)
        return _Missing(self.__name__.split(".", 1)[0], f"{self.__name__}.{attr}")


class _Stand(importlib.abc.MetaPathFinder, importlib.abc.Loader):
    def find_spec(self, fullname, path=None, target=None):
        top = fullname.split(".", 1)[0]
        if top not in NOT_ON_ANDROID:
            return None
        loaded = sys.modules.get(top)
        if loaded is not None and not getattr(loaded, "__formchem_missing__", False):
            return None
        return importlib.machinery.ModuleSpec(fullname, self, is_package=True)

    def create_module(self, spec):
        module = _MissingModule(spec.name)
        module.__path__ = []
        return module

    def exec_module(self, module) -> None:
        return None


def _stand_in() -> None:
    if not any(isinstance(finder, _Stand) for finder in sys.meta_path):
        sys.meta_path.append(_Stand())


def _environment(home: str, here: Path) -> Path:
    data = Path(home) / "FormChem"
    data.mkdir(parents=True, exist_ok=True)
    os.environ["HOME"] = home
    os.environ["FORMCHEM_DATA_DIR"] = str(data)
    os.environ["FORMCHEM_PLATFORM"] = "android"
    os.environ["FORMCHEM_DESKTOP"] = "1"
    os.environ["FORMCHEM_WINDOW_KEY_STDOUT"] = "1"
    dist = here / "formchem_dist"
    if (dist / "index.html").is_file():
        os.environ["FORMCHEM_DIST"] = str(dist)
    notices = here / "THIRD-PARTY-NOTICES.txt"
    if notices.is_file():
        os.environ["FORMCHEM_NOTICES"] = str(notices)
    return data


class _Told(logging.Handler):
    def __init__(self) -> None:
        super().__init__(logging.ERROR)
        self.reason = ""

    def emit(self, record: logging.LogRecord) -> None:
        lines = record.getMessage().strip().splitlines()
        if lines and not self.reason:
            self.reason = lines[-1].strip()


def _reason(failure: list[BaseException]) -> str:
    return f"{type(failure[0]).__name__}: {failure[0]}" if failure else "no reason given"


def start(home: str, secret_key=None) -> str:
    """Starts the engine on 127.0.0.1 in this process and answers its address and the window key, one per line.
    secret_key: the data key FormSecretKey.load unwrapped with the Android Keystore. It stays in this process; it is
    never put in os.environ or handed to another program."""
    if _HELD.get("address") and alive():
        return _HELD["address"]
    if secret_key is None:
        raise RuntimeError("the app gave the engine no data key from the Android Keystore, so saved keys cannot be opened")
    here = Path(__file__).resolve().parent
    data = _environment(home, here)
    _stand_in()

    import uvicorn
    from fastapi.responses import JSONResponse

    from app.core import runtime
    from app.services import keys

    port = runtime.steady_port(data)
    os.environ["FORMCHEM_PORT"] = str(port)
    keys.start(android_key=bytes(secret_key))
    from app.core import window_key
    from app.main import app

    async def refused(_request, err: NotOnAndroid):
        return JSONResponse({"detail": str(err)}, status_code=501)

    app.add_exception_handler(NotOnAndroid, refused)
    log = logging.getLogger("formchem")
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, loop="asyncio", http="h11", ws="wsproto",
                                           lifespan="on", log_level="info", access_log=False))
    failure: list[BaseException] = []
    told = _Told()
    logging.getLogger("uvicorn.error").addHandler(told)

    def serve() -> None:
        try:
            server.run()
        except BaseException as err:
            failure.append(err)
            log.exception("the engine stopped on an error")

    thread = threading.Thread(target=serve, name="formchem-engine", daemon=True)
    thread.start()
    deadline = time.monotonic() + START_LIMIT
    try:
        while not server.started:
            if failure or not thread.is_alive():
                raise RuntimeError(f"the engine stopped before it served: {told.reason or _reason(failure)}")
            if time.monotonic() > deadline:
                server.should_exit = True
                raise RuntimeError(f"the engine did not start within {int(START_LIMIT)} seconds")
            time.sleep(0.05)
    finally:
        logging.getLogger("uvicorn.error").removeHandler(told)
    log.info("android engine serving on 127.0.0.1:%s with data in %s", port, data)
    _HELD.update(server=server, thread=thread, data=data, address=f"http://127.0.0.1:{port}\n{window_key.KEY}")
    return _HELD["address"]


def window_script() -> str:
    if not _HELD.get("address"):
        return ""
    from app.services import window_store

    return window_store.script(_HELD["data"], _HELD["address"].split("\n", 1)[0])


def alive() -> bool:
    thread = _HELD.get("thread")
    server = _HELD.get("server")
    return bool(thread and thread.is_alive() and server and not server.should_exit)


def stop() -> None:
    server = _HELD.get("server")
    if server is not None:
        server.should_exit = True
    _HELD.pop("address", None)

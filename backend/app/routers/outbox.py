from fastapi import APIRouter, HTTPException, Request

from app.core import config, files, window_key
from app.services import outbox

router = APIRouter()


@router.post("/api/android/outbox")
async def receive(request: Request, name: str, batch: str | None = None, folder: str | None = None) -> dict:
    window_key.require(request)
    if not config.is_android():
        raise HTTPException(404, "Not Found")
    try:
        target = outbox.place(name, batch, folder)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    except OSError as exc:
        raise HTTPException(400, f"Could not write {name}: {exc.strerror or exc}")
    done = False
    size = 0
    try:
        with open(target, "xb") as fh:
            async for part in request.stream():
                size += len(part)
                if size > outbox.LIMIT:
                    raise HTTPException(413, f"The file is larger than {outbox.LIMIT // (1024 * 1024)} MB.")
                fh.write(part)
        done = True
    except OSError as exc:
        raise HTTPException(400, f"Could not write {target.name}: {exc.strerror or exc}")
    finally:
        if not done:
            files.remove_quietly(target)
    return {"path": str(target), "bytes": size}

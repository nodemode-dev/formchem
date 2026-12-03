from app.services.nmr import METHOD, VERSION, predict, simulate

HOOK_POINTS = 16000


class SourceError(ValueError):
    def __init__(self, message: str, status: int = 422) -> None:
        super().__init__(message)
        self.status = status


def settings(doc: dict, obj: dict) -> tuple[dict, str, float | None, dict]:
    src = (obj.get("source") or {}).get("predicted")
    if not isinstance(src, dict):
        raise SourceError("The spectrum is not a prediction.")
    fid = src.get("fragment")
    frag = (doc.get("objects") or {}).get(fid) if isinstance(fid, str) else None
    if not isinstance(frag, dict) or frag.get("kind") != "fragment":
        raise SourceError(f"The structure {fid} this prediction belongs to is no longer in the drawing.", 409)
    nucleus = obj.get("nucleus") or "1H"
    if nucleus not in predict.DEFAULT_FREQUENCY:
        raise SourceError(f"FormChem predicts 1H and 13C spectra, not {nucleus}.", 409)
    return frag, nucleus, src.get("frequency"), src


def series(doc: dict, obj: dict, n: int | None = None, linewidth: float | None = None,
           x_from: float | None = None, x_to: float | None = None) -> tuple[dict, dict]:
    frag, nucleus, frequency, _ = settings(doc, obj)
    try:
        result = predict.predict(frag, nucleus, frequency, doc.get("expansions"))
    except predict.PredictError as exc:
        raise SourceError(str(exc), 409) from exc
    return result, simulate.spectrum(result, linewidth, x_from, x_to, n)


def metadata(result: dict, src: dict) -> dict:
    meta = {
        "METHOD": f"{METHOD} {VERSION}",
        ".OBSERVE NUCLEUS": result["nucleus"],
        ".OBSERVE FREQUENCY": result["frequency"],
        "FRAGMENT": result["fragment"],
        "DECOUPLED": "1H" if result["nucleus"] == "13C" else "no",
    }
    asked = src.get("version")
    if asked and asked != VERSION:
        meta["STORED VERSION"] = asked
    return meta


def hook(doc: dict, obj: dict):
    from app.services.spectra import source as spectra_source

    try:
        result, sp = series(doc, obj, HOOK_POINTS)
    except SourceError as exc:
        raise spectra_source.SourceError(str(exc), exc.status) from exc
    _, _, _, src = settings(doc, obj)
    nucleus = result["nucleus"]
    title = f"Predicted {nucleus} NMR, {result['frequency']:g} MHz"
    found = spectra_source.synthetic("nmr", list(reversed(sp["x"])), list(reversed(sp["y"])), title=title, nucleus=nucleus,
                                     frequency=result["frequency"], metadata=metadata(result, src), method=f"{METHOD} {VERSION}")
    asked = src.get("version")
    if asked and asked != VERSION:
        found.issues.info("predicted_version", f"Stored as {METHOD} {asked}; recomputed with {VERSION}.")
    for w in result["warnings"]:
        found.issues.info(w["code"], w["text"])
    return found


def register() -> bool:
    try:
        from app.services.spectra import source as spectra_source
    except ImportError:
        return False
    spectra_source.PREDICTORS[METHOD] = hook
    return True

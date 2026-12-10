import os
import tempfile
from pathlib import Path

from app.services import agent_paths, batch
from app.services.chem import io, records, standardise

TEXT_LIMIT = 2_000_000
ROWS = 50
PATH_LIMIT = 4096
REPORT = "formchem-batch-report.csv"


class ConvertError(ValueError):
    pass


def temp_root() -> Path:
    return Path(tempfile.gettempdir()).resolve()


def in_temp(path: str | Path) -> bool:
    try:
        return Path(path).expanduser().resolve().is_relative_to(temp_root())
    except (OSError, ValueError):
        return False


def steps_of(value: object) -> list[str]:
    if value is None or value is False or value == "":
        return []
    try:
        steps = standardise.parse_steps("default" if value is True else value)
    except ValueError as exc:
        raise ConvertError(f"standardise: {exc}") from None
    if not steps:
        raise ConvertError("standardise chose no steps; give true, default or step names such as salts,neutralise.")
    return steps


def summary_of(s: batch.Summary) -> dict:
    return {"source": s.source, "target": s.target, "format_in": s.format_in, "format_out": s.format_out, "records": s.records, "written": s.written,
            "failed": s.failed, "warned": s.warned, "seconds": round(s.seconds, 3), "outputs": s.outputs[:ROWS], "standardised": dict(s.changed),
            "rows": s.rows[:ROWS], "more_rows": max(0, len(s.rows) - ROWS)}


def _absolute(raw: str, what: str) -> Path:
    p = Path(raw).expanduser()
    if not p.is_absolute():
        raise ConvertError(f"Give {what} as an absolute path.")
    return p


def is_path(text: str) -> bool:
    if not isinstance(text, str) or len(text) > PATH_LIMIT:
        return False
    one = text.strip()
    if not one or "\n" in one or not os.path.isabs(one):
        return False
    if one != text:
        raise ConvertError("input looks like a file path with white space or a line break around it; give the path exactly as it is.")
    try:
        return Path(text).is_file()
    except (OSError, ValueError):
        return False


def _fresh(dst: Path) -> None:
    if dst.exists():
        raise ConvertError(f"{dst} already exists. FormChem does not write over another file for an agent: choose a new output path.")


def convert(text: str, source: str | None, to: str, output: str | None, v3000: bool, steps: list[str], place=None) -> dict:
    fout = records.format_of("", to) if to else None
    if fout not in records.WRITE:
        raise ConvertError(f"to is one of {', '.join(records.WRITE)}.")
    with tempfile.TemporaryDirectory(prefix="formchem-convert-") as tmp:
        if is_path(text):
            src = agent_paths.private_copy(text, Path(tmp)) if agent_paths.active() else Path(text)
        else:
            if not text.strip():
                raise ConvertError("Give input: structure text (SMILES, a molfile, SD records, InChI, CML and so on) or the absolute path of a file.")
            source = source or io.detect(text)
            src = Path(tmp) / "input.txt"
            src.write_text(text, encoding="utf-8")
        if output and place is not None:
            dst = Path(tmp) / "out" / Path(output).name
            dst.parent.mkdir()
        elif output:
            dst = _absolute(output, "output")
            _fresh(dst)
        else:
            if fout == "fchem":
                raise ConvertError("A FormChem document is a file; give output, an absolute path ending in .fchem.")
            dst = Path(tmp) / f"output{batch.EXT[fout]}"
        try:
            s = batch.convert_file(src, str(dst), batch.Options(fout, source, steps, v3000))
        except batch.BadArguments as exc:
            raise ConvertError(str(exc).replace("--from", "from").replace("--to", "to")) from None
        if output and place is not None:
            made = [Path(p) for p in s.outputs if Path(p).is_file()]
            if len(made) != 1 or made[0].name != dst.name:
                raise ConvertError(f"This conversion makes {len(made)} files, and an agent's convert writes exactly the one file it names. "
                                   "Use batch_convert with output_dir for records that become one file each.")
            s.outputs = [str(place(made[0].name, made[0].read_bytes()))]
            s.target = str(Path(output))
        out = summary_of(s)
        if output:
            return {**out, "text": None, "written_to": s.outputs}
        parts = [Path(p).read_text(encoding="utf-8") for p in s.outputs if Path(p).is_file()]
        body = "".join(parts) if len(parts) == 1 or fout not in batch.ONE_PER_FILE else "\n".join(parts)
        if len(body) > TEXT_LIMIT:
            raise ConvertError(f"The result is {len(body):,} characters, too long to return as text; give output, an absolute path to write it to.")
        return {**out, "text": body, "written_to": [], "outputs": []}


def batch_convert(input_dir: str, to: str, output_dir: str | None, steps: list[str], recursive: bool, v3000: bool) -> dict:
    folder = _absolute(input_dir, "input_dir")
    out = _absolute(output_dir, "output_dir") if output_dir else None
    try:
        target, files = batch.batch_files(folder, out, recursive)
        if not files:
            raise ConvertError(f"No structure files in {folder} ({', '.join(records.READ)}).")
        if target.exists() and any(target.iterdir()):
            raise ConvertError(f"{target} already holds files. FormChem does not write over files for an agent: give output_dir, a new or empty folder.")
        found = batch.batch(folder, batch.Options(to, None, steps, v3000, 1), out, recursive)
    except batch.BadArguments as exc:
        raise ConvertError(str(exc).replace("--to", "to")) from None
    rows = [r for s in found for r in s.rows]
    report = target / REPORT if rows else None
    if report:
        batch.write_report(report, rows)
    return {"input_dir": str(folder), "output_dir": str(target), "files": [summary_of(s) for s in found], "records": sum(s.records for s in found),
            "written": sum(s.written for s in found), "failed": sum(s.failed for s in found), "seconds": round(sum(s.seconds for s in found), 3),
            "report": str(report) if report else None}

import re
import urllib.error
import urllib.request

from app.services.three_d import ThreeDError

ARCHIVE = "RCSB PDB (files.rcsb.org)"
URL = "https://files.rcsb.org/download/{code}.{ext}"
CODE = re.compile(r"^[0-9][A-Za-z0-9]{3}$")
LIMIT = 50 * 1024 * 1024
TIMEOUT = 30
FORMATS = {"cif": "cif", "pdb": "pdb"}


def check_code(code: object) -> str:
    if not isinstance(code, str) or not CODE.match(code.strip()):
        raise ThreeDError("A PDB identifier is four characters: a digit then three letters or digits, such as 1CRN.")
    return code.strip().upper()


def download(code: str, fmt: str = "cif") -> tuple[bytes, str, str]:
    code = check_code(code)
    if fmt not in FORMATS:
        raise ThreeDError("format must be cif or pdb")
    url = URL.format(code=code, ext=fmt)
    req = urllib.request.Request(url, headers={"User-Agent": "FormChem"})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as res:
            data = res.read(LIMIT + 1)
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            raise ThreeDError(f"{ARCHIVE} has no entry {code}" + (" as a PDB file; try mmCIF." if fmt == "pdb" else "."), 404)
        raise ThreeDError(f"{ARCHIVE} answered {exc.code} for {code}.", 502)
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise ThreeDError(f"Could not reach {ARCHIVE}: {getattr(exc, 'reason', exc)}.", 502)
    if len(data) > LIMIT:
        raise ThreeDError(f"{code} is larger than {LIMIT // (1024 * 1024)} MB.", 413)
    return data, f"{code}.{fmt}", url

from app.services.nmr.environment import Environment

HALOGENS = ("F", "Cl", "Br", "I")
HETERO = ("N", "O", "S", "F", "Cl", "Br", "I", "P", "Si", "B", "Se")


def _others(env: Environment, head: int, parent: int) -> list[int]:
    return [n for n in env.heavy(head) if n != parent]


def _double_o(env: Environment, i: int) -> int:
    return sum(1 for n, o in env.multiple(i) if o == 2 and env.element(n) in ("O", "S"))


def acyl_kind(env: Environment, c: int, parent: int) -> str:
    rest = [n for n in _others(env, c, parent) if not (env.element(n) == "O" and env.order(c, n) == 2)]
    if env.h_count[c] >= 1 and not rest:
        return "CHO"
    for n in rest:
        el = env.element(n)
        if el == "O":
            if env.atom(n).GetFormalCharge() < 0:
                return "COO-"
            if env.h_count[n] >= 1:
                return "COOH"
            return "COOR"
        if el == "N":
            return "CONR"
        if el in ("Cl", "Br", "F", "I"):
            return "COX"
    return "COR"


def is_acyl(env: Environment, c: int) -> bool:
    return env.element(c) == "C" and not env.aromatic(c) and any(env.element(n) in ("O", "S") and o == 2 for n, o in env.multiple(c))


def _carbon(env: Environment, head: int, parent: int) -> str:
    if env.aromatic(head):
        return "Ar"
    mult = env.multiple(head)
    if not mult:
        rest = _others(env, head, parent)
        fluorines = sum(1 for n in rest if env.element(n) == "F")
        if fluorines >= 3:
            return "CF3"
        halos = sum(1 for n in rest if env.element(n) in HALOGENS)
        if halos >= 2:
            return "CX3"
        if any(env.element(n) in HETERO for n in rest):
            return "CH2X"
        return ("CH3", "CH2R", "CHR2", "CR3")[min(len(rest), 3)]
    if any(env.element(n) == "O" and o == 2 for n, o in mult):
        return acyl_kind(env, head, parent)
    if any(o == 3 for _, o in mult):
        return "CN" if any(env.element(n) == "N" for n, o in mult if o == 3) else "alkyne"
    if any(env.element(n) == "S" and o == 2 for n, o in mult):
        return "CS"
    if any(env.element(n) == "N" and o == 2 for n, o in mult):
        return "C=N"
    return "vinyl"


def _nitrogen(env: Environment, head: int, parent: int) -> str:
    a = env.atom(head)
    rest = _others(env, head, parent)
    if a.GetFormalCharge() > 0:
        return "NO2" if sum(1 for n in rest if env.element(n) == "O") >= 2 else "N+"
    if env.aromatic(head):
        return "Narom"
    if env.multiple(head):
        return "N="
    if any(env.element(n) in ("N", "O") for n in rest):
        return "NX"
    if any(is_acyl(env, n) or (env.element(n) == "S" and _double_o(env, n) >= 1) for n in rest):
        return "NCO"
    if any(env.aromatic(n) or env.multiple(n) for n in rest):
        return "NAr"
    return ("NR2", "NHR", "NH2", "NH2")[min(env.h_count[head], 3)]


def _oxygen(env: Environment, head: int, parent: int) -> str:
    a = env.atom(head)
    if a.GetFormalCharge() < 0:
        return "O-"
    if a.GetFormalCharge() > 0:
        return "O+"
    if env.h_count[head] >= 1:
        return "OH"
    rest = _others(env, head, parent)
    if any(is_acyl(env, n) for n in rest):
        return "OCOR"
    if any(env.element(n) in ("S", "P", "N") and _double_o(env, n) >= 1 for n in rest):
        return "OCOR"
    if any(env.aromatic(n) for n in rest):
        return "OAr"
    if any(env.multiple(n) for n in rest):
        return "OVinyl"
    return "OR"


def _sulfur(env: Environment, head: int, parent: int) -> str:
    if env.aromatic(head):
        return "Sarom"
    oxo = _double_o(env, head)
    if oxo >= 2:
        return "SO2"
    if oxo == 1:
        return "SO"
    if env.h_count[head] >= 1:
        return "SH"
    return "SR"


def classify(env: Environment, head: int, parent: int) -> str:
    el = env.element(head)
    if el in HALOGENS:
        return el
    if el == "C":
        return _carbon(env, head, parent)
    if el == "N":
        return _nitrogen(env, head, parent)
    if el == "O":
        return _oxygen(env, head, parent)
    if el == "S":
        return _sulfur(env, head, parent)
    if el in ("Si", "P", "B", "Se", "Sn", "Ge"):
        return el
    if env.atom(head).GetAtomicNum() == 0:
        return "R"
    if env.atom(head).GetAtomicNum() == 1:
        return "D"
    return "metal"


ALKYL = ("CH3", "CH2R", "CHR2", "CR3")


def is_alkyl(key: str) -> bool:
    return key in ALKYL

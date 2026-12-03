from dataclasses import dataclass, field

from app.services.nmr.base import Shift
from app.services.nmr.environment import Environment, ring_distance

J_ALKYL = 7.0
J_ALLYLIC = 6.5
J_ALDEHYDE = 2.5
J_DIENE = 10.0
J_CIS = 10.5
J_TRANS = 16.5
J_GEMINAL_SP2 = 1.5
J_ORTHO = 8.0
J_ORTHO_NEXT_TO_N = 5.0
J_META = 2.0
J_FIVE_RING = {"S": 4.5, "O": 2.5, "N": 3.0}
J_PROPARGYLIC = 2.5
LETTERS = {1: "d", 2: "t", 3: "q", 4: "quint", 5: "sext", 6: "sept"}

Site = tuple[int, int]


@dataclass
class Coupling:
    j: float
    n: int
    partners: list[int] = field(default_factory=list)
    kind: str = "3J"


@dataclass
class Multiplicity:
    kind: str
    couplings: list[Coupling]
    notes: list[str] = field(default_factory=list)


def proton_count(env: Environment, sites: dict[Site, Shift], site: Site) -> int:
    i, _ = site
    halves = sum(1 for (a, _p) in sites if a == i)
    return 1 if halves > 1 else env.h_count[i]


def _vinyl(env: Environment, i: int) -> bool:
    return env.element(i) == "C" and not env.aromatic(i) and any(o == 2 and env.element(n) == "C" for n, o in env.multiple(i))


def _aldehyde(env: Environment, i: int) -> bool:
    return env.element(i) == "C" and any(o == 2 and env.element(n) in ("O", "S") for n, o in env.multiple(i))


def _vicinal(env: Environment, i: int, n: int) -> float | None:
    if env.aromatic(i) or env.aromatic(n) or env.element(i) != "C" or env.element(n) != "C":
        return None
    if env.sp3(i) and env.sp3(n):
        return J_ALKYL
    if _aldehyde(env, i) or _aldehyde(env, n):
        return J_ALDEHYDE if (env.sp3(i) or env.sp3(n)) else 7.5
    if (_vinyl(env, i) and env.sp3(n)) or (_vinyl(env, n) and env.sp3(i)):
        return J_ALLYLIC
    if _vinyl(env, i) and _vinyl(env, n) and env.order(i, n) == 1:
        return J_DIENE
    if env.element(i) == "C" and env.element(n) == "C":
        return J_ALKYL if (env.sp3(i) or env.sp3(n)) else None
    return None


def _ortho(env: Environment, i: int, n: int) -> float | None:
    ring = env.same_ring(i, n)
    aromatic = next((r for r in env.aromatic_rings if i in r and n in r), None)
    if aromatic is None or ring is None:
        return None
    if len(aromatic) == 6:
        near_n = any(env.element(m) == "N" for x in (i, n) for m in env.heavy(x) if m in aromatic)
        return J_ORTHO_NEXT_TO_N if near_n else J_ORTHO
    hetero = [env.element(m) for m in aromatic if env.element(m) != "C"]
    return J_FIVE_RING.get(hetero[0], 3.5) if hetero else 3.5


def partners(env: Environment, sites: dict[Site, Shift], site: Site) -> list[tuple[Site, float, str]]:
    i, part = site
    me = sites[site]
    out: list[tuple[Site, float, str]] = []
    if me.exchangeable:
        return out
    for n in env.heavy(i):
        others = [s for s in sites if s[0] == n and not sites[s].exchangeable]
        if not others:
            continue
        order = env.order(i, n)
        if order == 2 and _vinyl(env, i) and _vinyl(env, n):
            for o in others:
                side, other_side = me.side, sites[o].side
                if side and other_side:
                    out.append((o, J_CIS if side == other_side else J_TRANS, "3J cis" if side == other_side else "3J trans"))
                else:
                    out.append((o, (J_CIS + J_TRANS) / 2, "3J cis or trans"))
            continue
        if order == 1.5:
            j = _ortho(env, i, n)
            if j:
                out.extend((o, j, "3J ortho") for o in others)
            continue
        if order == 3:
            continue
        j = _vicinal(env, i, n)
        if j:
            out.extend((o, j, "3J") for o in others)
    for o in sites:
        if o[0] == i and o != site and not sites[o].exchangeable and _vinyl(env, i):
            out.append((o, J_GEMINAL_SP2, "2J geminal"))
    if env.aromatic(i):
        ring = env.primary_ring(i)
        if ring and len(ring) == 6:
            for j in ring:
                if j != i and ring_distance(ring, i, j) == 2:
                    out.extend((o, J_META, "4J meta") for o in sites if o[0] == j)
    if any(o == 3 for _, o in env.multiple(i)):
        far = next(n for n, o in env.multiple(i) if o == 3)
        for m in env.heavy(far):
            if m != i and env.sp3_carbon(m):
                out.extend((o, J_PROPARGYLIC, "4J propargylic") for o in sites if o[0] == m)
    if env.sp3(i):
        for n in env.heavy(i):
            for far, o in env.multiple(n):
                if o == 3 and env.element(far) == "C":
                    out.extend((s, J_PROPARGYLIC, "4J propargylic") for s in sites if s[0] == far)
    return out


def _label(couplings: list[Coupling]) -> str:
    if not couplings:
        return "s"
    lines = 1
    for c in couplings:
        lines *= c.n + 1
    if len(couplings) > 3 or lines > 36 or any(c.n > 6 for c in couplings):
        return "m"
    if len(couplings) == 1:
        return LETTERS[couplings[0].n]
    if any(c.n > 3 for c in couplings):
        return "m"
    return "".join(LETTERS[c.n] for c in couplings)


def multiplicity(env: Environment, sites: dict[Site, Shift], site: Site, group: set[Site]) -> Multiplicity:
    me = sites[site]
    if me.exchangeable:
        return Multiplicity("br s", [], ["exchangeable: no resolved coupling"])
    merged: list[Coupling] = []
    for other, j, kind in partners(env, sites, site):
        if other in group:
            continue
        count = proton_count(env, sites, other)
        found = next((c for c in merged if abs(c.j - j) <= 0.75), None)
        if found:
            found.n += count
            found.partners.append(other[0])
        else:
            merged.append(Coupling(j, count, [other[0]], kind))
    merged.sort(key=lambda c: -c.j)
    notes = []
    if any(c.kind == "3J cis or trans" for c in merged):
        notes.append("alkene geometry not drawn: cis and trans couplings averaged")
    return Multiplicity(_label(merged), merged, notes)

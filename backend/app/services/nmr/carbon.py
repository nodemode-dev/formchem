from collections import deque

from app.services.nmr.base import Shift
from app.services.nmr.environment import Environment, ring_distance, ring_heteroatom
from app.services.nmr.groups import HALOGENS, classify, is_acyl

UNCERTAINTY = {"high": 2.0, "medium": 4.0, "low": 8.0}
LOW_KEYS = {"R", "metal", "B", "P", "Si", "Se", "Sn", "Ge", "NX", "N=", "O-", "O+", "CS", "C=N", "COX", "COO-", "D"}

ALKYL = (9.1, 9.4, -2.5, 0.3)
BRANCH = {(1, 3): -1.0, (1, 4): -3.5, (2, 3): -2.5, (2, 4): -7.0, (3, 2): -3.5, (3, 3): -9.5, (3, 4): -15.0,
          (4, 1): -1.5, (4, 2): -8.5, (4, 3): -15.0, (4, 4): -25.0}
RING_SP3 = {3: -19.0, 4: -3.0, 5: -7.0, 6: -5.0, 7: -1.5}
SIMPLE = {
    "O": ((52.5, 50.5, 47.5, 48.5), 10.5, -5.5),
    "N": ((31.0, 31.0, 27.0, 26.5), 11.0, -4.5),
    "NCO": ((28.0, 27.5, 26.0, 26.0), 7.0, -3.5),
    "N+": ((28.0, 28.0, 28.0, 28.0), 8.0, -5.0),
    "S": ((11.0, 13.0, 17.0, 22.0), 11.0, -3.0),
}
TO_SIMPLE = {"OH": "O", "OR": "O", "OAr": "O", "OVinyl": "O", "NH2": "N", "NHR": "N", "NR2": "N", "NAr": "N",
             "NCO": "NCO", "N+": "N+", "SH": "S", "SR": "S"}
SP3_GROUPS = {
    "F": ((76.0, 72.0, 70.0, 68.0), 8.0, -6.5),
    "Cl": ((28.0, 33.0, 37.0, 42.0), 12.0, -4.5),
    "Br": ((12.0, 21.0, 29.0, 40.0), 12.5, -3.5),
    "I": ((-18.0, -8.0, 5.0, 22.0), 13.0, -1.5),
    "OCOR": ((54.0, 53.0, 52.0, 58.0), 7.0, -3.5),
    "O-": ((55.0, 52.0, 50.0, 50.0), 10.0, -4.0),
    "O+": ((60.0, 58.0, 56.0, 56.0), 6.0, -4.0),
    "Narom": ((32.0, 40.0, 50.0, 55.0), 9.0, -3.0),
    "NO2": ((65.0, 64.0, 63.0, 63.0), 5.0, -4.5),
    "N=": ((45.0, 48.0, 52.0, 55.0), 7.0, -4.0),
    "NX": ((38.0, 40.0, 40.0, 40.0), 6.0, -4.0),
    "SO": ((43.0, 47.0, 51.0, 55.0), 6.5, -3.0),
    "SO2": ((44.0, 50.0, 54.0, 58.0), 6.5, -3.0),
    "Sarom": ((15.0, 18.0, 22.0, 26.0), 8.0, -3.0),
    "Ar": ((23.5, 22.0, 18.5, 14.5), 8.8, -2.2),
    "vinyl": ((21.0, 20.0, 17.0, 14.0), 6.5, -2.0),
    "alkyne": ((5.0, 5.5, 5.0, 4.0), 5.5, -3.5),
    "CN": ((4.2, 4.0, 4.0, 4.0), 3.0, -3.0),
    "COR": ((33.0, 29.5, 24.0, 21.0), 1.0, -2.5),
    "CHO": ((33.5, 30.5, 25.5, 22.0), 0.0, -2.5),
    "COOH": ((23.0, 20.8, 18.0, 18.0), 2.3, -2.5),
    "COO-": ((26.0, 24.0, 22.0, 20.0), 3.0, -2.5),
    "COOR": ((22.5, 20.0, 18.0, 17.0), 2.5, -2.5),
    "CONR": ((24.5, 22.0, 19.5, 17.0), 2.5, -2.5),
    "COX": ((36.0, 33.0, 30.0, 28.0), 0.0, -2.5),
    "CS": ((36.0, 33.0, 30.0, 28.0), 1.0, -2.0),
    "C=N": ((17.0, 16.0, 13.0, 10.0), 3.0, -2.0),
    "CF3": ((16.0, 15.0, 13.0, 11.0), 1.0, -2.0),
    "CX3": ((36.0, 33.0, 30.0, 28.0), 4.0, -2.0),
    "Si": ((2.3, 3.0, 5.0, 8.0), 2.5, -2.0),
    "P": ((10.0, 15.0, 20.0, 25.0), 3.0, -2.0),
    "B": ((0.0, 5.0, 10.0, 15.0), 2.0, -2.0),
    "R": ((9.0, 9.0, 9.0, 9.0), 9.0, -2.5),
    "metal": ((0.0, 0.0, 0.0, 0.0), 0.0, 0.0),
    "D": ((0.0, 0.0, 0.0, 0.0), 0.0, 0.0),
}
DAMP = {"F": 0.7, "Cl": 0.7, "Br": 0.7, "I": 0.7}
BENZYLIC = {"acyl": (-10.5, 0.5, 0.0, 1.5), "O": (-3.5, -1.0, 0.0, 1.5), "N": (-3.5, -1.0, 0.0, 1.5), "S": (-4.0, 0.0, 0.0, 1.0),
            "halogen": (-7.0, 0.5, 0.0, 2.5), "aryl": (-1.0, 0.5, 0.0, 0.0)}
RING_ACYL = {"COR", "CHO", "COOR", "CONR", "COOH"}

AROMATIC = {
    "CH3": (9.5, 0.5, 0.0, -3.0), "CH2R": (15.5, -0.5, 0.0, -2.5), "CHR2": (20.0, -2.0, 0.0, -2.5), "CR3": (22.5, -3.5, -0.5, -3.0),
    "CH2X": (12.0, -1.0, 0.0, -1.0), "CF3": (2.5, -3.0, 0.5, 3.5), "CX3": (16.0, -2.0, 0.0, 2.0),
    "Ar": (13.0, -1.0, 0.5, -1.0), "vinyl": (9.0, -2.0, 0.0, -1.0), "alkyne": (-6.0, 3.5, -0.5, 0.0), "CN": (-16.0, 3.5, 0.5, 4.5),
    "CHO": (8.0, 1.0, 0.5, 6.0), "COR": (9.0, 0.0, 0.0, 4.5), "COOH": (1.5, 1.5, 0.0, 5.0), "COOR": (2.0, 1.0, 0.0, 4.5),
    "CONR": (5.0, -1.0, 0.0, 3.0), "COX": (5.0, 3.0, 1.0, 7.0), "COO-": (8.0, 1.0, 0.0, 3.0), "CS": (10.0, 0.0, 0.0, 4.0),
    "C=N": (7.0, -1.5, 0.0, 2.0),
    "OH": (27.0, -13.0, 1.5, -7.5), "OR": (31.5, -14.5, 1.0, -7.5), "OAr": (28.5, -9.5, 1.5, -5.0), "OCOR": (22.5, -7.0, 0.5, -3.0),
    "OVinyl": (29.0, -11.0, 1.0, -5.0), "O-": (40.0, -8.0, 1.5, -12.0), "O+": (20.0, -5.0, 1.0, 0.0),
    "NH2": (18.0, -13.5, 1.0, -10.0), "NHR": (21.0, -16.0, 1.0, -11.5), "NR2": (22.0, -16.0, 0.5, -12.0), "NAr": (14.5, -11.0, 1.0, -7.5),
    "NCO": (10.0, -8.0, 0.5, -4.0), "Narom": (12.0, -8.0, 1.0, -3.0), "NO2": (20.0, -5.0, 1.0, 6.0), "N+": (20.0, -5.0, 1.5, 2.0),
    "N=": (23.0, -6.0, 0.5, 2.0), "NX": (20.0, -12.0, 1.0, -8.0),
    "F": (35.0, -13.0, 1.5, -4.5), "Cl": (6.0, 0.0, 1.5, -2.0), "Br": (-6.0, 3.5, 1.5, -1.5), "I": (-34.0, 9.0, 1.5, -1.0),
    "SH": (2.0, 1.0, 0.5, -3.0), "SR": (10.0, -2.0, 0.5, -3.5), "SO": (17.0, -4.5, 1.0, 2.5), "SO2": (13.5, -1.5, 0.5, 4.5),
    "Sarom": (8.0, 0.0, 0.5, -2.0),
    "Si": (10.0, 5.0, -0.5, 0.5), "P": (8.0, 5.0, 0.0, 0.0), "B": (5.0, 6.0, -0.5, 3.0), "R": (10.0, 0.0, 0.0, -2.0),
    "D": (0.0, 0.0, 0.0, 0.0), "metal": (10.0, 0.0, 0.0, 0.0), "fused": (5.0, -1.5, 0.0, -1.5), "oxo": (0.0, -8.0, 0.0, -1.0),
}
SIX_RING_HETERO = {"N": (21.5, -4.5, 7.5), "N+": (13.0, 0.0, 17.0), "NH": (10.0, -10.0, 5.0), "O+": (40.0, 0.0, 30.0),
                   "O": (30.0, -10.0, 5.0), "S": (20.0, -5.0, 5.0), "X": (5.0, 0.0, 0.0)}
FIVE_RING_HETERO = {"NH": (18.0, 8.0), "N": (20.0, 2.0), "N+": (18.0, 8.0), "O": (43.0, 10.0), "S": (25.5, 27.0), "O+": (43.0, 10.0), "X": (20.0, 10.0)}

ALKENE = {
    "Ar": (12.5, -11.0), "vinyl": (13.5, -7.0), "alkyne": (-6.0, 5.0), "CN": (-15.5, 14.5), "CHO": (13.0, 13.0),
    "COR": (14.0, 5.0), "COOH": (5.0, 9.5), "COOR": (6.0, 7.0), "CONR": (7.0, 4.5), "COX": (9.0, 13.0), "COO-": (9.0, 0.0),
    "C=N": (12.0, -4.0), "CS": (12.0, 5.0),
    "OH": (24.0, -35.0), "OR": (29.0, -38.0), "OAr": (23.0, -33.0), "OCOR": (18.0, -27.0), "OVinyl": (24.0, -30.0), "O-": (30.0, -40.0), "O+": (20.0, -10.0),
    "NH2": (28.0, -32.0), "NHR": (28.0, -32.0), "NR2": (28.0, -32.0), "NAr": (22.0, -25.0), "NCO": (6.0, -28.0), "Narom": (6.0, -22.0),
    "NO2": (22.0, -1.0), "N+": (20.0, -5.0), "N=": (15.0, -15.0), "NX": (15.0, -15.0),
    "F": (24.5, -34.0), "Cl": (3.0, -6.0), "Br": (-8.0, -1.0), "I": (-38.0, 7.0),
    "SH": (8.0, -9.0), "SR": (12.0, -13.0), "SO": (14.0, 0.0), "SO2": (14.0, 7.0), "Sarom": (10.0, -10.0),
    "Si": (16.0, 7.5), "P": (10.0, 5.0), "B": (12.0, 10.0), "R": (10.0, -7.0), "D": (0.0, 0.0), "metal": (20.0, -10.0),
    "CF3": (4.0, 3.0), "CX3": (12.0, -5.0),
}
ALKENE_CHAIN = (10.5, 7.0, -1.5)
ALKENE_OTHER = (-8.0, -2.0, 1.5)
RING_ALKENE = {5: -2.0, 6: -3.5}


def _degree(env: Environment, i: int) -> int:
    return max(1, min(4, len(env.heavy(i))))


def _confidence(s: Shift, keys) -> None:
    if any(k in LOW_KEYS for k in keys):
        s.worst("low")


def _kind(env: Environment, n: int, prev: int) -> str:
    if env.sp3_carbon(n):
        fluorines = sum(1 for m in env.heavy(n) if m != prev and env.element(m) == "F")
        if fluorines >= 2:
            return "CF3"
        if sum(1 for m in env.heavy(n) if m != prev and env.element(m) in HALOGENS) >= 3:
            return "CX3"
        return "C"
    key = classify(env, n, prev)
    return TO_SIMPLE.get(key, key)


def _fluorinated(env: Environment, i: int) -> Shift | None:
    fluorines = sum(1 for n in env.heavy(i) if env.element(n) == "F")
    if fluorines < 2:
        return None
    if fluorines >= 3:
        return Shift(125.0 - (1.0 if any(env.aromatic(n) for n in env.heavy(i)) else 0.0), 3.0, "medium", "CF3 carbon", "sp3")
    return Shift(116.0, 6.0, "low", "CHF2 or CF2 carbon", "sp3")


def _across_carbonyl(env: Environment, i: int, head: int, dist: dict, s: Shift) -> None:
    for m in env.heavy(head):
        if m == i or env.element(m) != "C" or m in dist or env.same_ring(i, m):
            continue
        if env.aromatic(m):
            s.add("aryl across the carbonyl", -4.0)
        elif env.sp3_carbon(m):
            far = [x for x in env.heavy(m) if x != head and env.element(x) == "C" and x not in dist]
            if far:
                s.add("gamma carbons across the carbonyl", -2.0 * len(far))


def _sp3(env: Environment, i: int) -> Shift:
    special = _fluorinated(env, i)
    if special:
        return special
    s = Shift(-2.3, 0.0, "high", "sp3 carbon: alkyl alpha, beta, gamma terms with substituent, branching and ring corrections", "sp3")
    s.terms.append(("base (methane)", -2.3))
    deg = _degree(env, i)
    dist = {i: 0}
    hetero_path = {i: False}
    queue = deque([i])
    alphas: list[tuple[str, float]] = []
    keys: list[str] = []
    while queue:
        cur = queue.popleft()
        d = dist[cur]
        if d >= 4:
            continue
        for n in env.heavy(cur):
            if n in dist:
                continue
            dist[n] = d + 1
            pos = d + 1
            via = hetero_path[cur] or (cur != i and env.element(cur) != "C")
            hetero_path[n] = via
            key = _kind(env, n, cur)
            keys.append(key)
            if key == "C":
                s.add(f"alkyl carbon {('alpha', 'beta', 'gamma', 'delta')[pos - 1]}", ALKYL[pos - 1])
                if pos == 1:
                    s.add("branching", BRANCH.get((deg, _degree(env, n)), 0.0))
                queue.append(n)
                continue
            table = SIMPLE.get(key) or SP3_GROUPS.get(key) or SP3_GROUPS["R"]
            simple = key in SIMPLE
            if pos == 1:
                alphas.append((key if not simple else env.element(n), table[0][deg - 1], env.element(n)))
                if simple:
                    s.add("branching", BRANCH.get((deg, _degree(env, n)), 0.0))
                if key in ("COR", "CHO"):
                    _across_carbonyl(env, i, n, dist, s)
            elif pos == 2 and key in RING_ACYL and env.same_ring(i, n):
                s.add(f"{key} beta in the same ring", ALKYL[1])
            elif pos == 2:
                s.add(f"{key} beta", table[1] * (0.5 if via and not simple else 1.0))
            elif pos == 3:
                s.add(f"{key} gamma", table[2])
            if simple:
                queue.append(n)
    hetero = sorted((a for a in alphas if a[2] != "C"), key=lambda t: -abs(t[1]))
    for k, (name, value, el) in enumerate(hetero):
        factor = 1.0 if k == 0 else DAMP.get(el, 0.6) ** k
        s.add(f"{name} alpha", value * factor)
    for name, value, el in alphas:
        if el == "C":
            s.add(f"{name} alpha", value * (0.75 if hetero else 1.0))
    if len(hetero) >= 2:
        s.worst("medium")
    sizes = env.ring_sizes(i)
    if sizes:
        s.add(f"{sizes[0]}-ring", RING_SP3.get(sizes[0], 0.0))
        if sizes[0] < 5:
            s.worst("medium")
    if env.atom(i).GetFormalCharge() or env.atom(i).GetNumRadicalElectrons():
        s.worst("low")
    _confidence(s, keys)
    return s


def _six_ring_base(env: Environment, i: int, ring: tuple[int, ...], s: Shift) -> None:
    s.add("benzene ring", 128.5)
    alpha_n = 0
    for j in ring:
        if env.element(j) == "C":
            continue
        kind = ring_heteroatom(env, j)
        pos = ring_distance(ring, i, j)
        terms = SIX_RING_HETERO.get(kind, SIX_RING_HETERO["X"])
        s.add(f"ring {kind} {('alpha', 'beta', 'gamma')[pos - 1]}", terms[pos - 1])
        if pos == 1 and kind == "N":
            alpha_n += 1
        if kind not in ("N",):
            s.worst("medium")
    if alpha_n >= 2:
        s.add("two ring N alpha", -13.0)


def _five_ring_base(env: Environment, i: int, ring: tuple[int, ...], s: Shift) -> None:
    heteros = [j for j in ring if env.element(j) != "C"]
    if not heteros:
        s.add("five-ring carbocycle", 120.0)
        s.worst("low")
        return
    s.add("five-ring heteroaromatic", 100.0)
    for j in heteros:
        kind = ring_heteroatom(env, j)
        pos = ring_distance(ring, i, j)
        terms = FIVE_RING_HETERO.get(kind, FIVE_RING_HETERO["X"])
        s.add(f"ring {kind} {('alpha', 'beta')[pos - 1]}", terms[pos - 1])
    s.worst("medium")
    if len(heteros) >= 3:
        s.worst("low")


def _exocyclic_oxo(env: Environment, i: int) -> Shift | None:
    oxo = [n for n, o in env.multiple(i) if env.element(n) in ("O", "S") and not env.aromatic(n)]
    if not oxo:
        return None
    ring_n = sum(1 for n in env.heavy(i) if env.element(n) == "N" and env.aromatic(n))
    ring_o = sum(1 for n in env.heavy(i) if env.element(n) == "O" and env.aromatic(n))
    if ring_n + ring_o >= 2:
        value, rule = 151.5, "aromatic urea-like carbonyl (two ring heteroatoms)"
    elif ring_n + ring_o == 1:
        value, rule = 160.0, "aromatic lactam or lactone carbonyl"
    else:
        value, rule = 180.0, "aromatic ring carbonyl (quinone-like)"
    s = Shift(value, 0.0, "medium" if ring_n + ring_o else "low", rule, "carbonyl")
    s.terms.append((rule, value))
    return s


def _benzylic(env: Environment, k: int, ring_atom: int) -> tuple[float, ...]:
    rest = [m for m in env.heavy(k) if m != ring_atom]
    terms = list(AROMATIC[("CH3", "CH2R", "CHR2", "CR3")[min(len(rest), 3)]])
    for m in rest:
        el = env.element(m)
        if el in HALOGENS:
            mod = BENZYLIC["halogen"]
        elif el in ("O", "N", "S"):
            mod = BENZYLIC[el]
        elif el == "C" and (is_acyl(env, m) or any(o == 3 for _, o in env.multiple(m))):
            mod = BENZYLIC["acyl"]
        elif el == "C" and env.aromatic(m):
            mod = BENZYLIC["aryl"]
        else:
            continue
        terms = [t + d for t, d in zip(terms, mod)]
    return tuple(terms)


def _aromatic(env: Environment, i: int) -> Shift:
    special = _exocyclic_oxo(env, i)
    if special:
        return special
    ring = env.primary_ring(i)
    s = Shift(0.0, 0.0, "high", "aromatic carbon: ring base with substituent terms", "aromatic")
    if ring is None:
        s.add("aromatic carbon outside a ring", 128.5)
        s.worst("low")
        return s
    if len(ring) == 6:
        _six_ring_base(env, i, ring, s)
    elif len(ring) == 5:
        _five_ring_base(env, i, ring, s)
    else:
        s.add("aromatic ring", 128.5)
        s.worst("low")
    ring_set = set(ring)
    count = 0
    keys = []
    for j in ring:
        pos = ring_distance(ring, i, j)
        if len(ring) == 5 and pos > 2:
            continue
        for k in env.heavy(j):
            if k in ring_set:
                continue
            fused = env.same_ring(j, k) is not None
            if env.order(j, k) == 2 and env.element(k) in ("O", "S"):
                key = "oxo"
            elif fused and env.element(k) == "C":
                key = "fused"
            else:
                key = classify(env, k, j)
            keys.append(key)
            terms = AROMATIC.get(key, AROMATIC["R"])
            if key in ("CH3", "CH2R", "CHR2", "CR3", "CH2X"):
                terms = _benzylic(env, k, j)
            if pos > 3:
                continue
            s.add(f"{key} {('ipso', 'ortho', 'meta', 'para')[pos]}", terms[pos])
            count += 1
            if fused:
                s.worst("medium")
    if count >= 4:
        s.worst("medium")
    _confidence(s, keys)
    return s


def _chain(env: Environment, start: int, avoid: set[int], limit: int = 3) -> list[tuple[int, int]]:
    out = []
    seen = set(avoid) | {start}
    frontier = [start]
    for d in range(2, limit + 1):
        nxt = []
        for cur in frontier:
            for n in env.heavy(cur):
                if n in seen:
                    continue
                seen.add(n)
                out.append((n, d))
                if env.sp3_carbon(n):
                    nxt.append(n)
        frontier = nxt
    return out


def _alkene(env: Environment, i: int, p: int) -> Shift:
    s = Shift(123.3, 0.0, "high", "alkene carbon: ethylene base with same-side and far-side substituent terms", "alkene")
    s.terms.append(("base (ethylene)", 123.3))
    keys = []
    for side, centre, other, chain_terms in (("same", i, p, ALKENE_CHAIN), ("far", p, i, ALKENE_OTHER)):
        for n in env.heavy(centre):
            if n == other:
                continue
            key = classify(env, n, centre)
            keys.append(key)
            if env.sp3_carbon(n) and key not in ("CF3", "CX3"):
                s.add(f"{side} alkyl alpha", chain_terms[0])
                for m, d in _chain(env, n, {i, p}):
                    if env.sp3_carbon(m):
                        s.add(f"{side} alkyl {'beta' if d == 2 else 'gamma'}", chain_terms[d - 1])
                    elif d == 2:
                        s.add(f"{side} {classify(env, m, n)} beta", 2.5 if side == "same" else -1.0)
                continue
            terms = ALKENE.get(key, ALKENE["R"])
            s.add(f"{side} {key}", terms[0] if side == "same" else terms[1])
    ring = env.same_ring(i, p)
    if ring:
        s.add(f"{len(ring)}-ring alkene", RING_ALKENE.get(len(ring), -1.0))
    if len(keys) >= 3:
        s.worst("medium")
    _confidence(s, keys)
    if any(k not in ("CH3", "CH2R", "CHR2", "CR3", "CH2X", "Ar", "vinyl", "COOR", "COR", "CHO", "COOH", "CN", "OR", "OCOR", "Cl") for k in keys):
        s.worst("medium")
    return s


def _beta_carbons(env: Environment, c: int, neighbour: int) -> float:
    return sum(1.0 if env.sp3_carbon(m) else 0.2 for m in env.heavy(neighbour) if m != c and env.element(m) == "C")


def _carbonyl(env: Environment, i: int) -> Shift:
    rest = [n for n in env.heavy(i) if not (env.element(n) in ("O", "S") and env.order(i, n) == 2)]
    s = Shift(0.0, 0.0, "high", "", "carbonyl")
    o_single = [n for n in rest if env.element(n) == "O"]
    n_single = [n for n in rest if env.element(n) == "N"]
    halos = [n for n in rest if env.element(n) in HALOGENS]
    carbons = [n for n in rest if env.element(n) == "C"]
    others = [n for n in rest if n not in o_single + n_single + halos + carbons]

    def side(base: float, aryl: float, vinyl: float, branch: float, h: float | None = None) -> None:
        s.add("class base", base)
        if h is not None and env.h_count[i] >= 1 and not carbons:
            s.add("formyl (H on the carbonyl)", h)
        for c in carbons:
            if env.aromatic(c):
                s.add("aryl on the carbonyl", aryl)
                aryl = -1.5
            elif env.multiple(c):
                s.add("alkenyl or alkynyl on the carbonyl", vinyl)
            elif env.sp3_carbon(c):
                s.add("alpha branching", branch * min(_beta_carbons(env, i, c), 2) + (branch * 0.5 if _beta_carbons(env, i, c) >= 3 else 0.0))
                hetero = sum(1 for m in env.heavy(c) if m != i and env.element(m) in ("O", "N", "Cl", "Br", "F", "S"))
                if hetero:
                    s.add("heteroatom on the alpha carbon", -4.0 * hetero)
                acyl = sum(1 for m in env.heavy(c) if m != i and (is_acyl(env, m) or any(o == 3 for _, o in env.multiple(m))))
                if acyl:
                    s.add("1,3-dicarbonyl", -4.5 * acyl)

    if len(o_single) >= 2:
        s.rule = "carbonate"
        s.add("class base", 155.5)
    elif o_single and n_single:
        s.rule = "carbamate"
        s.add("class base", 156.5)
    elif len(n_single) >= 2:
        s.rule = "urea"
        s.add("class base", 158.5)
    elif o_single:
        o = o_single[0]
        partner = [m for m in env.heavy(o) if m != i]
        if env.atom(o).GetFormalCharge() < 0:
            s.rule = "carboxylate"
            side(180.0, -5.0, -6.0, 2.5, -10.0)
        elif env.h_count[o] >= 1:
            s.rule = "carboxylic acid"
            side(177.5, -5.0, -6.0, 2.8, -11.0)
        elif partner and is_acyl(env, partner[0]):
            s.rule = "anhydride"
            side(167.0, -4.5, -5.0, 2.5, -7.0)
        else:
            s.rule = "ester"
            side(171.0, -4.0, -4.5, 3.0, -10.0)
            if partner and env.aromatic(partner[0]):
                s.add("aryl ester oxygen", -1.5)
            elif partner and env.multiple(partner[0]):
                s.add("vinyl ester oxygen", -3.0)
    elif n_single:
        s.rule = "amide"
        side(171.0, -2.0, -5.0, 2.5, -8.5)
        nitrogen = n_single[0]
        if any(env.aromatic(m) for m in env.heavy(nitrogen) if m != i):
            s.add("N-aryl amide", -2.5)
    elif halos:
        s.rule = "acyl halide"
        side(170.0, -2.0, -4.0, 2.0)
        s.worst("medium")
    elif env.h_count[i] >= 1:
        s.rule = "aldehyde"
        side(200.5, -8.0, -7.0, 2.2)
        if env.h_count[i] >= 2:
            s.add("formaldehyde", -6.0)
            s.worst("low")
    elif len(carbons) >= 2:
        s.rule = "ketone"
        side(206.7, -8.6, -8.0, 2.6)
    else:
        s.rule = "carbonyl with an unusual substituent"
        s.add("class base", 190.0)
        s.worst("low")
    if others:
        s.worst("low")
    ring = next((r for r in sorted(env.rings, key=len) if i in r), None)
    if ring:
        s.add(f"{len(ring)}-ring carbonyl", {3: -10.0, 4: 2.0, 5: 7.5, 7: 3.0}.get(len(ring), 0.0))
        if len(ring) < 5:
            s.worst("medium")
    if any(env.element(n) == "S" and env.order(i, n) == 2 for n in env.heavy(i)):
        s.add("thiocarbonyl", 30.0)
        s.worst("low")
    s.rule = f"{s.rule} carbon"
    return s


def _nitrile(env: Environment, i: int) -> Shift:
    s = Shift(117.5, 0.0, "high", "nitrile carbon", "nitrile")
    s.terms.append(("base (alkyl nitrile)", 117.5))
    for n in env.heavy(i):
        if env.element(n) == "N" and env.order(i, n) == 3:
            continue
        if env.aromatic(n):
            s.add("aryl nitrile", 1.2)
        elif env.multiple(n):
            s.add("conjugated nitrile", 0.0)
        elif env.sp3_carbon(n):
            s.add("alpha branching", 2.8 * min(_beta_carbons(env, i, n), 2))
        else:
            s.worst("medium")
    return s


def _alkyne(env: Environment, i: int, p: int) -> Shift:
    s = Shift(71.9, 0.0, "medium", "alkyne carbon: ethyne base with same-side and far-side terms", "alkyne")
    s.terms.append(("base (ethyne)", 71.9))
    for side, centre, other in (("same", i, p), ("far", p, i)):
        for n in env.heavy(centre):
            if n == other:
                continue
            if env.sp3_carbon(n):
                if side == "same":
                    s.add("same alkyl", 7.5 + 5.0 * min(_beta_carbons(env, centre, n), 1))
                else:
                    s.add("far alkyl", -4.0)
            elif env.aromatic(n):
                s.add(f"{side} aryl", 12.0 if side == "same" else 5.5)
            else:
                key = classify(env, n, centre)
                s.add(f"{side} {key}", 5.0 if side == "same" else 3.0)
                s.worst("low")
    return s


def _imine(env: Environment, i: int, n: int) -> Shift:
    s = Shift(0.0, 0.0, "low", "imine carbon", "imine")
    beyond = [m for m in env.heavy(n) if m != i]
    if any(env.element(m) == "O" for m in beyond):
        s.add("oxime", 152.0)
    elif any(env.element(m) == "N" for m in beyond):
        s.add("hydrazone", 145.0)
    else:
        s.add("imine", 160.0 if env.h_count[i] else 168.0)
    if sum(1 for m in env.heavy(i) if env.element(m) == "N" and m != n) >= 1:
        s.add("amidine or guanidine", -5.0)
        s.rule = "amidine carbon"
    return s


def shift(env: Environment, i: int) -> Shift:
    if env.aromatic(i):
        s = _aromatic(env, i)
    elif env.sp3(i):
        s = _sp3(env, i)
    else:
        mult = env.multiple(i)
        triple = [n for n, o in mult if o == 3]
        doubles = [n for n, o in mult if o == 2]
        if triple:
            s = _nitrile(env, i) if env.element(triple[0]) == "N" else _alkyne(env, i, triple[0])
        elif len(doubles) >= 2:
            s = Shift(205.0 if all(env.element(n) == "C" for n in doubles) else 125.0, 0.0, "low", "cumulated carbon (allene, ketene, isocyanate)", "other")
        elif doubles and env.element(doubles[0]) in ("O", "S"):
            s = _carbonyl(env, i)
        elif doubles and env.element(doubles[0]) == "N":
            s = _imine(env, i, doubles[0])
        elif doubles and env.element(doubles[0]) == "C":
            s = _alkene(env, i, doubles[0])
        else:
            s = Shift(120.0, 0.0, "low", "unusual carbon", "other")
    if env.atom(i).GetFormalCharge():
        s.worst("low")
    s.value = round(s.value, 1)
    s.uncertainty = UNCERTAINTY[s.confidence]
    return s


class IncrementCarbon:
    name = "increments"
    version = ""
    nuclei = ("13C",)
    description = "FormChem's own 13C increment rules"

    def predict(self, env: Environment, nucleus: str) -> dict[int, Shift]:
        return {i: shift(env, i) for i in range(env.mol.GetNumAtoms()) if env.element(i) == "C"}

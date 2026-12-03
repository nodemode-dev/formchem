from app.services.nmr.base import Shift
from app.services.nmr.environment import Environment, redraw, ring_distance, ring_heteroatom
from app.services.nmr.groups import classify, is_acyl

UNCERTAINTY = {"high": 0.15, "medium": 0.3, "low": 0.6}
LOW_KEYS = {"R", "metal", "B", "P", "Si", "Se", "Sn", "Ge", "NX", "N=", "N+", "O-", "O+", "CS", "C=N", "COX", "COO-", "CX3", "D", "Sarom"}
ALKYL = ("CH3", "CH2R", "CHR2", "CR3", "CH2X")

SP3_BASE = {4: 0.23, 3: 0.90, 2: 1.30, 1: 1.50}
SP3_ALPHA = {
    "Ar": (1.45, 1.35, 1.40), "vinyl": (0.80, 0.75, 0.75), "alkyne": (0.90, 0.85, 0.90), "CN": (1.10, 1.05, 1.10),
    "CHO": (1.30, 1.15, 1.00), "COR": (1.25, 1.15, 1.10), "COOH": (1.20, 1.05, 1.05), "COOR": (1.15, 1.00, 1.00),
    "CONR": (1.10, 0.95, 0.95), "COX": (1.75, 1.60, 1.50), "COO-": (1.00, 0.90, 0.90), "CS": (1.60, 1.50, 1.40), "C=N": (1.00, 1.00, 1.00),
    "OH": (2.50, 2.40, 2.45), "OR": (2.40, 2.20, 2.10), "OAr": (2.90, 2.75, 3.00), "OVinyl": (2.60, 2.50, 2.50), "OCOR": (2.75, 2.80, 3.45),
    "O-": (2.30, 2.20, 2.20), "O+": (3.00, 3.00, 3.00),
    "NH2": (1.55, 1.45, 1.40), "NHR": (1.50, 1.35, 1.35), "NR2": (1.30, 1.25, 1.25), "NAr": (1.95, 1.85, 2.10), "NCO": (2.00, 2.00, 2.40),
    "Narom": (2.75, 2.75, 3.00), "NO2": (3.40, 3.10, 3.10), "N+": (2.30, 2.10, 2.00), "N=": (2.40, 2.20, 2.00), "NX": (1.70, 1.70, 1.70),
    "F": (3.35, 3.20, 3.30), "Cl": (2.15, 2.25, 2.55), "Br": (1.80, 2.10, 2.70), "I": (1.25, 1.90, 2.75),
    "SH": (1.20, 1.25, 1.40), "SR": (1.20, 1.20, 1.30), "SO": (1.70, 1.40, 1.40), "SO2": (2.10, 1.70, 1.60), "Sarom": (1.60, 1.60, 1.60),
    "CF3": (0.70, 0.90, 1.00), "CX3": (1.80, 1.80, 1.80), "Si": (-0.90, -0.80, -0.70), "P": (0.60, 0.60, 0.60), "B": (-0.50, -0.50, -0.50),
    "R": (0.00, 0.00, 0.00), "metal": (-1.00, -1.00, -1.00), "D": (0.00, 0.00, 0.00),
}
SP3_BETA = {
    "Ar": 0.30, "vinyl": 0.15, "alkyne": 0.25, "CN": 0.40, "CHO": 0.20, "COR": 0.15, "COOH": 0.25, "COOR": 0.25, "CONR": 0.20, "COX": 0.40,
    "OH": 0.30, "OR": 0.25, "OAr": 0.45, "OCOR": 0.35, "OVinyl": 0.30, "NH2": 0.15, "NHR": 0.15, "NR2": 0.10, "NAr": 0.30, "NCO": 0.25,
    "Narom": 0.50, "NO2": 0.60, "N+": 0.40, "F": 0.40, "Cl": 0.55, "Br": 0.75, "I": 0.95, "SH": 0.40, "SR": 0.35, "SO": 0.40, "SO2": 0.45,
    "CF3": 0.25,
}
RING_SP3 = {3: -1.10, 4: 0.65, 5: 0.20, 6: 0.13}
ALPHA_DAMP = (1.0, 0.8, 0.45)

ALKENE = {
    "alkyl": (0.45, -0.22, -0.28), "CH2X": (0.65, 0.00, -0.05), "CF3": (0.65, 0.40, 0.55), "CX3": (0.70, 0.20, 0.10),
    "Ar": (1.35, 0.37, -0.10), "vinyl": (1.00, -0.09, -0.23), "alkyne": (0.45, 0.35, 0.55), "CN": (0.27, 0.75, 0.55),
    "CHO": (1.02, 0.95, 1.17), "COR": (1.10, 1.12, 0.87), "COOH": (0.97, 1.41, 0.71), "COOR": (0.80, 1.18, 0.55),
    "CONR": (1.37, 0.98, 0.46), "COX": (1.10, 1.40, 1.00), "COO-": (0.80, 0.40, 0.20), "C=N": (1.00, 0.80, 0.60), "CS": (1.10, 1.10, 0.90),
    "OH": (1.20, -1.10, -1.25), "OR": (1.22, -1.07, -1.21), "OAr": (1.25, -0.90, -0.70), "OCOR": (2.11, -0.35, -0.64), "OVinyl": (1.20, -1.00, -1.10),
    "O-": (1.00, -1.50, -1.50), "NH2": (0.80, -1.26, -1.21), "NHR": (0.80, -1.26, -1.21), "NR2": (0.80, -1.26, -1.21), "NAr": (0.90, -1.00, -1.00),
    "NCO": (2.08, -0.57, -0.72), "Narom": (1.65, -0.40, -0.75), "NO2": (1.87, 1.32, 0.62), "N+": (1.50, 0.50, 0.50), "N=": (1.00, -0.50, -0.50),
    "NX": (1.00, -0.50, -0.50), "F": (1.54, -0.40, -1.02), "Cl": (1.08, 0.18, 0.13), "Br": (1.07, 0.45, 0.55), "I": (1.14, 0.81, 0.88),
    "SH": (1.00, -0.20, -0.10), "SR": (1.11, -0.29, -0.13), "SO": (1.27, 0.67, 0.41), "SO2": (1.55, 1.16, 0.93), "Sarom": (1.10, 0.00, 0.00),
    "Si": (0.90, 0.90, 0.60), "P": (0.70, 0.50, 0.40), "B": (1.00, 0.90, 0.70), "R": (0.45, -0.22, -0.28), "metal": (1.00, 0.00, 0.00), "D": (0.0, 0.0, 0.0),
}
RING_ALKENE = {5: 0.30, 6: 0.25}

AROMATIC = {
    "CH3": (-0.20, -0.10, -0.20), "CH2R": (-0.15, -0.05, -0.20), "CHR2": (-0.15, -0.05, -0.20), "CR3": (0.00, -0.10, -0.25),
    "CH2X": (-0.05, -0.05, -0.05), "CF3": (0.30, 0.15, 0.20), "CX3": (0.60, 0.10, 0.10), "Ar": (0.35, 0.15, 0.05), "vinyl": (0.05, -0.05, -0.10),
    "alkyne": (0.15, -0.05, -0.05), "CN": (0.35, 0.20, 0.30), "CHO": (0.55, 0.20, 0.30), "COR": (0.60, 0.10, 0.20), "COOH": (0.85, 0.15, 0.25),
    "COOR": (0.70, 0.10, 0.20), "CONR": (0.50, 0.10, 0.15), "COX": (0.85, 0.20, 0.35), "COO-": (0.60, 0.00, 0.05), "C=N": (0.45, 0.10, 0.10),
    "CS": (0.60, 0.10, 0.20),
    "OH": (-0.55, -0.10, -0.45), "OR": (-0.45, -0.05, -0.40), "OAr": (-0.30, -0.05, -0.25), "OCOR": (-0.25, 0.05, -0.15),
    "OVinyl": (-0.30, -0.05, -0.25), "O-": (-0.80, -0.30, -0.90), "O+": (0.30, 0.10, 0.10),
    "NH2": (-0.75, -0.25, -0.65), "NHR": (-0.80, -0.20, -0.70), "NR2": (-0.65, -0.20, -0.65), "NAr": (-0.25, -0.05, -0.35),
    "NCO": (0.15, -0.05, -0.25), "Narom": (0.10, 0.10, -0.05), "NO2": (0.95, 0.25, 0.40), "N+": (0.60, 0.30, 0.40), "N=": (-0.10, 0.05, -0.05),
    "NX": (-0.50, -0.10, -0.40),
    "F": (-0.25, 0.00, -0.20), "Cl": (0.05, 0.00, -0.10), "Br": (0.20, -0.10, -0.05), "I": (0.40, -0.20, 0.00),
    "SH": (-0.10, -0.15, -0.20), "SR": (-0.10, -0.10, -0.25), "SO": (0.35, 0.20, 0.20), "SO2": (0.60, 0.25, 0.30), "Sarom": (0.10, 0.00, 0.00),
    "Si": (0.20, 0.00, 0.00), "P": (0.30, 0.10, 0.10), "B": (0.50, 0.00, 0.10), "R": (0.00, 0.00, 0.00), "metal": (0.30, 0.00, 0.00), "D": (0.0, 0.0, 0.0),
    "oxo": (-0.60, 0.00, 0.00), "fused": (0.45, 0.10, 0.07),
}
SIX_RING_HETERO = {"N": (1.30, -0.05, 0.35), "N+": (1.50, 0.70, 1.10), "NH": (0.10, -0.90, 0.00), "O+": (2.00, 1.00, 1.50),
                   "O": (0.50, -0.50, 0.00), "S": (0.50, 0.00, 0.00), "X": (0.30, 0.00, 0.00)}
FIVE_RING_HETERO = {"NH": (0.70, 0.20), "N": (1.00, 0.30), "N+": (1.30, 0.60), "O": (1.42, 0.38), "S": (1.31, 1.10), "O+": (1.50, 0.50), "X": (1.00, 0.50)}


def _shift(value: float, confidence: str, rule: str, cls: str) -> Shift:
    s = Shift(0.0, 0.0, confidence, rule, cls)
    s.add(rule.split(":")[0], value)
    return s


def _finish(s: Shift, keys=()) -> Shift:
    if any(k in LOW_KEYS for k in keys):
        s.worst("low")
    s.value = round(s.value, 2)
    if not s.uncertainty:
        s.uncertainty = UNCERTAINTY[s.confidence]
    return s


def _carbonyl_aryl(env: Environment, head: int, parent: int) -> bool:
    return any(env.aromatic(m) for m in env.heavy(head) if m != parent)


def _sp3(env: Environment, i: int) -> Shift:
    n_h = env.h_count[i]
    s = Shift(0.0, 0.0, "high", "sp3 CH: base by hydrogen count with alpha and beta substituent terms", "sp3")
    s.add(f"base CH{n_h if n_h > 1 else ''}", SP3_BASE.get(n_h, 1.5))
    col = {3: 0, 2: 1, 1: 2}.get(n_h, 0)
    alphas: list[tuple[str, float]] = []
    betas: list[tuple[str, float]] = []
    keys = []
    for n in env.heavy(i):
        key = classify(env, n, i)
        keys.append(key)
        if key in ALKYL[:4]:
            for m in env.heavy(n):
                if m == i:
                    continue
                k2 = "C" if env.sp3_carbon(m) and classify(env, m, n) in ALKYL else classify(env, m, n)
                if k2 != "C":
                    betas.append((k2, SP3_BETA.get(k2, 0.2)))
            continue
        if key == "CH2X":
            for m in env.heavy(n):
                if m != i and not env.sp3_carbon(m):
                    k2 = classify(env, m, n)
                    betas.append((k2, SP3_BETA.get(k2, 0.2)))
            continue
        value = SP3_ALPHA.get(key, SP3_ALPHA["R"])[col]
        if key == "COR" and _carbonyl_aryl(env, n, i):
            value += 0.40
        if key == "OCOR":
            acyl = [m for m in env.heavy(n) if m != i and is_acyl(env, m)]
            if acyl and _carbonyl_aryl(env, acyl[0], n):
                value += 0.25
        if key == "COOR":
            ester_o = [m for m in env.heavy(n) if m != i and env.element(m) == "O" and env.order(n, m) == 1]
            if ester_o and any(env.aromatic(x) for x in env.heavy(ester_o[0]) if x != n):
                value += 0.25
        alphas.append((key, value))
    alphas.sort(key=lambda t: -t[1])
    for k, (key, value) in enumerate(alphas):
        s.add(f"{key} alpha", value * ALPHA_DAMP[min(k, len(ALPHA_DAMP) - 1)])
    for k, (key, value) in enumerate(sorted(betas, key=lambda t: -t[1])):
        s.add(f"{key} beta", value * (1.0 if k == 0 else 0.8))
    if alphas:
        s.cls = "sp3 next to a group"
    if len(alphas) >= 2:
        s.worst("medium")
    sizes = env.ring_sizes(i)
    if sizes:
        s.add(f"{sizes[0]}-ring", RING_SP3.get(sizes[0], 0.1))
        if sizes[0] < 5:
            s.worst("medium")
    if n_h == 2 and env.centres and len(set(env.ranks[n] for n in env.heavy(i))) == len(env.heavy(i)) == 2:
        s.worst("medium")
    return _finish(s, keys)


def _side(p0, p1, q) -> float:
    return (p1[0] - p0[0]) * (q[1] - p0[1]) - (p1[1] - p0[1]) * (q[0] - p0[0])


def _alkene_terms(env: Environment, n: int, centre: int) -> tuple[str, tuple[float, float, float]]:
    key = classify(env, n, centre)
    if key in ("CH3", "CH2R", "CHR2", "CR3"):
        return key, ALKENE["alkyl"]
    return key, ALKENE.get(key, ALKENE["R"])


def _alkene(env: Environment, i: int, p: int, coords) -> list[Shift]:
    own = [n for n in env.heavy(i) if n != p]
    far = [n for n in env.heavy(p) if n != i]
    base = Shift(0.0, 0.0, "high", "alkene CH: ethylene base with geminal, cis and trans terms", "alkene")
    base.add("base (ethylene)", 5.25)
    keys = []
    for n in own:
        key, terms = _alkene_terms(env, n, i)
        keys.append(key)
        base.add(f"geminal {key}", terms[0])
    ci, cp = coords[i], coords[p]
    sides = {n: _side(ci, cp, coords[n]) for n in own + far}
    if any(abs(v) < 1e-3 for v in sides.values()):
        return []
    if own:
        h_sides = [-1.0 if sides[own[0]] > 0 else 1.0]
    else:
        h_sides = [1.0, -1.0][: env.h_count[i]]
    out = []
    for hs in h_sides:
        s = Shift(base.value, 0.0, base.confidence, base.rule, base.cls, list(base.terms))
        s.side = int(hs) if i < p else -int(hs)
        for n in far:
            key, terms = _alkene_terms(env, n, p)
            keys.append(key)
            if (sides[n] > 0) == (hs > 0):
                s.add(f"cis {key}", terms[1])
            else:
                s.add(f"trans {key}", terms[2])
        ring = env.same_ring(i, p)
        if ring:
            s.add(f"{len(ring)}-ring alkene", RING_ALKENE.get(len(ring), 0.1))
        out.append(_finish(s, keys))
    return out


def _alkene_any(env: Environment, i: int, p: int) -> list[Shift]:
    found = _alkene(env, i, p, env.coords)
    if found:
        return found
    found = _alkene(env, i, p, redraw(env))
    if found:
        for s in found:
            s.worst("medium")
        return found
    s = Shift(0.0, 0.0, "medium", "alkene CH: ethylene base, cis and trans averaged (geometry not drawn)", "alkene")
    s.add("base (ethylene)", 5.25)
    keys = []
    for centre, other, col in ((i, p, None), (p, i, "far")):
        for n in env.heavy(centre):
            if n == other:
                continue
            key, terms = _alkene_terms(env, n, centre)
            keys.append(key)
            s.add(f"{'geminal' if col is None else 'cis or trans'} {key}", terms[0] if col is None else (terms[1] + terms[2]) / 2)
    return [_finish(s, keys)]


def _aromatic(env: Environment, i: int) -> Shift:
    ring = env.primary_ring(i)
    s = Shift(0.0, 0.0, "high", "aromatic CH: ring base with ortho, meta and para substituent terms", "aromatic")
    if ring is None:
        s.add("aromatic CH outside a ring", 7.3)
        s.worst("low")
        return _finish(s)
    if len(ring) == 6:
        s.add("benzene ring", 7.30)
        alpha_n = 0
        for j in ring:
            if env.element(j) == "C":
                continue
            kind = ring_heteroatom(env, j)
            pos = ring_distance(ring, i, j)
            s.add(f"ring {kind} {('alpha', 'beta', 'gamma')[pos - 1]}", SIX_RING_HETERO.get(kind, SIX_RING_HETERO["X"])[pos - 1])
            alpha_n += 1 if (pos == 1 and kind == "N") else 0
            if kind != "N":
                s.worst("medium")
        if alpha_n >= 2:
            s.add("two ring N alpha", -0.6)
    elif len(ring) == 5:
        heteros = [j for j in ring if env.element(j) != "C"]
        s.add("five-ring base", 6.0 if heteros else 6.8)
        for j in heteros:
            kind = ring_heteroatom(env, j)
            pos = ring_distance(ring, i, j)
            s.add(f"ring {kind} {('alpha', 'beta')[pos - 1]}", FIVE_RING_HETERO.get(kind, FIVE_RING_HETERO["X"])[pos - 1])
        s.worst("medium" if heteros else "low")
    else:
        s.add("aromatic ring", 7.3)
        s.worst("low")
    ring_set = set(ring)
    keys = []
    count = 0
    for j in ring:
        pos = ring_distance(ring, i, j)
        if pos == 0 or (len(ring) == 5 and pos > 2):
            continue
        for k in env.heavy(j):
            if k in ring_set:
                continue
            if env.order(j, k) == 2 and env.element(k) in ("O", "S"):
                key = "oxo"
            elif env.same_ring(j, k) is not None and env.element(k) == "C":
                key = "fused"
            else:
                key = classify(env, k, j)
            keys.append(key)
            s.add(f"{key} {('ortho', 'meta', 'para')[pos - 1]}", AROMATIC.get(key, AROMATIC["R"])[pos - 1])
            count += 1
            if key in ("fused", "oxo"):
                s.worst("medium")
    if count >= 4:
        s.worst("medium")
    return _finish(s, keys)


def _aldehyde(env: Environment, i: int) -> Shift:
    rest = [n for n in env.heavy(i) if not (env.element(n) in ("O", "S") and env.order(i, n) == 2)]
    if any(env.element(n) == "O" for n in rest):
        return _finish(_shift(8.05, "medium", "formate CH", "aldehyde"))
    if any(env.element(n) == "N" for n in rest):
        return _finish(_shift(8.05, "medium", "formamide CH", "aldehyde"))
    if any(env.aromatic(n) for n in rest):
        return _finish(_shift(9.98, "high", "aryl aldehyde CH", "aldehyde"))
    if any(env.multiple(n) for n in rest):
        return _finish(_shift(9.55, "high", "conjugated aldehyde CH", "aldehyde"))
    if not rest:
        return _finish(_shift(9.6, "low", "formaldehyde", "aldehyde"))
    return _finish(_shift(9.75, "high", "alkyl aldehyde CH", "aldehyde"))


def _alkyne(env: Environment, i: int, p: int) -> Shift:
    far = [n for n in env.heavy(p) if n != i]
    if any(env.aromatic(n) for n in far):
        return _finish(_shift(3.05, "high", "aryl alkyne CH", "alkyne"))
    if any(env.multiple(n) for n in far):
        return _finish(_shift(2.90, "medium", "conjugated alkyne CH", "alkyne"))
    if any(not env.sp3_carbon(n) for n in far):
        return _finish(_shift(2.40, "low", "alkyne CH next to a heteroatom", "alkyne"))
    return _finish(_shift(1.93 if far else 1.80, "high", "alkyl alkyne CH", "alkyne"))


EXCHANGE = {
    "acid": (11.5, (10.0, 13.0), "carboxylic acid OH"),
    "phenol": (5.5, (4.0, 8.0), "phenol OH"),
    "enol": (12.0, (10.0, 16.0), "enol OH"),
    "oxime": (9.0, (8.0, 11.0), "oxime OH"),
    "alcohol": (2.0, (0.5, 5.0), "alcohol OH"),
    "aryl amine": (3.6, (3.0, 5.0), "aryl amine NH"),
    "amine": (1.3, (0.5, 3.0), "amine NH"),
    "amide": (6.0, (5.0, 8.0), "amide NH"),
    "anilide": (7.6, (7.0, 10.0), "aryl amide NH"),
    "imide": (9.0, (8.0, 11.0), "imide NH"),
    "sulfonamide": (5.0, (4.5, 7.5), "sulfonamide NH"),
    "aromatic NH": (8.1, (7.5, 11.5), "aromatic NH (pyrrole, indole)"),
    "azole NH": (11.0, (9.0, 13.5), "azole NH (imidazole, pyrazole)"),
    "lactam NH": (11.0, (9.0, 12.5), "ring amide NH (pyridone, uracil)"),
    "ammonium": (7.5, (6.0, 9.0), "ammonium NH"),
    "thiol": (1.4, (1.0, 2.0), "thiol SH"),
    "aryl thiol": (3.4, (3.0, 4.0), "aryl thiol SH"),
    "water": (1.6, (1.0, 5.0), "water"),
    "other": (3.0, (0.5, 10.0), "exchangeable H"),
}


def _exchange_kind(env: Environment, i: int) -> str:
    el = env.element(i)
    nbrs = env.heavy(i)
    if el == "O":
        if not nbrs:
            return "water"
        n = nbrs[0]
        if is_acyl(env, n):
            return "acid"
        if env.aromatic(n):
            return "phenol"
        if env.element(n) == "N":
            return "oxime" if env.multiple(n) else "other"
        if env.multiple(n):
            return "enol"
        return "alcohol" if env.element(n) == "C" else "other"
    if el == "N":
        if env.atom(i).GetFormalCharge() > 0:
            return "ammonium"
        if env.aromatic(i):
            ring = env.primary_ring(i)
            if ring and len(ring) == 6:
                return "lactam NH"
            others = [j for j in (ring or ()) if j != i and env.element(j) != "C"]
            return "azole NH" if others else "aromatic NH"
        acyls = [n for n in nbrs if is_acyl(env, n)]
        if len(acyls) >= 2:
            return "imide"
        if acyls:
            return "anilide" if any(env.aromatic(n) for n in nbrs) else "amide"
        if any(env.element(n) == "S" and any(env.element(m) == "O" and o == 2 for m, o in env.multiple(n)) for n in nbrs):
            return "sulfonamide"
        if any(env.aromatic(n) for n in nbrs):
            return "aryl amine"
        return "amine"
    if el == "S":
        return "aryl thiol" if any(env.aromatic(n) for n in nbrs) else "thiol"
    return "other"


def _exchangeable(env: Environment, i: int) -> Shift:
    kind = _exchange_kind(env, i)
    value, rng, rule = EXCHANGE[kind]
    s = _shift(value, "low", f"{rule}: exchangeable, broad; the shift depends on solvent, concentration and temperature", "exchangeable")
    s.exchangeable = True
    s.range = rng
    s.uncertainty = round((rng[1] - rng[0]) / 2, 2)
    return _finish(s)


def _other(env: Environment, i: int) -> Shift:
    el = env.element(i)
    value = {"Si": 4.0, "P": 7.0, "B": 2.0, "Sn": 5.0, "Ge": 4.5}.get(el, 0.0)
    return _finish(_shift(value, "low", f"{el}-H", "other"))


def shifts(env: Environment, i: int) -> list[Shift]:
    el = env.element(i)
    if env.h_count[i] == 0:
        return []
    if el in ("O", "N", "S", "Se"):
        return [_exchangeable(env, i)]
    if el != "C":
        return [_other(env, i)]
    if env.aromatic(i):
        return [_aromatic(env, i)]
    if env.sp3(i):
        return [_sp3(env, i)]
    mult = env.multiple(i)
    triple = [n for n, o in mult if o == 3]
    doubles = [n for n, o in mult if o == 2]
    if triple:
        return [_alkyne(env, i, triple[0])]
    if doubles and env.element(doubles[0]) in ("O", "S"):
        return [_aldehyde(env, i)]
    if doubles and env.element(doubles[0]) == "N":
        return [_finish(_shift(8.2, "medium", "imine CH", "imine"))]
    if len(doubles) == 1 and env.element(doubles[0]) == "C":
        return _alkene_any(env, i, doubles[0])
    return [_finish(_shift(4.6, "low", "cumulated CH (allene)", "other"))]


class IncrementProton:
    name = "increments"
    version = ""
    nuclei = ("1H",)
    description = "FormChem's own 1H increment rules"

    def predict(self, env: Environment, nucleus: str) -> dict[tuple[int, int], Shift]:
        out = {}
        for i in range(env.mol.GetNumAtoms()):
            for part, s in enumerate(shifts(env, i)):
                out[(i, part)] = s
        return out

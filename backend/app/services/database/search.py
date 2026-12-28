import json
import os
import re
import threading
import time
from dataclasses import dataclass, field

import numpy as np
import rdkit
from rdkit import Chem
from rdkit.Chem import rdSubstructLibrary

from app.core.native import ANDROID_NOTE, available
from app.services.database import chem, query
from app.services.database.query import QueryError
from app.services.database.store import Database

ENGINE = f"RDKit {rdkit.__version__}" if available("rdkit") else f"RDKit ({ANDROID_NOTE})"
FP_WORDS = chem.FP_BITS // 64
BACKFILL_BATCH = 400
BINARY_FROM = 5000
LOAD_PAGE = 5000

_CACHES: dict[str, "Screen"] = {}
_CACHES_LOCK = threading.Lock()


@dataclass
class Screen:
    stamp: tuple
    ids: np.ndarray
    numbers: np.ndarray
    batches: np.ndarray
    sfp: np.ndarray
    fp: np.ndarray
    fp_bits: np.ndarray
    smiles: list[str]
    counts_raw: list[str]
    order: np.ndarray
    counts: list[dict] | None = None
    library: object | None = None
    gate: tuple | None = None
    binary: bool = False
    elements: dict = field(default_factory=dict)
    lock: threading.Lock = field(default_factory=threading.Lock)

    def __len__(self) -> int:
        return int(self.ids.shape[0])

    def mask_of(self, ids) -> np.ndarray:
        mask = np.zeros(len(self), dtype=bool)
        if ids is None:
            return mask
        wanted = np.fromiter(ids, dtype=np.int64)
        if wanted.size == 0 or len(self) == 0:
            return mask
        pos = np.searchsorted(self.ids, wanted)
        inside = pos < len(self)
        pos, wanted = pos[inside], wanted[inside]
        mask[pos[self.ids[pos] == wanted]] = True
        return mask

    def substructure_library(self):
        if self.library is None:
            holder = rdSubstructLibrary.CachedTrustedSmilesMolHolder()
            for s in self.smiles:
                holder.AddSmiles(s or "")
            self.library = rdSubstructLibrary.SubstructLibrary(holder)
            if len(self.smiles) >= BINARY_FROM:
                threading.Thread(target=self._binary_library, name="formchem-db-mols", daemon=True).start()
        return self.library

    def _binary_library(self) -> None:
        holder = rdSubstructLibrary.CachedMolHolder()
        for s in self.smiles:
            m = Chem.MolFromSmiles(s or "", sanitize=False)
            if m is None:
                m = Chem.Mol()
            else:
                m.UpdatePropertyCache(strict=False)
                Chem.FastFindRings(m)
            holder.AddBinary(m.ToBinary())
        built = rdSubstructLibrary.SubstructLibrary(holder)
        with self.lock:
            self.library = built
            self.binary = True


def _popcount(words: np.ndarray) -> np.ndarray:
    if hasattr(np, "bitwise_count"):
        return np.bitwise_count(words).sum(axis=-1, dtype=np.int64)
    return np.unpackbits(np.ascontiguousarray(words).view(np.uint8), axis=-1).sum(axis=-1, dtype=np.int64)


def _words(raw: bytes | None) -> np.ndarray | None:
    if not isinstance(raw, (bytes, bytearray, memoryview)) or len(raw) != chem.FP_BITS // 8:
        return None
    return np.frombuffer(bytes(raw), dtype="<u8")


def _stamp(db: Database) -> tuple:
    row = db.conn.execute("SELECT count(*), max(id), max(modified) FROM compounds").fetchone()
    return tuple(row)


def _gate(db: Database) -> tuple:
    row = db.conn.execute("SELECT count(*), max(id) FROM compounds").fetchone()
    return (row[0], row[1], audit_head(db))


def audit_head(db: Database) -> int | None:
    return db.conn.execute("SELECT max(id) FROM audit").fetchone()[0]


def advance(db: Database, before: int | None, after: int | None) -> None:
    with _CACHES_LOCK:
        found = _CACHES.get(db.handle)
        if found is not None and found.gate is not None and found.gate[2] == before:
            found.gate = (found.gate[0], found.gate[1], after)


def _backfill(db: Database, missing: list[tuple[int, str, str]]) -> dict[int, tuple[bytes, bytes]]:
    out: dict[int, tuple[bytes, bytes]] = {}
    for cid, smiles, molfile in missing:
        try:
            mol = chem.mol_from({"smiles": smiles} if smiles else {"molfile": molfile})
        except chem.StructureError:
            continue
        plain = Chem.RemoveHs(mol)
        out[cid] = (chem.to_bytes(chem.similarity_fp(plain)), chem.to_bytes(chem.screen_fp(plain)))
    if db.readonly or not out:
        return out
    items = list(out.items())
    for start in range(0, len(items), BACKFILL_BATCH):
        with db.lock:
            db.conn.execute("BEGIN IMMEDIATE")
            try:
                db.conn.executemany("UPDATE compounds SET fp = ?, sfp = ? WHERE id = ?", [(fp, sfp, cid) for cid, (fp, sfp) in items[start:start + BACKFILL_BATCH]])
                db.conn.execute("COMMIT")
            except Exception:
                db.conn.execute("ROLLBACK")
                raise
    return out


def _load(db: Database, stamp: tuple) -> Screen:
    rows: list = []
    after = -1
    while True:
        with db.lock:
            part = db.conn.execute("SELECT id, number, batch, smiles, counts, fp, sfp FROM compounds WHERE id > ? ORDER BY id LIMIT ?", (after, LOAD_PAGE)).fetchall()
        rows.extend(part)
        if len(part) < LOAD_PAGE:
            break
        after = part[-1][0]
    n = len(rows)
    ids = np.empty(n, dtype=np.int64)
    numbers = np.empty(n, dtype=np.int64)
    batches = np.empty(n, dtype=np.int64)
    fp = np.zeros((n, FP_WORDS), dtype=np.uint64)
    sfp = np.zeros((n, FP_WORDS), dtype=np.uint64)
    smiles: list[str] = [""] * n
    counts_raw: list[str] = [""] * n
    missing: list[tuple[int, int]] = []
    for i, r in enumerate(rows):
        ids[i], numbers[i], batches[i] = r[0], r[1], r[2] or 1
        smiles[i] = r[3] or ""
        counts_raw[i] = r[4] or ""
        a, b = _words(r[5]), _words(r[6])
        if a is None or b is None:
            missing.append((i, r[0]))
            continue
        fp[i] = a
        sfp[i] = b
    if missing:
        with db.lock:
            extra = {cid: db.conn.execute("SELECT molfile FROM compounds WHERE id = ?", (cid,)).fetchone()[0] for _, cid in missing}
        filled = _backfill(db, [(cid, smiles[i], extra.get(cid) or "") for i, cid in missing])
        for i, cid in missing:
            if cid in filled:
                fp[i] = _words(filled[cid][0])
                sfp[i] = _words(filled[cid][1])
            else:
                sfp[i] = np.uint64(0xFFFFFFFFFFFFFFFF)
    order = np.empty(n, dtype=np.int64)
    order[np.lexsort((batches, numbers))] = np.arange(n)
    return Screen(stamp, ids, numbers, batches, sfp, fp, _popcount(fp), smiles, counts_raw, order)


def screen(db: Database) -> Screen:
    with db.lock:
        gate = _gate(db)
    with _CACHES_LOCK:
        found = _CACHES.get(db.handle)
    if found is not None and found.gate == gate:
        return found
    with db.lock:
        stamp = _stamp(db)
    if found is not None and found.stamp == stamp:
        found.gate = gate
        return found
    fresh = _load(db, stamp)
    fresh.gate = gate
    from app.services.database import store
    live = {d.handle for d in store.all_open()}
    with _CACHES_LOCK:
        for handle in [h for h in _CACHES if h not in live]:
            del _CACHES[handle]
        _CACHES[db.handle] = fresh
    return fresh


def forget(handle: str) -> None:
    with _CACHES_LOCK:
        _CACHES.pop(handle, None)


THREADS = max(1, min(2, os.cpu_count() or 1))


def query_mol(structure: dict) -> Chem.Mol:
    try:
        q = chem.query_from(structure)
    except chem.StructureError as exc:
        raise QueryError(str(exc))
    if "smarts" in structure:
        q.UpdatePropertyCache(strict=False)
        Chem.FastFindRings(q)
        return q
    return Chem.RemoveHs(q)


GEOMETRIES = (Chem.BondStereo.STEREOE, Chem.BondStereo.STEREOZ, Chem.BondStereo.STEREOCIS, Chem.BondStereo.STEREOTRANS)


def _same_geometry(smiles: str | None, q: Chem.Mol) -> bool:
    if not smiles or "/" not in smiles and "\\" not in smiles:
        return False
    mol = Chem.MolFromSmiles(smiles)
    return mol is not None and mol.HasSubstructMatch(q, recursionPossible=True, useChirality=True)


def _substructure(s: Screen, t: dict, universe: np.ndarray, stats: dict) -> np.ndarray:
    q = query_mol(t["structure"])
    qwords = _words(chem.to_bytes(chem.screen_fp(q)))
    passed = universe & np.all((s.sfp & qwords) == qwords, axis=1)
    stats["screened"] = stats.get("screened", 0) + int(universe.sum())
    idx = np.flatnonzero(passed)
    stats["candidates"] = stats.get("candidates", 0) + int(idx.size)
    found = np.zeros(len(s), dtype=bool)
    if idx.size == 0:
        return found
    chirality = bool(t.get("chirality"))
    geometry = chirality and any(b.GetStereo() in GEOMETRIES for b in q.GetBonds())
    with s.lock:
        lib = s.substructure_library()
        lib.SetSearchOrder([int(i) for i in idx])
        hits = lib.GetMatches(q, recursionPossible=True, useChirality=chirality and not geometry, useQueryQueryMatches=False,
                              numThreads=THREADS, maxResults=int(idx.size))
    if geometry:
        hits = [i for i in hits if _same_geometry(s.smiles[i], q)]
    if len(hits):
        found[np.fromiter(hits, dtype=np.int64)] = True
    return found


SIMILARITY_METHOD = f"Tanimoto on {chem.FP_METHOD}, {ENGINE}"


def _similarity(s: Screen, t: dict, universe: np.ndarray, stats: dict) -> tuple[np.ndarray, np.ndarray]:
    q = query_mol(t["structure"])
    qwords = _words(chem.to_bytes(chem.similarity_fp(q)))
    qbits = int(_popcount(qwords))
    stats["screened"] = stats.get("screened", 0) + int(universe.sum())
    scores = np.zeros(len(s), dtype=np.float64)
    if len(s) == 0:
        return universe.copy(), scores
    both = _popcount(s.fp & qwords)
    either = s.fp_bits + qbits - both
    np.divide(both, either, out=scores, where=either > 0)
    scores = np.round(scores, 6)
    return universe & (scores >= t["threshold"] - 1e-9), scores


def _neutral(mol: Chem.Mol, strip: bool) -> Chem.Mol:
    from rdkit.Chem.MolStandardize import rdMolStandardize
    out = chem.parent(mol) if strip else Chem.Mol(mol)
    try:
        return rdMolStandardize.Uncharger().uncharge(out)
    except Exception:
        return out


def _canonical(mol: Chem.Mol, stereo: bool) -> str:
    return Chem.MolToSmiles(Chem.RemoveHs(mol), isomericSmiles=stereo)


def _exact(db: Database, s: Screen, t: dict, universe: np.ndarray) -> np.ndarray:
    rules = db.rules()
    stereo = (t.get("stereo") or rules["stereo"]) == "match"
    strip = (t.get("salts") or rules["salts"]) == "strip"
    loose_charge = t.get("charges") == "ignore" and not strip
    try:
        qv = chem.register_values(t["structure"])
        qmol = chem.mol_from(t["structure"])
    except chem.StructureError as exc:
        raise QueryError(str(exc))
    if loose_charge or not stereo:
        key = (qv["parent_key"] if strip else qv["skeleton"]).split("-")[0]
        sql = "SELECT id, smiles FROM compounds WHERE substr(parent_key, 1, 14) = ?" if strip else "SELECT id, smiles FROM compounds WHERE skeleton = ?"
    else:
        key = qv["parent_key"] if strip else qv["inchikey"]
        sql = f"SELECT id, smiles FROM compounds WHERE {'parent_key' if strip else 'inchikey'} = ?"
    if not key:
        raise QueryError("No InChIKey could be made for this structure, so exact search cannot compare it.")
    with db.lock:
        rows = db.conn.execute(sql, (key,)).fetchall()
    confirm = loose_charge or t.get("tautomers") == "match"
    if confirm and rows:
        if loose_charge:
            want = _canonical(_neutral(qmol, False), stereo)
        else:
            want = _canonical(chem.parent(qmol) if strip else qmol, stereo)
        kept = []
        for cid, smiles in rows:
            m = Chem.MolFromSmiles(smiles or "")
            if m is None:
                continue
            got = _canonical(_neutral(m, False), stereo) if loose_charge else _canonical(chem.parent(m) if strip else m, stereo)
            if got == want:
                kept.append((cid, smiles))
        rows = kept
    return universe & s.mask_of(r[0] for r in rows)


def _counts(s: Screen) -> list[dict]:
    with s.lock:
        if s.counts is None:
            parsed = []
            for raw in s.counts_raw:
                try:
                    found = json.loads(raw) if raw else {}
                except ValueError:
                    found = {}
                parsed.append(found if isinstance(found, dict) else {})
            s.counts = parsed
        return s.counts


def _formula(s: Screen, t: dict, universe: np.ndarray) -> np.ndarray:
    spec = query.parse_formula(t["formula"])
    out = universe.copy()
    named = np.zeros(len(s), dtype=np.int64)
    for sym, lo, hi in spec:
        n = _element(s, sym)
        named += n
        out &= n >= lo
        if hi is not None:
            out &= n <= hi
    if t.get("mode") == "exact":
        out &= named == _element(s, "*")
    return out


def _element(s: Screen, sym: str) -> np.ndarray:
    counts = _counts(s)
    with s.lock:
        found = s.elements.get(sym)
        if found is None:
            if sym == "*":
                found = np.fromiter((sum(c.values()) for c in counts), dtype=np.int64, count=len(counts))
            else:
                found = np.fromiter((c.get(sym, 0) for c in counts), dtype=np.int64, count=len(counts))
            s.elements[sym] = found
        return found


def _mass(db: Database, s: Screen, t: dict, universe: np.ndarray) -> np.ndarray:
    col = "exact_mass" if t["field"] == "exact_mass" else "mw"
    where, args = [], []
    if t.get("min") is not None:
        where.append(f"{col} >= ?")
        args.append(t["min"])
    if t.get("max") is not None:
        where.append(f"{col} <= ?")
        args.append(t["max"])
    with db.lock:
        rows = db.conn.execute(f"SELECT id FROM compounds WHERE {' AND '.join(where)}", args).fetchall()
    return universe & s.mask_of(r[0] for r in rows)


BUILTIN_COLUMNS = {"smiles": "smiles", "uid": "uid", "formula": "formula", "inchikey": "inchikey", "number": "number", "batch": "batch",
                   "mw": "mw", "exact_mass": "exact_mass", "heavy_atoms": "heavy_atoms", "created": "created", "modified": "modified"}
EQUAL_TOLERANCE = 1e-9


def fields_of(db: Database) -> dict[str, tuple[int, str]]:
    with db.lock:
        rows = db.conn.execute("SELECT id, name, type FROM fields").fetchall()
    return {r[1]: (r[0], r[2]) for r in rows}


def _values(db: Database, name: str, fields: dict, want: str) -> list[tuple[int, object]]:
    with db.lock:
        if name in BUILTIN_COLUMNS:
            col = BUILTIN_COLUMNS[name]
            return db.conn.execute(f"SELECT id, {col} FROM compounds WHERE {col} IS NOT NULL").fetchall()
        fid = fields[name][0]
        if want == "txt":
            return db.conn.execute("SELECT compound, coalesce(txt, CAST(num AS TEXT)) FROM field_values WHERE field = ? AND (txt IS NOT NULL OR num IS NOT NULL)", (fid,)).fetchall()
        return db.conn.execute("SELECT compound, num FROM field_values WHERE field = ? AND num IS NOT NULL", (fid,)).fetchall()


def _text(db: Database, s: Screen, t: dict, universe: np.ndarray, fields: dict) -> np.ndarray:
    value, match, case = t["value"], t["match"], t.get("case") is True
    if match in ("word", "regex"):
        pattern = re.compile(rf"(?<!\w){re.escape(value)}(?!\w)" if match == "word" else value, 0 if case else re.IGNORECASE)
        test = lambda x: pattern.search(x) is not None
    else:
        needle = value if case else value.casefold()
        if match == "contains":
            test = lambda x: needle in x
        elif match == "starts":
            test = lambda x: x.startswith(needle)
        else:
            test = lambda x: x == needle
    fold = match in ("contains", "starts", "equals") and not case
    hits = (cid for cid, txt in _values(db, t["field"], fields, "txt") if test(str(txt).casefold() if fold else str(txt)))
    return universe & s.mask_of(hits)


def _number(db: Database, s: Screen, t: dict, universe: np.ndarray, fields: dict) -> np.ndarray:
    cmp, a, b = t["cmp"], float(t["value"]), t.get("value2")
    tol = EQUAL_TOLERANCE * max(1.0, abs(a))
    tests = {"<": lambda x: x < a, "<=": lambda x: x <= a + tol, "=": lambda x: abs(x - a) <= tol, ">=": lambda x: x >= a - tol, ">": lambda x: x > a,
             "between": lambda x: a - tol <= x <= float(b) + tol}
    test = tests[cmp]
    return universe & s.mask_of(cid for cid, x in _values(db, t["field"], fields, "num") if isinstance(x, (int, float)) and test(float(x)))


def _date(db: Database, s: Screen, t: dict, universe: np.ndarray, fields: dict) -> np.ndarray:
    lo, hi = t.get("from"), t.get("to")
    ok = lambda x: (lo is None or x >= lo) and (hi is None or x <= hi)
    return universe & s.mask_of(cid for cid, x in _values(db, t["field"], fields, "num") if isinstance(x, (int, float)) and ok(float(x)))


def _choice(db: Database, s: Screen, t: dict, universe: np.ndarray, fields: dict) -> np.ndarray:
    wanted = set(t["any"])
    multi = fields[t["field"]][1] == "multichoice"
    hits = []
    for cid, txt in _values(db, t["field"], fields, "txt"):
        if multi:
            try:
                held = json.loads(txt)
            except (TypeError, ValueError):
                held = [txt]
            held = held if isinstance(held, list) else [held]
            if wanted.intersection(str(h) for h in held):
                hits.append(cid)
        elif str(txt) in wanted:
            hits.append(cid)
    return universe & s.mask_of(hits)


def _empty(db: Database, s: Screen, t: dict, universe: np.ndarray, fields: dict) -> np.ndarray:
    name = t["field"]
    with db.lock:
        if name in BUILTIN_COLUMNS:
            col = BUILTIN_COLUMNS[name]
            rows = db.conn.execute(f"SELECT id FROM compounds WHERE {col} IS NOT NULL AND CAST({col} AS TEXT) != ''").fetchall()
        else:
            rows = db.conn.execute("SELECT compound FROM field_values WHERE field = ? AND (num IS NOT NULL OR (txt IS NOT NULL AND txt != '' AND txt != '[]'))",
                                   (fields[name][0],)).fetchall()
    filled = s.mask_of(r[0] for r in rows)
    return universe & (~filled if t["empty"] else filled)


def hitlist_ids(db: Database, hid: int) -> list[int]:
    from app.services.database import hitlists
    from app.services.database.store import DatabaseError
    hitlists._scratch(db)
    with db.lock:
        if db.conn.execute("SELECT 1 FROM hitlists WHERE id = ?", (hid,)).fetchone() is None:
            raise DatabaseError(f"There is no hit list {hid} in this database.", 404)
        return [r[0] for r in db.conn.execute("SELECT compound FROM hitlist_items WHERE hitlist = ? ORDER BY rank", (hid,)).fetchall()]


STRUCTURE_FIRST_LAST = {"exact": 1, "similarity": 2, "substructure": 3}
FIELD_TERMS = {"text": _text, "number": _number, "date": _date, "choice": _choice, "empty": _empty}


def _cost(node: dict) -> int:
    if "op" in node:
        return max(_cost(t) for t in node["terms"])
    return STRUCTURE_FIRST_LAST.get(node["kind"], 0)


def _merge(a: np.ndarray | None, b: np.ndarray | None) -> np.ndarray | None:
    if a is None:
        return b
    if b is None:
        return a
    return np.maximum(a, b)


def _evaluate(db: Database, s: Screen, node: dict, universe: np.ndarray, fields: dict, stats: dict) -> tuple[np.ndarray, np.ndarray | None]:
    if "op" in node:
        op = node["op"]
        if op == "not":
            inner, _ = _evaluate(db, s, node["terms"][0], universe, fields, stats)
            return universe & ~inner, None
        terms = sorted(node["terms"], key=_cost)
        scores = None
        if op == "and":
            mask = universe
            for t in terms:
                if not mask.any():
                    break
                mask, sc = _evaluate(db, s, t, mask, fields, stats)
                scores = _merge(scores, sc)
            return mask, scores
        mask = np.zeros(len(s), dtype=bool)
        for t in terms:
            rest = universe & ~mask
            if not rest.any():
                break
            got, sc = _evaluate(db, s, t, rest, fields, stats)
            mask |= got
            scores = _merge(scores, sc)
        return mask, scores
    kind = node["kind"]
    stats.setdefault("kinds", set()).add(kind)
    if kind == "substructure":
        return _substructure(s, node, universe, stats), None
    if kind == "similarity":
        return _similarity(s, node, universe, stats)
    if kind == "exact":
        return _exact(db, s, node, universe), None
    if kind == "formula":
        return _formula(s, node, universe), None
    if kind == "mass":
        return _mass(db, s, node, universe), None
    if kind == "hitlist":
        return universe & s.mask_of(hitlist_ids(db, node["id"])), None
    return FIELD_TERMS[kind](db, s, node, universe, fields), None


def _match(db: Database, node: dict, within_ids: list[int] | None, fields: dict) -> tuple[list[int], dict[int, float] | None, dict]:
    s = screen(db)
    universe = np.ones(len(s), dtype=bool) if within_ids is None else s.mask_of(within_ids)
    stats: dict = {}
    mask, scores = _evaluate(db, s, node, universe, fields, stats)
    idx = np.flatnonzero(mask)
    if scores is not None:
        idx = idx[np.lexsort((s.order[idx], -scores[idx]))]
    else:
        idx = idx[np.argsort(s.order[idx], kind="stable")]
    ids = [int(i) for i in s.ids[idx]]
    by_id = {int(s.ids[i]): float(scores[i]) for i in idx} if scores is not None else None
    return ids, by_id, stats


def matching_ids(db: Database, q: dict, within_ids: list[int] | None = None) -> tuple[list[int], dict[int, float] | None]:
    fields = fields_of(db)
    node = query.normalise(q, {k: v[1] for k, v in fields.items()})
    ids, scores, _ = _match(db, node, within_ids, fields)
    return ids, scores


def methods_for(kinds: set) -> dict:
    out = {}
    if kinds & {"substructure"}:
        out["screen"] = f"{chem.SCREEN_METHOD}, {ENGINE}"
        out["substructure"] = f"RDKit SubstructLibrary match, {ENGINE}"
    if "similarity" in kinds:
        out["similarity"] = SIMILARITY_METHOD
    if "exact" in kinds:
        out["exact"] = f"Standard InChIKey, {ENGINE}"
    return out


def run(db: Database, q: dict, within: int | None = None, name: str | None = None, actor: str = "person") -> dict:
    from app.services.database import hitlists
    started = time.perf_counter()
    fields = fields_of(db)
    node = query.normalise(q, {k: v[1] for k, v in fields.items()})
    within_ids = hitlist_ids(db, int(within)) if within is not None else None
    ids, scores, stats = _match(db, node, within_ids, fields)
    took = (time.perf_counter() - started) * 1000.0
    label = name or query.name_of(node)
    if within is not None and not name:
        label = f"{label} within hit list {int(within)}"
    stored = node if within is None else {"op": "and", "terms": [{"kind": "hitlist", "id": int(within)}, node]}
    made = hitlists.create(db, label, ids, scores, stored, actor)
    return {**made, "took_ms": round(took, 1), "screened": stats.get("screened"), "candidates": stats.get("candidates"),
            "methods": methods_for(stats.get("kinds") or set())}

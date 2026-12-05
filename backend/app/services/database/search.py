import json
import os
import threading
from dataclasses import dataclass, field

import numpy as np
import rdkit
from rdkit import Chem
from rdkit.Chem import rdSubstructLibrary

from app.services.database import chem, query
from app.services.database.query import QueryError
from app.services.database.store import Database

ENGINE = f"RDKit {rdkit.__version__}"
FP_WORDS = chem.FP_BITS // 64
BACKFILL_BATCH = 400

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
        return self.library


def _popcount(words: np.ndarray) -> np.ndarray:
    return np.bitwise_count(words).sum(axis=-1, dtype=np.int64)


def _words(raw: bytes | None) -> np.ndarray | None:
    if not isinstance(raw, (bytes, bytearray, memoryview)) or len(raw) != chem.FP_BITS // 8:
        return None
    return np.frombuffer(bytes(raw), dtype="<u8")


def _stamp(db: Database) -> tuple:
    row = db.conn.execute("SELECT count(*), max(id), max(modified) FROM compounds").fetchone()
    return tuple(row)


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
    with db.lock:
        rows = db.conn.execute("SELECT id, number, batch, smiles, counts, fp, sfp, molfile IS NULL FROM compounds ORDER BY id").fetchall()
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
        stamp = _stamp(db)
    with _CACHES_LOCK:
        found = _CACHES.get(db.handle)
    if found is not None and found.stamp == stamp:
        return found
    fresh = _load(db, stamp)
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
    with s.lock:
        lib = s.substructure_library()
        lib.SetSearchOrder([int(i) for i in idx])
        hits = lib.GetMatches(q, recursionPossible=True, useChirality=bool(t.get("chirality")), useQueryQueryMatches=False,
                              numThreads=THREADS, maxResults=int(idx.size))
    if len(hits):
        found[np.fromiter(hits, dtype=np.int64)] = True
    return found


SIMILARITY_METHOD = f"Tanimoto on {chem.FP_METHOD}, {ENGINE}"


def _similarity(s: Screen, t: dict, universe: np.ndarray, stats: dict) -> tuple[np.ndarray, np.ndarray]:
    q = query_mol(t["structure"])
    qwords = _words(chem.to_bytes(chem.similarity_fp(q)))
    qbits = int(np.bitwise_count(qwords).sum())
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
    exact = t.get("mode") == "exact"
    counts = _counts(s)
    out = np.zeros(len(s), dtype=bool)
    for i in np.flatnonzero(universe):
        out[i] = query.formula_matches(spec, counts[i], exact)
    return out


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

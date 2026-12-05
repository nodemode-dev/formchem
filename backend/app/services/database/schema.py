import sqlite3
import time
from pathlib import Path

FORMAT = "formchem-database"
FORMAT_VERSION = 1
APPLICATION_ID = 0x46434442
EXTENSION = ".fcdb"

RESERVED = frozenset({"number", "uid", "structure", "formula", "mw", "exact_mass", "smiles", "inchikey", "created", "modified", "batch"})
FIELD_TYPES = ("integer", "real", "text", "richtext", "datetime", "boolean", "choice", "multichoice", "structure", "reaction", "image", "file", "link", "computed")
NUMERIC_TYPES = frozenset({"integer", "real", "datetime", "boolean", "image", "file", "computed"})
DEFAULT_RULES = {"stereo": "match", "salts": "strip", "on_duplicate": "ask"}
ENTRY_STATUSES = ("open", "signed", "modified")
ENTRY_ROLES = ("reactant", "reagent", "product")

TABLES = (
    """CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT)""",
    """CREATE TABLE IF NOT EXISTS compounds (
        id INTEGER PRIMARY KEY,
        uid TEXT NOT NULL UNIQUE,
        number INTEGER NOT NULL,
        batch INTEGER NOT NULL DEFAULT 1,
        parent TEXT,
        molfile TEXT NOT NULL,
        smiles TEXT,
        inchi TEXT,
        inchikey TEXT,
        skeleton TEXT,
        parent_key TEXT,
        formula TEXT,
        mw REAL,
        exact_mass REAL,
        heavy_atoms INTEGER,
        fp BLOB,
        sfp BLOB,
        counts TEXT,
        created REAL NOT NULL,
        modified REAL NOT NULL,
        UNIQUE (number, batch))""",
    "CREATE INDEX IF NOT EXISTS compounds_inchikey ON compounds (inchikey)",
    "CREATE INDEX IF NOT EXISTS compounds_skeleton ON compounds (skeleton)",
    "CREATE INDEX IF NOT EXISTS compounds_parent_key ON compounds (parent_key)",
    "CREATE INDEX IF NOT EXISTS compounds_formula ON compounds (formula)",
    "CREATE INDEX IF NOT EXISTS compounds_mw ON compounds (mw)",
    """CREATE TABLE IF NOT EXISTS fields (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        label TEXT NOT NULL,
        type TEXT NOT NULL,
        unit TEXT,
        digits INTEGER,
        choices TEXT,
        computed TEXT,
        position INTEGER NOT NULL DEFAULT 0,
        width REAL,
        hidden INTEGER NOT NULL DEFAULT 0)""",
    """CREATE TABLE IF NOT EXISTS field_values (
        compound INTEGER NOT NULL REFERENCES compounds (id) ON DELETE CASCADE,
        field INTEGER NOT NULL REFERENCES fields (id) ON DELETE CASCADE,
        num REAL,
        txt TEXT,
        PRIMARY KEY (compound, field))""",
    "CREATE INDEX IF NOT EXISTS field_values_field ON field_values (field, num)",
    """CREATE TABLE IF NOT EXISTS entries (
        id INTEGER PRIMARY KEY,
        uid TEXT NOT NULL UNIQUE,
        number INTEGER NOT NULL UNIQUE,
        title TEXT NOT NULL,
        author TEXT,
        date REAL,
        template TEXT,
        scheme TEXT,
        procedure TEXT,
        observations TEXT,
        products TEXT,
        tags TEXT,
        status TEXT NOT NULL DEFAULT 'open',
        signed_at REAL,
        signed_by TEXT,
        signed_hash TEXT,
        created REAL NOT NULL,
        modified REAL NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS entry_versions (
        id INTEGER PRIMARY KEY,
        entry INTEGER NOT NULL REFERENCES entries (id) ON DELETE CASCADE,
        at REAL NOT NULL,
        reason TEXT NOT NULL,
        content TEXT NOT NULL,
        hash TEXT NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS entry_compounds (
        entry INTEGER NOT NULL REFERENCES entries (id) ON DELETE CASCADE,
        compound INTEGER NOT NULL REFERENCES compounds (id) ON DELETE CASCADE,
        role TEXT NOT NULL,
        sample TEXT,
        PRIMARY KEY (entry, compound, role))""",
    """CREATE TABLE IF NOT EXISTS attachments (
        id INTEGER PRIMARY KEY,
        compound INTEGER REFERENCES compounds (id) ON DELETE CASCADE,
        entry INTEGER REFERENCES entries (id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        mime TEXT,
        size INTEGER,
        sha256 TEXT,
        data BLOB,
        path TEXT,
        created REAL NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS hitlists (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        query TEXT,
        created REAL NOT NULL,
        saved INTEGER NOT NULL DEFAULT 0)""",
    """CREATE TABLE IF NOT EXISTS hitlist_items (
        hitlist INTEGER NOT NULL REFERENCES hitlists (id) ON DELETE CASCADE,
        compound INTEGER NOT NULL REFERENCES compounds (id) ON DELETE CASCADE,
        rank INTEGER NOT NULL,
        score REAL,
        PRIMARY KEY (hitlist, compound))""",
    """CREATE TABLE IF NOT EXISTS queries (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        folder TEXT NOT NULL DEFAULT '',
        query TEXT NOT NULL,
        created REAL NOT NULL,
        last_run REAL,
        last_count INTEGER)""",
    """CREATE TABLE IF NOT EXISTS forms (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        style TEXT NOT NULL,
        layout TEXT NOT NULL,
        is_default INTEGER NOT NULL DEFAULT 0)""",
    """CREATE TABLE IF NOT EXISTS audit (
        id INTEGER PRIMARY KEY,
        at REAL NOT NULL,
        actor TEXT NOT NULL,
        action TEXT NOT NULL,
        target TEXT,
        detail TEXT)""",
    """CREATE TABLE IF NOT EXISTS thumbs (
        compound INTEGER NOT NULL REFERENCES compounds (id) ON DELETE CASCADE,
        size INTEGER NOT NULL,
        svg TEXT NOT NULL,
        PRIMARY KEY (compound, size))""",
)


class SchemaError(Exception):
    pass


def connect(path: Path, readonly: bool = False) -> sqlite3.Connection:
    uri = f"{Path(path).resolve().as_uri()}?mode={'ro' if readonly else 'rwc'}"
    conn = sqlite3.connect(uri, uri=True, check_same_thread=False, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    if not readonly:
        conn.execute("PRAGMA journal_mode = DELETE")
    return conn


def version_of(conn: sqlite3.Connection) -> tuple[int, int]:
    app = conn.execute("PRAGMA application_id").fetchone()[0]
    ver = conn.execute("PRAGMA user_version").fetchone()[0]
    return app, ver


def create(conn: sqlite3.Connection, title: str, app_version: str) -> None:
    now = time.time()
    conn.execute("BEGIN IMMEDIATE")
    try:
        for statement in TABLES:
            conn.execute(statement)
        conn.execute(f"PRAGMA application_id = {APPLICATION_ID}")
        conn.execute(f"PRAGMA user_version = {FORMAT_VERSION}")
        rows = {"format": FORMAT, "format_version": str(FORMAT_VERSION), "title": title, "description": "", "created": repr(now), "app_version": app_version}
        conn.executemany("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", rows.items())
        conn.execute("COMMIT")
    except Exception:
        conn.execute("ROLLBACK")
        raise


def check(conn: sqlite3.Connection) -> bool:
    app, ver = version_of(conn)
    if app != APPLICATION_ID:
        raise SchemaError("This file is not a FormChem database.")
    if ver > FORMAT_VERSION:
        return False
    return True


def migrate(conn: sqlite3.Connection) -> None:
    _, ver = version_of(conn)
    if ver == FORMAT_VERSION:
        for statement in TABLES:
            conn.execute(statement)
        return
    raise SchemaError(f"No migration from database format {ver} to {FORMAT_VERSION}.")

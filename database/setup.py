"""Install, upgrade, seed and verify the SafeRoute database (MySQL or SQLite).

Usage, from the repository root:
    python database/setup.py status
    python database/setup.py install            # new or already-upgraded database
    python database/setup.py upgrade            # original 17-table schema -> current schema
    python database/setup.py seed               # optional Lahore demonstration data
    python database/setup.py verify

Choose the engine with --engine sqlite|mysql (default: SAFEROUTE_DB, else sqlite).
SQLite uses --sqlite-path (default: SAFEROUTE_DATA_DIR/saferoute.db, else
backend/App_Data/saferoute.db). MySQL reads SAFEROUTE_MYSQL_HOST, _PORT, _USER,
_PASSWORD and _DATABASE (default SafeRouteDB). Passwords are never printed or logged.

Every script is recorded in schema_migrations with a SHA-256 checksum. A file that
changed after it was applied is refused: put schema changes in a new migration.
The application calls ensure_sqlite() at start-up, so SQLite workspaces upgrade
themselves (with a backup first). MySQL upgrades only through this command.
"""
import argparse
import contextlib
from datetime import datetime, timezone
import hashlib
import os
from pathlib import Path
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time

HERE = Path(__file__).resolve().parent
DEFAULT_MYSQL_DATABASE = "SafeRouteDB"
NAME_PATTERN = re.compile(r"^[A-Za-z0-9_]{1,64}$")
ARCHIVE_MIGRATION = "01_archive_legacy_v1.sql"
COPY_MIGRATION = "02_copy_legacy_v1_data.sql"
LEGACY_TABLES = [
    "app_lock", "sites", "roads", "units", "hospitals", "accounts", "incidents", "declined", "audit_log",
    "receipts", "settings", "observations", "chat_proposals", "chat_proposal_cancellations", "chat_context",
    "dispatch_records", "chat_lines",
]
# New table -> archived table whose row count it must match after the upgrade.
COPY_COUNTS = {
    "locations": "sites", "road_segments": "roads", "ambulances": "units", "hospitals": "hospitals",
    "users": "accounts", "incidents": "incidents", "dispatch_assignments": "dispatch_records",
    "request_receipts": "receipts", "traffic_observations": "observations", "assistant_proposals": "chat_proposals",
    "chat_messages": "chat_lines", "chat_contexts": "chat_context", "audit_logs": "audit_log",
}
ACTIVE_STATES = ("Assigned", "EnRoute", "AtScene", "Transporting", "HospitalArrived")


class SetupError(Exception):
    """A problem the person running setup can act on. No partial changes are left in SQLite."""


# ---------------------------------------------------------------- SQL files

def checksum(path):
    # Line endings are normalised so a Git checkout on Windows gives the same checksum.
    return hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest()


def sqlite_statements(text):
    statements, buffer = [], ""
    for line in text.splitlines(keepends=True):
        buffer += line
        if sqlite3.complete_statement(buffer):
            if _has_code(buffer):
                lines = buffer.strip().splitlines()
                while lines[0].strip().startswith("--") or not lines[0].strip():
                    lines.pop(0)    # leading comments, so each statement starts with its keyword
                statements.append("\n".join(lines))
            buffer = ""
    if _has_code(buffer):
        raise SetupError("Incomplete SQL statement at the end of a file: " + buffer.strip()[:80])
    return statements


def mysql_statements(text):
    """Split a MySQL script: honours DELIMITER, quotes and comments; drops USE statements."""
    statements, buffer, delimiter = [], [], ";"
    quote = None
    block_comment = False
    for line in text.splitlines():
        if quote is None and not block_comment and not "".join(buffer).strip() \
                and line.strip().upper().startswith("DELIMITER "):
            buffer = []
            delimiter = line.strip().split(None, 1)[1]
            continue
        i = 0
        while i < len(line):
            ch = line[i]
            if block_comment:
                if line.startswith("*/", i):
                    block_comment = False
                    i += 1
            elif quote:
                if ch == "\\" and quote != "`":
                    buffer.append(ch)
                    i += 1
                    ch = line[i] if i < len(line) else ""
                elif ch == quote:
                    quote = None
                buffer.append(ch)
            elif line.startswith("--", i) and (i + 2 >= len(line) or line[i + 2].isspace()):
                break
            elif ch == "#":
                break
            elif line.startswith("/*", i):
                block_comment = True
                i += 1
            elif line.startswith(delimiter, i):
                statements.append("".join(buffer).strip())
                buffer = []
                i += len(delimiter)
                continue
            else:
                if ch in "'\"`":
                    quote = ch
                buffer.append(ch)
            i += 1
        if not block_comment:
            buffer.append("\n")
    if "".join(buffer).strip():
        raise SetupError("Incomplete SQL statement at the end of a file: " + "".join(buffer).strip()[:80])
    return [s for s in statements if s and not re.match(r"(?i)^USE\s", s)]


def _has_code(sql):
    return any(line.strip() and not line.strip().startswith("--") for line in sql.splitlines())


def seed_for_sqlite(sql):
    """Seeds are written once, in MySQL syntax; this turns them into SQLite syntax."""
    sql = re.sub(r"\s+FROM\s+DUAL\b", "", sql)    # SQLite allows SELECT ... WHERE without FROM
    sql = re.sub(r"\bTRUE\b", "1", sql)
    sql = re.sub(r"\bFALSE\b", "0", sql)
    # '2026-11-02 08:15:00' -> '2026-11-02T08:15:00.000Z', the format the application writes.
    return re.sub(r"'(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)(?:\.(\d{3}))?'",
                  lambda m: f"'{m[1]}T{m[2]}.{m[3] or '000'}Z'", sql)


def schema_files(engine):
    return sorted(p for p in (HERE / "schema" / engine).glob("[0-9][0-9]_*.sql") if p.name != "01_database.sql")


def migration_file(engine, name):
    return HERE / "migrations" / engine / name


def seed_files():
    return sorted((HERE / "seed").glob("[0-9][0-9]_*.sql"))


# ---------------------------------------------------------------- connections

class Store:
    """One connection with the same small API for both engines. SQL uses ? placeholders."""

    def __init__(self, engine, connection, target):
        self.engine, self.db, self.target = engine, connection, target

    def run(self, sql, args=()):
        cursor = self.db.cursor()
        try:
            cursor.execute(sql.replace("?", "%s") if self.engine == "mysql" and args else sql, args)
            rows = cursor.fetchall() if cursor.description else []
            if self.engine == "mysql":
                while cursor.nextset():
                    pass
            return rows
        finally:
            cursor.close()

    def scalar(self, sql, args=()):
        rows = self.run(sql, args)
        return rows[0][0] if rows else None

    def tables(self):
        if self.engine == "sqlite":
            rows = self.run("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
        else:
            rows = self.run("SELECT table_name FROM information_schema.tables "
                            "WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'")
        return {r[0] for r in rows}

    def views(self):
        if self.engine == "sqlite":
            return {r[0] for r in self.run("SELECT name FROM sqlite_master WHERE type='view'")}
        return {r[0] for r in self.run("SELECT table_name FROM information_schema.views WHERE table_schema = DATABASE()")}

    def begin(self):
        self.run("BEGIN IMMEDIATE" if self.engine == "sqlite" else "START TRANSACTION")

    def commit(self):
        self.run("COMMIT")

    def rollback(self):
        with contextlib.suppress(Exception):
            self.run("ROLLBACK")

    def close(self):
        self.db.close()


def mysql_settings(database=None):
    name = database or os.environ.get("SAFEROUTE_MYSQL_DATABASE") or DEFAULT_MYSQL_DATABASE
    if not NAME_PATTERN.match(name):
        raise SetupError("The MySQL database name may contain only letters, digits and underscores.")
    user, password = os.environ.get("SAFEROUTE_MYSQL_USER"), os.environ.get("SAFEROUTE_MYSQL_PASSWORD")
    if not user or password is None:
        raise SetupError("Set SAFEROUTE_MYSQL_USER and SAFEROUTE_MYSQL_PASSWORD for MySQL.")
    return dict(host=os.environ.get("SAFEROUTE_MYSQL_HOST", "127.0.0.1"),
                port=int(os.environ.get("SAFEROUTE_MYSQL_PORT", "3306")),
                user=user, password=password, database=name)


def open_sqlite(path):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=15, isolation_level=None)
    db.execute("PRAGMA foreign_keys=ON")
    return Store("sqlite", db, str(path))


def open_mysql(settings, create=False):
    import mysql.connector
    server = {k: v for k, v in settings.items() if k != "database"}
    if create:
        # 01_database.sql, with the configured name in place of SafeRouteDB.
        text = (HERE / "schema" / "mysql" / "01_database.sql").read_text(encoding="utf-8")
        with contextlib.closing(mysql.connector.connect(charset="utf8mb4", autocommit=True, **server)) as db:
            with contextlib.closing(db.cursor()) as cursor:
                for statement in mysql_statements(text):
                    cursor.execute(statement.replace("SafeRouteDB", "`" + settings["database"] + "`"))
    db = mysql.connector.connect(charset="utf8mb4", autocommit=True, **settings)
    store = Store("mysql", db, f"{settings['host']}:{settings['port']}/{settings['database']}")
    store.run("SET SESSION time_zone = '+00:00'")
    return store


# ---------------------------------------------------------------- state

def state(store):
    """empty | legacy | upgrade-incomplete | current | foreign"""
    tables = store.tables()
    if "schema_migrations" in tables:
        if "legacy_v1_sites" in tables and not applied(store, "migration", COPY_MIGRATION):
            return "upgrade-incomplete"
        return "current"
    if "app_lock" in tables and "sites" in tables:
        return "legacy"
    if "legacy_v1_sites" in tables:
        return "upgrade-incomplete"
    return "empty" if not tables else "foreign"


def recorded(store):
    if "schema_migrations" not in store.tables():
        return {}
    rows = store.run("SELECT script_kind, script_name, checksum_sha256, status FROM schema_migrations")
    return {(kind, name): (digest, status) for kind, name, digest, status in rows}


def applied(store, kind, name):
    return recorded(store).get((kind, name), (None, None))[1] in ("completed", "skipped")


def record(store, kind, name, digest, status, started=None):
    elapsed = None if started is None else int((time.perf_counter() - started) * 1000)
    if store.run("SELECT 1 FROM schema_migrations WHERE script_kind = ? AND script_name = ?", (kind, name)):
        store.run("UPDATE schema_migrations SET checksum_sha256 = ?, status = ?, execution_ms = ? "
                  "WHERE script_kind = ? AND script_name = ?", (digest, status, elapsed, kind, name))
    else:
        store.run("INSERT INTO schema_migrations (script_kind, script_name, checksum_sha256, status, execution_ms) "
                  "VALUES (?, ?, ?, ?, ?)", (kind, name, digest, status, elapsed))


def statements_of(store, path, kind):
    text = path.read_text(encoding="utf-8")
    if store.engine == "mysql":
        return mysql_statements(text)
    if kind != "seed":
        return sqlite_statements(text)
    # INSERT OR IGNORE would also skip rows that break a CHECK constraint, silently.
    # ON CONFLICT DO NOTHING skips only rows whose key already exists, like MySQL's INSERT IGNORE.
    result = []
    for statement in sqlite_statements(seed_for_sqlite(text)):
        if re.match(r"(?i)^INSERT\s+IGNORE\s+INTO\b", statement) and re.search(r"(?i)\)\s*VALUES\b", statement):
            statement = re.sub(r"(?i)^INSERT\s+IGNORE", "INSERT", statement).rstrip().rstrip(";") + "\nON CONFLICT DO NOTHING;"
        elif re.match(r"(?i)^INSERT\s+IGNORE\b", statement):
            raise SetupError(f"seed/{path.name}: use INSERT IGNORE only with VALUES; guard INSERT ... SELECT with NOT EXISTS.")
        result.append(statement)
    return result


def apply_script(store, kind, path, log, statements=None):
    """Run one file unless it is already recorded. Returns True when it ran."""
    digest = checksum(path)
    previous = recorded(store).get((kind, path.name))
    if previous and previous[1] in ("completed", "skipped"):
        if previous[0] != digest:
            raise SetupError(f"{kind}/{path.name} changed after it was applied. Leave applied files as they are "
                             "and put the change in a new numbered migration.")
        return False
    started = time.perf_counter()
    has_history = "schema_migrations" in store.tables()
    if store.engine == "mysql" and has_history:
        record(store, kind, path.name, digest, "started")    # MySQL DDL cannot be rolled back
    for statement in statements if statements is not None else statements_of(store, path, kind):
        try:
            store.run(statement)
            if kind == "seed" and store.engine == "mysql":
                _check_mysql_warnings(store, path.name)
        except SetupError:
            raise
        except Exception as error:
            raise SetupError(f"{kind}/{path.name} failed: {error}\nStatement: {statement[:300]}") from error
    record(store, kind, path.name, digest, "completed", started)
    log(f"  applied {kind}/{path.name}")
    return True


def _check_mysql_warnings(store, name):
    # INSERT IGNORE turns every error into a warning; only duplicate keys (1062) are expected.
    for level, code, message in store.run("SHOW WARNINGS"):
        if int(code) != 1062:
            raise SetupError(f"seed/{name}: {level} {code}: {message}")


def apply_schema(store, log):
    for path in schema_files(store.engine):
        apply_script(store, "schema", path, log)


def mark_legacy_skipped(store):
    for name in (ARCHIVE_MIGRATION, COPY_MIGRATION):
        if not recorded(store).get(("migration", name)):
            record(store, "migration", name, checksum(migration_file(store.engine, name)), "skipped")


# ---------------------------------------------------------------- install

def install(store, log=print):
    current = state(store)
    if current == "legacy":
        raise SetupError("This database still uses the original 17-table schema. "
                         "Run: python database/setup.py upgrade")
    if current == "upgrade-incomplete":
        raise SetupError("An upgrade was started but not finished. Run: python database/setup.py upgrade")
    if current == "foreign":
        raise SetupError(f"{store.target} contains tables that are not SafeRoute tables. Choose an empty database.")
    if store.engine == "sqlite":
        store.begin()
        try:
            apply_schema(store, log)
            mark_legacy_skipped(store)
            store.commit()
        except BaseException:
            store.rollback()
            raise
    else:
        apply_schema(store, log)
        mark_legacy_skipped(store)
    log(f"Schema is up to date in {store.target}.")


# ---------------------------------------------------------------- upgrade

def precheck(store, prefix=""):
    """Find legacy rows the new constraints would reject, before anything changes."""
    t = lambda name: prefix + name
    problems = []
    checks = [
        (f"SELECT DISTINCT kind FROM {t('incidents')} WHERE kind NOT IN "
         "('Road collision','Medical emergency','Cardiac emergency','Paediatric emergency','Fire response',"
         "'Interfacility transfer','Other emergency')", "unknown incident type"),
        (f"SELECT DISTINCT state FROM {t('incidents')} WHERE state NOT IN "
         "('Registered','Assigned','EnRoute','AtScene','Transporting','HospitalArrived','Closed','Cancelled')",
         "unknown incident state"),
        (f"SELECT DISTINCT decision FROM {t('incidents')} WHERE decision NOT IN ('None','Awaiting','Accepted','Reselect')",
         "unknown hospital decision"),
        (f"SELECT id FROM {t('incidents')} WHERE severity NOT BETWEEN 1 AND 5", "severity outside 1-5"),
        (f"SELECT DISTINCT role FROM {t('accounts')} WHERE role NOT IN ('Admin','Dispatcher','Driver','Hospital','Viewer')",
         "unknown role"),
        (f"SELECT username FROM {t('accounts')} WHERE (role = 'Driver' AND resource_id NOT IN (SELECT id FROM {t('units')})) "
         f"OR (role = 'Hospital' AND resource_id NOT IN (SELECT id FROM {t('hospitals')}))",
         "account linked to a missing ambulance or hospital"),
        (f"SELECT id FROM {t('hospitals')} WHERE beds < 0", "negative bed count"),
        (f"SELECT origin FROM {t('roads')} WHERE kph <= 0 OR kph > 200 OR km <= 0", "road with an invalid speed or length"),
        (f"SELECT unit_id FROM {t('incidents')} WHERE state IN {ACTIVE_STATES} AND unit_id IS NOT NULL "
         "GROUP BY unit_id HAVING COUNT(*) > 1", "ambulance on more than one active incident"),
    ]
    for sql, label in checks:
        rows = store.run(sql)
        if rows:
            problems.append(f"{label}: " + ", ".join(str(r[0]) for r in rows[:5]))
    if store.engine == "sqlite":
        broken = store.run("PRAGMA foreign_key_check")
        if broken:
            problems.append("broken references in " + ", ".join(sorted({r[0] for r in broken})))
    return problems


def legacy_counts(store, prefix=""):
    return {name: store.scalar(f"SELECT COUNT(*) FROM {prefix}{name}") for name in LEGACY_TABLES
            if name != "app_lock" and prefix + name in store.tables()}


def backup_sqlite(store, log):
    source = Path(store.target)
    folder = source.parent / "backups"
    folder.mkdir(exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    target = folder / f"{source.stem}-before-upgrade-{stamp}.db"
    with contextlib.closing(sqlite3.connect(target)) as copy:
        store.db.backup(copy)
    log(f"  backup written to {target}")
    return target


def backup_mysql(settings, folder, log):
    tool = shutil.which("mysqldump")
    if not tool:
        raise SetupError("mysqldump was not found. Back up the database (for example with MySQL Workbench > "
                         "Data Export), then run the upgrade again with --backup-done.")
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    target = folder / f"{settings['database']}-before-upgrade-{stamp}.sql"
    # The password goes in a temporary option file readable only by this user, not on the command line.
    handle, options = tempfile.mkstemp(suffix=".cnf")
    try:
        with os.fdopen(handle, "w", encoding="utf-8") as file:
            file.write("[client]\npassword=\"" + settings["password"].replace("\\", "\\\\").replace('"', '\\"') + "\"\n")
        os.chmod(options, 0o600)
        result = subprocess.run([tool, f"--defaults-extra-file={options}", "--host", settings["host"],
                                 "--port", str(settings["port"]), "--user", settings["user"],
                                 "--single-transaction", "--routines", "--triggers", "--no-tablespaces",
                                 f"--result-file={target}", settings["database"]],
                                capture_output=True, text=True)
    finally:
        os.remove(options)
    if result.returncode != 0:
        raise SetupError("mysqldump failed: " + result.stderr.strip()[:400])
    log(f"  backup written to {target}")
    return target


def verify_copy(store, before):
    """Compare the new tables with the archive. Raises SetupError with every difference."""
    problems = []
    for new, old in COPY_COUNTS.items():
        if old in before and store.scalar(f"SELECT COUNT(*) FROM {new}") != before[old]:
            problems.append(f"{new} has {store.scalar(f'SELECT COUNT(*) FROM {new}')} rows, expected {before[old]}")
    old_beds = dict(store.run("SELECT id, beds FROM legacy_v1_hospitals"))
    new_beds = dict(store.run("SELECT hospital_id, SUM(available_beds) FROM vw_hospital_bed_availability GROUP BY hospital_id"))
    for hospital, beds in old_beds.items():
        if int(new_beds.get(hospital, -1)) != int(beds):
            problems.append(f"{hospital} shows {new_beds.get(hospital)} free beds, expected {beds}")
    old_units = {r[0] for r in store.run("SELECT id FROM legacy_v1_units WHERE available <> 0")}
    new_units = {r[0] for r in store.run("SELECT ambulance_id FROM vw_available_ambulances")}
    if old_units != new_units:
        problems.append(f"available ambulances differ: {sorted(old_units ^ new_units)}")
    old_open = {r[0] for r in store.run("SELECT id FROM legacy_v1_incidents WHERE state NOT IN ('Closed', 'Cancelled')")}
    new_open = {r[0] for r in store.run("SELECT incident_id FROM vw_active_incidents")}
    if old_open != new_open:
        problems.append(f"open incidents differ: {sorted(old_open ^ new_open)}")
    if store.engine == "sqlite" and store.run("PRAGMA foreign_key_check"):
        problems.append("broken references after the copy")
    if problems:
        raise SetupError("Upgrade check failed:\n  " + "\n  ".join(problems))


def upgrade_sqlite(store, log=print):
    current = state(store)
    if current in ("empty", "current"):
        return install(store, log)
    if current == "foreign":
        raise SetupError(f"{store.target} does not look like a SafeRoute database.")
    prefix = "" if current == "legacy" else "legacy_v1_"
    problems = precheck(store, prefix)
    if problems:
        raise SetupError("The old data has values the new schema would reject. Nothing was changed.\n  "
                         + "\n  ".join(problems))
    before = legacy_counts(store, prefix)
    backup_sqlite(store, log)
    archive = migration_file("sqlite", ARCHIVE_MIGRATION)
    copy = migration_file("sqlite", COPY_MIGRATION)
    store.run("PRAGMA foreign_keys=OFF")    # checked explicitly before commit
    store.begin()
    try:
        started = time.perf_counter()
        if current == "legacy":
            for statement in statements_of(store, archive, "migration"):
                store.run(statement)
        apply_schema(store, log)
        record(store, "migration", ARCHIVE_MIGRATION, checksum(archive), "completed", started)
        apply_script(store, "migration", copy, log)
        verify_copy(store, before)
        store.commit()
    except BaseException:
        store.rollback()
        raise
    finally:
        store.run("PRAGMA foreign_keys=ON")
    log(f"Upgrade complete: {sum(before.values())} rows copied; the old tables are kept as legacy_v1_*.")


def upgrade_mysql(store, settings, backup_dir, backup_done, log=print):
    current = state(store)
    if current in ("empty", "current"):
        return install(store, log)
    if current == "foreign":
        raise SetupError(f"{store.target} does not look like a SafeRoute database.")
    prefix = "" if current == "legacy" else "legacy_v1_"
    problems = precheck(store, prefix)
    if problems:
        raise SetupError("The old data has values the new schema would reject. Nothing was changed.\n  "
                         + "\n  ".join(problems))
    before = legacy_counts(store, prefix)
    if current == "legacy":
        if not backup_done:
            backup_mysql(settings, backup_dir, log)
        archive = migration_file("mysql", ARCHIVE_MIGRATION)
        for statement in statements_of(store, archive, "migration"):
            store.run(statement)
        log(f"  applied migration/{ARCHIVE_MIGRATION}")
    apply_schema(store, log)
    if not applied(store, "migration", ARCHIVE_MIGRATION):
        record(store, "migration", ARCHIVE_MIGRATION, checksum(migration_file("mysql", ARCHIVE_MIGRATION)), "completed")
    # CREATE/DROP FUNCTION commit implicitly, so they run outside the copy transaction.
    copy = migration_file("mysql", COPY_MIGRATION)
    statements = statements_of(store, copy, "migration")
    ddl = [s for s in statements if re.match(r"(?i)^(CREATE|DROP)\s+FUNCTION", s)]
    rows = [s for s in statements if s not in ddl]
    for statement in ddl:
        if statement.upper().startswith("CREATE"):
            store.run(statement)
    store.begin()
    try:
        apply_script(store, "migration", copy, log, statements=rows)
        verify_copy(store, before)
        store.commit()
    except BaseException:
        store.rollback()
        raise
    finally:
        for statement in ddl:
            if statement.upper().startswith("DROP"):
                store.run(statement)
    log(f"Upgrade complete: {sum(before.values())} rows copied; the old tables are kept as legacy_v1_*.")


def ensure_sqlite(path, log=lambda message: None):
    """Called by the application at start-up: create, complete or upgrade a SQLite workspace."""
    store = open_sqlite(path)
    with contextlib.closing(store):
        current = state(store)
        if current in ("legacy", "upgrade-incomplete"):
            upgrade_sqlite(store, log)
        else:
            install(store, log)
        return current


# ---------------------------------------------------------------- seed

def seed(store, force=False, log=print):
    if state(store) != "current":
        raise SetupError("Install or upgrade the schema before loading seed data.")
    if not force and store.scalar("SELECT COUNT(*) FROM locations") and not recorded_seed(store):
        raise SetupError("This database already has map data. The Lahore seed is for an empty demonstration "
                         "database; use --force to add it anyway.")
    transactional = store.engine == "sqlite"
    if transactional:
        store.begin()
    try:
        for path in seed_files():
            apply_script(store, "seed", path, log)
        if transactional:
            store.commit()
    except BaseException:
        if transactional:
            store.rollback()
        raise
    log("Seed data is loaded.")


def recorded_seed(store):
    return any(kind == "seed" for kind, _ in recorded(store))


# ---------------------------------------------------------------- verify and status

def verify(store, log=print):
    problems = []
    if state(store) != "current":
        problems.append(f"schema state is '{state(store)}', expected 'current'")
    else:
        history = recorded(store)
        for path in schema_files(store.engine):
            entry = history.get(("schema", path.name))
            if not entry or entry[1] != "completed":
                problems.append(f"schema/{path.name} is not applied")
            elif entry[0] != checksum(path):
                problems.append(f"schema/{path.name} changed after it was applied")
        for view in sorted(store.views()):
            try:
                store.run(f"SELECT * FROM {view} LIMIT 1")
            except Exception as error:
                problems.append(f"view {view} fails: {error}")
        if store.scalar("SELECT COUNT(*) FROM vw_hospital_bed_availability WHERE available_beds < 0"):
            problems.append("a hospital shows negative free beds")
        if store.scalar("SELECT COUNT(*) FROM (SELECT assigned_ambulance_id FROM incidents "
                        f"WHERE status_code IN {ACTIVE_STATES} AND assigned_ambulance_id IS NOT NULL "
                        "GROUP BY assigned_ambulance_id HAVING COUNT(*) > 1) x"):
            problems.append("an ambulance is on more than one active incident")
        if store.engine == "sqlite":
            if store.scalar("PRAGMA integrity_check") != "ok":
                problems.append("SQLite integrity check failed")
            if store.run("PRAGMA foreign_key_check"):
                problems.append("broken foreign key references")
        log(f"{len(store.tables())} tables, {len(store.views())} views in {store.target}")
    if problems:
        raise SetupError("Verification failed:\n  " + "\n  ".join(problems))
    log("Verification passed.")


def status(store, log=print):
    current = state(store)
    log(f"Database: {store.target} ({store.engine})")
    log(f"State:    {current}")
    history = recorded(store)
    pending = [p.name for p in schema_files(store.engine) if ("schema", p.name) not in history]
    log(f"Scripts recorded: {len(history)}; schema files not yet applied: {len(pending)}")
    for (kind, name), (_, entry) in sorted(history.items()):
        log(f"  {entry:<9} {kind}/{name}")
    if current == "legacy":
        log("Next step: python database/setup.py upgrade")


# ---------------------------------------------------------------- command line

def default_sqlite_path():
    directory = os.environ.get("SAFEROUTE_DATA_DIR") or str(HERE.parent / "backend" / "App_Data")
    return str(Path(directory) / "saferoute.db")


def main(argv=None):
    parser = argparse.ArgumentParser(description="Set up the SafeRoute database.")
    parser.add_argument("command", choices=["status", "install", "upgrade", "seed", "verify"])
    parser.add_argument("--engine", choices=["sqlite", "mysql"], default=os.environ.get("SAFEROUTE_DB", "sqlite").lower())
    parser.add_argument("--sqlite-path", default=None, help="SQLite file (default: the application's workspace)")
    parser.add_argument("--database", default=None, help="MySQL database name (default: SAFEROUTE_MYSQL_DATABASE or SafeRouteDB)")
    parser.add_argument("--backup-dir", default=str(HERE / "backups"), help="where the MySQL upgrade backup is written")
    parser.add_argument("--backup-done", action="store_true", help="skip mysqldump: you already made a backup")
    parser.add_argument("--force", action="store_true", help="load seed data into a database that already has a map")
    options = parser.parse_args(argv)
    try:
        if options.engine == "sqlite":
            path = Path(options.sqlite_path or default_sqlite_path())
            if options.command in ("status", "verify") and not path.is_file():
                raise SetupError(f"{path} does not exist yet. Run install first.")
            store = open_sqlite(path)
            settings = None
        else:
            settings = mysql_settings(options.database)
            store = open_mysql(settings, create=options.command == "install")
        try:
            if options.command == "install":
                install(store)
            elif options.command == "upgrade":
                if store.engine == "sqlite":
                    upgrade_sqlite(store)
                else:
                    upgrade_mysql(store, settings, options.backup_dir, options.backup_done)
            elif options.command == "seed":
                seed(store, options.force)
            elif options.command == "verify":
                verify(store)
            else:
                status(store)
        finally:
            store.close()
    except SetupError as error:
        print("Error: " + str(error), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

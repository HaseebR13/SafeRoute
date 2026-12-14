-- ==================================================
-- SafeRoute Database (SQLite version)
-- File: 02_system_core.sql
-- Purpose: Schema version history, the write lock and
--          application settings
-- Dependencies: none (SQLite creates the database file)
-- ==================================================
-- All times in SafeRouteDB are stored in UTC.

-- One row per schema file, migration or seed applied by setup.py.
CREATE TABLE IF NOT EXISTS schema_migrations (
    migration_id     INTEGER      NOT NULL,
    script_kind      VARCHAR(16)  NOT NULL,
    script_name      VARCHAR(120) NOT NULL,
    checksum_sha256  CHAR(64)     NOT NULL,
    status           VARCHAR(16)  NOT NULL DEFAULT 'completed',
    applied_at       TEXT         NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    execution_ms     INT          NULL,
    CONSTRAINT pk_schema_migrations PRIMARY KEY (migration_id),
    CONSTRAINT uq_schema_migrations_script UNIQUE (script_kind, script_name),
    CONSTRAINT ck_schema_migrations_kind CHECK (script_kind IN ('schema', 'migration', 'seed')),
    CONSTRAINT ck_schema_migrations_status CHECK (status IN ('started', 'completed', 'skipped'))
);

-- MySQL write transactions lock this row (SELECT ... FOR UPDATE). SQLite
-- gets the same effect from BEGIN IMMEDIATE, which locks the whole file;
-- the table exists so both databases have the same tables.
CREATE TABLE IF NOT EXISTS write_lock (
    lock_id  TINYINT NOT NULL,
    CONSTRAINT pk_write_lock PRIMARY KEY (lock_id),
    CONSTRAINT ck_write_lock_single_row CHECK (lock_id = 1)
);

INSERT OR IGNORE INTO write_lock (lock_id) VALUES (1);

-- Workspace configuration: routing model, graph revision, service area.
CREATE TABLE IF NOT EXISTS system_settings (
    setting_key    VARCHAR(48)  NOT NULL,
    setting_value  VARCHAR(160) NOT NULL,
    value_type     VARCHAR(16)  NOT NULL DEFAULT 'text',
    description    VARCHAR(255) NULL,
    updated_at     TEXT         NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_by     VARCHAR(40)  NULL,
    CONSTRAINT pk_system_settings PRIMARY KEY (setting_key),
    CONSTRAINT ck_system_settings_type CHECK (value_type IN ('text', 'integer', 'decimal', 'boolean'))
);

-- ==================================================
-- SafeRoute Database
-- File: 02_system_core.sql
-- Purpose: Schema version history, the write lock and
--          application settings
-- Dependencies: 01_database.sql
-- ==================================================
-- All times in SafeRouteDB are stored in UTC.

USE SafeRouteDB;

-- One row per schema file, migration or seed applied by setup.py.
CREATE TABLE IF NOT EXISTS schema_migrations (
    migration_id     INT          NOT NULL AUTO_INCREMENT,
    script_kind      VARCHAR(16)  NOT NULL,
    script_name      VARCHAR(120) NOT NULL,
    checksum_sha256  CHAR(64)     NOT NULL,
    status           VARCHAR(16)  NOT NULL DEFAULT 'completed',
    applied_at       DATETIME(3)  NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
    execution_ms     INT          NULL,
    CONSTRAINT pk_schema_migrations PRIMARY KEY (migration_id),
    CONSTRAINT uq_schema_migrations_script UNIQUE (script_kind, script_name),
    CONSTRAINT ck_schema_migrations_kind CHECK (script_kind IN ('schema', 'migration', 'seed')),
    CONSTRAINT ck_schema_migrations_status CHECK (status IN ('started', 'completed', 'skipped'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Version-controlled history of applied database scripts';

-- Every write transaction locks this single row first (SELECT ... FOR UPDATE),
-- so dispatches that compete for the last ambulance or bed run one at a time.
CREATE TABLE IF NOT EXISTS write_lock (
    lock_id  TINYINT NOT NULL,
    CONSTRAINT pk_write_lock PRIMARY KEY (lock_id),
    CONSTRAINT ck_write_lock_single_row CHECK (lock_id = 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Single row that serializes write transactions';

INSERT IGNORE INTO write_lock (lock_id) VALUES (1);

-- Workspace configuration: routing model, graph revision, service area.
CREATE TABLE IF NOT EXISTS system_settings (
    setting_key    VARCHAR(48)  NOT NULL,
    setting_value  VARCHAR(160) NOT NULL,
    value_type     VARCHAR(16)  NOT NULL DEFAULT 'text',
    description    VARCHAR(255) NULL,
    updated_at     DATETIME(3)  NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
    updated_by     VARCHAR(40)  NULL,
    CONSTRAINT pk_system_settings PRIMARY KEY (setting_key),
    CONSTRAINT ck_system_settings_type CHECK (value_type IN ('text', 'integer', 'decimal', 'boolean'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Key/value application settings';

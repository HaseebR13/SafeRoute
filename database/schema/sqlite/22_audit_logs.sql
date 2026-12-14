-- ==================================================
-- SafeRoute Database (SQLite version)
-- File: 22_audit_logs.sql
-- Purpose: Audit trail of user and system actions
-- Dependencies: 02_system_core.sql
-- ==================================================
-- actor_username is plain text so entries survive account changes and
-- can name the 'system' actor. Passwords, hashes, tokens and
-- unnecessary personal data are never written here.

CREATE TABLE IF NOT EXISTS audit_logs (
    audit_id        INTEGER      NOT NULL,
    occurred_at     TEXT         NOT NULL,
    actor_username  VARCHAR(40)  NOT NULL,
    action          VARCHAR(48)  NOT NULL,
    entity_type     VARCHAR(24)  NOT NULL,
    entity_id       VARCHAR(64)  NOT NULL,
    old_value       TEXT         NULL,
    new_value       TEXT         NULL,
    outcome         VARCHAR(10)  NOT NULL DEFAULT 'Success',
    detail          VARCHAR(500) NOT NULL,
    CONSTRAINT pk_audit_logs PRIMARY KEY (audit_id),
    CONSTRAINT ck_audit_logs_entity CHECK (entity_type IN
        ('incident', 'ambulance', 'hospital', 'road_segment', 'user', 'assistant', 'map', 'traffic', 'system')),
    CONSTRAINT ck_audit_logs_outcome CHECK (outcome IN ('Success', 'Denied', 'Failed')),
    CONSTRAINT ck_audit_logs_json CHECK ((old_value IS NULL OR json_valid(old_value)) AND (new_value IS NULL OR json_valid(new_value)))
);

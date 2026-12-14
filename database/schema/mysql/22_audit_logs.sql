-- ==================================================
-- SafeRoute Database
-- File: 22_audit_logs.sql
-- Purpose: Audit trail of user and system actions
-- Dependencies: 02_system_core.sql
-- ==================================================
-- actor_username is plain text so entries survive account changes and
-- can name the 'system' actor. Passwords, hashes, tokens and
-- unnecessary personal data are never written here.

USE SafeRouteDB;

CREATE TABLE IF NOT EXISTS audit_logs (
    audit_id        BIGINT       NOT NULL AUTO_INCREMENT,
    occurred_at     DATETIME(3)  NOT NULL,
    actor_username  VARCHAR(40)  NOT NULL,
    action          VARCHAR(48)  NOT NULL,
    entity_type     VARCHAR(24)  NOT NULL,
    entity_id       VARCHAR(64)  NOT NULL,
    old_value       JSON         NULL,
    new_value       JSON         NULL,
    outcome         VARCHAR(10)  NOT NULL DEFAULT 'Success',
    detail          VARCHAR(500) NOT NULL,
    CONSTRAINT pk_audit_logs PRIMARY KEY (audit_id),
    CONSTRAINT ck_audit_logs_entity CHECK (entity_type IN
        ('incident', 'ambulance', 'hospital', 'road_segment', 'user', 'assistant', 'map', 'traffic', 'system')),
    CONSTRAINT ck_audit_logs_outcome CHECK (outcome IN ('Success', 'Denied', 'Failed')),
    CONSTRAINT ck_audit_logs_json CHECK ((old_value IS NULL OR JSON_VALID(old_value)) AND (new_value IS NULL OR JSON_VALID(new_value)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Who did what to which record, and when';

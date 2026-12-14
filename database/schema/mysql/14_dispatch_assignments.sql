-- ==================================================
-- SafeRoute Database
-- File: 14_dispatch_assignments.sql
-- Purpose: Confirmed dispatch decisions, hospital responses
--          and idempotency receipts
-- Dependencies: 06_ambulances.sql
--               07_hospitals.sql
--               12_emergency_incidents.sql
-- ==================================================

USE SafeRouteDB;

-- Append-only: one row per confirmed assignment, never updated.
-- The system recommends; the dispatcher decides. Both are stored, so
-- every manual override is visible.
CREATE TABLE IF NOT EXISTS dispatch_assignments (
    assignment_id                    BIGINT        NOT NULL AUTO_INCREMENT,
    incident_id                      VARCHAR(32)   NOT NULL,
    revision                         INT           NOT NULL,
    assignment_type                  VARCHAR(20)   NOT NULL,
    ambulance_id                     VARCHAR(48)   NOT NULL,
    hospital_id                      VARCHAR(48)   NOT NULL,
    recommended_ambulance_id         VARCHAR(48)   NULL,
    recommended_hospital_id          VARCHAR(48)   NULL,
    dispatcher_username              VARCHAR(40)   NOT NULL,
    is_override                      BOOLEAN       NOT NULL DEFAULT FALSE,
    override_reason                  VARCHAR(200)  NULL,
    confirmed_at                     DATETIME(3)   NOT NULL,
    estimated_pickup_minutes         DECIMAL(8, 2) NULL,
    estimated_hospital_minutes       DECIMAL(8, 2) NULL,
    available_beds_at_confirmation   SMALLINT      NULL,
    selection_snapshot               JSON          NOT NULL,
    CONSTRAINT pk_dispatch_assignments PRIMARY KEY (assignment_id),
    CONSTRAINT uq_dispatch_assignments_revision UNIQUE (incident_id, revision),
    CONSTRAINT fk_dispatch_assignments_incident FOREIGN KEY (incident_id) REFERENCES incidents (incident_id),
    CONSTRAINT fk_dispatch_assignments_ambulance FOREIGN KEY (ambulance_id) REFERENCES ambulances (ambulance_id),
    CONSTRAINT fk_dispatch_assignments_hospital FOREIGN KEY (hospital_id) REFERENCES hospitals (hospital_id),
    CONSTRAINT fk_dispatch_assignments_rec_ambulance FOREIGN KEY (recommended_ambulance_id) REFERENCES ambulances (ambulance_id),
    CONSTRAINT fk_dispatch_assignments_rec_hospital FOREIGN KEY (recommended_hospital_id) REFERENCES hospitals (hospital_id),
    CONSTRAINT ck_dispatch_assignments_type CHECK (assignment_type IN ('Initial', 'Reassignment', 'HospitalReselection')),
    CONSTRAINT ck_dispatch_assignments_override CHECK (is_override IN (0, 1) AND (is_override = 0 OR override_reason IS NOT NULL)),
    CONSTRAINT ck_dispatch_assignments_minutes CHECK ((estimated_pickup_minutes IS NULL OR estimated_pickup_minutes >= 0)
        AND (estimated_hospital_minutes IS NULL OR estimated_hospital_minutes >= 0)),
    CONSTRAINT ck_dispatch_assignments_json CHECK (JSON_VALID(selection_snapshot))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Dispatch decisions and reassignment history';

-- Replaces the old declined table and also records acceptances.
CREATE TABLE IF NOT EXISTS hospital_responses (
    response_id    BIGINT      NOT NULL AUTO_INCREMENT,
    incident_id    VARCHAR(32) NOT NULL,
    hospital_id    VARCHAR(48) NOT NULL,
    assignment_id  BIGINT      NULL,
    response       VARCHAR(10) NOT NULL,
    responded_at   DATETIME(3) NOT NULL,
    responded_by   VARCHAR(40) NULL,
    CONSTRAINT pk_hospital_responses PRIMARY KEY (response_id),
    CONSTRAINT fk_hospital_responses_incident FOREIGN KEY (incident_id) REFERENCES incidents (incident_id),
    CONSTRAINT fk_hospital_responses_hospital FOREIGN KEY (hospital_id) REFERENCES hospitals (hospital_id),
    CONSTRAINT fk_hospital_responses_assignment FOREIGN KEY (assignment_id) REFERENCES dispatch_assignments (assignment_id),
    CONSTRAINT ck_hospital_responses_response CHECK (response IN ('Accepted', 'Rejected'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Hospital acceptance and rejection history';

-- Retrying a register or confirm request with the same action key
-- returns the first result instead of acting twice.
CREATE TABLE IF NOT EXISTS request_receipts (
    username    VARCHAR(40)  NOT NULL,
    action_key  VARCHAR(64)  NOT NULL,
    operation   VARCHAR(128) NOT NULL,
    result_id   VARCHAR(32)  NOT NULL,
    created_at  DATETIME(3)  NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
    CONSTRAINT pk_request_receipts PRIMARY KEY (username, action_key),
    CONSTRAINT fk_request_receipts_incident FOREIGN KEY (result_id) REFERENCES incidents (incident_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Idempotency keys for register and confirm requests';

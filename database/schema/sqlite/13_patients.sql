-- ==================================================
-- SafeRoute Database (SQLite version)
-- File: 13_patients.sql
-- Purpose: Optional patient records linked to incidents
-- Dependencies: 03_locations.sql
--               12_emergency_incidents.sql
-- ==================================================
-- Unidentified patients are normal rows with is_identified = 0 and
-- every personal column NULL. Development data is synthetic only.
-- Reports use vw_patient_summary, which hides names and contacts.

CREATE TABLE IF NOT EXISTS patients (
    patient_id                INTEGER      NOT NULL,
    incident_id               VARCHAR(32)  NOT NULL,
    is_identified             INTEGER      NOT NULL DEFAULT 0,
    full_name                 VARCHAR(100) NULL,
    age_years                 TINYINT      NULL,
    age_is_estimate           INTEGER      NOT NULL DEFAULT 1,
    gender                    VARCHAR(8)   NULL,
    emergency_contact_name    VARCHAR(100) NULL,
    emergency_contact_phone   VARCHAR(20)  NULL,
    pickup_location_id        VARCHAR(48)  NOT NULL,
    hospital_admission_ref    VARCHAR(32)  NULL,
    triage_notes              VARCHAR(300) NULL,
    created_at                TEXT         NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    CONSTRAINT pk_patients PRIMARY KEY (patient_id),
    CONSTRAINT fk_patients_incident FOREIGN KEY (incident_id) REFERENCES incidents (incident_id),
    CONSTRAINT fk_patients_pickup FOREIGN KEY (pickup_location_id) REFERENCES locations (location_id),
    CONSTRAINT ck_patients_flags CHECK (is_identified IN (0, 1) AND age_is_estimate IN (0, 1)),
    CONSTRAINT ck_patients_age CHECK (age_years IS NULL OR age_years BETWEEN 0 AND 120),
    CONSTRAINT ck_patients_gender CHECK (gender IS NULL OR gender IN ('Female', 'Male', 'Other')),
    CONSTRAINT ck_patients_unidentified CHECK (is_identified = 1 OR full_name IS NULL)
);

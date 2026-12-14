-- ==================================================
-- SafeRoute Database (SQLite version)
-- File: 15_hospital_reservations.sql
-- Purpose: Beds held for SafeRoute patients
-- Dependencies: 08_hospital_capacity.sql
--               12_emergency_incidents.sql
--               13_patients.sql
--               14_dispatch_assignments.sql
-- ==================================================
-- Reserved -> Admitted (patient arrived), or Released / Rejected.
-- Reserved and Admitted rows count against available beds.
-- trg_prevent_negative_beds refuses a reservation when no bed is free.

CREATE TABLE IF NOT EXISTS bed_reservations (
    reservation_id         INTEGER      NOT NULL,
    incident_id            VARCHAR(32)  NOT NULL,
    assignment_id          BIGINT       NULL,
    hospital_id            VARCHAR(48)  NOT NULL,
    bed_category_code      VARCHAR(16)  NOT NULL,
    required_bed_category  VARCHAR(16)  NOT NULL,
    patient_id             INT          NULL,
    status                 VARCHAR(10)  NOT NULL DEFAULT 'Reserved',
    reserved_at            TEXT         NOT NULL,
    admitted_at            TEXT         NULL,
    released_at            TEXT         NULL,
    release_reason         VARCHAR(100) NULL,
    CONSTRAINT pk_bed_reservations PRIMARY KEY (reservation_id),
    CONSTRAINT fk_bed_reservations_incident FOREIGN KEY (incident_id) REFERENCES incidents (incident_id),
    CONSTRAINT fk_bed_reservations_assignment FOREIGN KEY (assignment_id) REFERENCES dispatch_assignments (assignment_id),
    CONSTRAINT fk_bed_reservations_capacity FOREIGN KEY (hospital_id, bed_category_code)
        REFERENCES hospital_bed_capacity (hospital_id, bed_category_code),
    CONSTRAINT fk_bed_reservations_required FOREIGN KEY (required_bed_category) REFERENCES bed_categories (bed_category_code),
    CONSTRAINT fk_bed_reservations_patient FOREIGN KEY (patient_id) REFERENCES patients (patient_id),
    CONSTRAINT ck_bed_reservations_status CHECK (status IN ('Reserved', 'Admitted', 'Released', 'Rejected')),
    CONSTRAINT ck_bed_reservations_admitted CHECK (status <> 'Admitted' OR admitted_at IS NOT NULL),
    CONSTRAINT ck_bed_reservations_released CHECK (status NOT IN ('Released', 'Rejected') OR released_at IS NOT NULL),
    CONSTRAINT ck_bed_reservations_times CHECK ((admitted_at IS NULL OR admitted_at >= reserved_at)
        AND (released_at IS NULL OR released_at >= reserved_at))
);

-- At most one bed held per incident (partial unique index).
CREATE UNIQUE INDEX IF NOT EXISTS uq_bed_reservations_active_incident
    ON bed_reservations (incident_id)
    WHERE status IN ('Reserved', 'Admitted');

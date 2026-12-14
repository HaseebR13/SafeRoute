-- ==================================================
-- SafeRoute Database
-- File: 16_journey_tracking.sql
-- Purpose: The two legs of every journey with their actual
--          start and finish times
-- Dependencies: 03_locations.sql
--               06_ambulances.sql
--               12_emergency_incidents.sql
--               14_dispatch_assignments.sql
-- ==================================================
-- ToPatient: ambulance position -> incident location (EnRoute .. AtScene)
-- ToHospital: incident location -> hospital (Transporting .. HospitalArrived)
-- Actual minutes are derived from the two times (vw_completed_incidents).

USE SafeRouteDB;

CREATE TABLE IF NOT EXISTS journey_legs (
    leg_id                   BIGINT      NOT NULL AUTO_INCREMENT,
    incident_id              VARCHAR(32) NOT NULL,
    assignment_id            BIGINT      NULL,
    leg_type                 VARCHAR(12) NOT NULL,
    ambulance_id             VARCHAR(48) NOT NULL,
    origin_location_id       VARCHAR(48) NOT NULL,
    destination_location_id  VARCHAR(48) NOT NULL,
    started_at               DATETIME(3) NOT NULL,
    completed_at             DATETIME(3) NULL,
    outcome                  VARCHAR(12) NULL,
    CONSTRAINT pk_journey_legs PRIMARY KEY (leg_id),
    CONSTRAINT fk_journey_legs_incident FOREIGN KEY (incident_id) REFERENCES incidents (incident_id),
    CONSTRAINT fk_journey_legs_assignment FOREIGN KEY (assignment_id) REFERENCES dispatch_assignments (assignment_id),
    CONSTRAINT fk_journey_legs_ambulance FOREIGN KEY (ambulance_id) REFERENCES ambulances (ambulance_id),
    CONSTRAINT fk_journey_legs_origin FOREIGN KEY (origin_location_id) REFERENCES locations (location_id),
    CONSTRAINT fk_journey_legs_destination FOREIGN KEY (destination_location_id) REFERENCES locations (location_id),
    CONSTRAINT ck_journey_legs_type CHECK (leg_type IN ('ToPatient', 'ToHospital')),
    CONSTRAINT ck_journey_legs_outcome CHECK (outcome IS NULL OR outcome IN ('Completed', 'Cancelled')),
    CONSTRAINT ck_journey_legs_finish CHECK ((completed_at IS NULL) = (outcome IS NULL)),
    CONSTRAINT ck_journey_legs_times CHECK (completed_at IS NULL OR completed_at >= started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Actual journey legs (ambulance to patient, patient to hospital)';

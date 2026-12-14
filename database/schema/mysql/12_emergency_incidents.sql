-- ==================================================
-- SafeRoute Database
-- File: 12_emergency_incidents.sql
-- Purpose: Incident categories, emergency types, severity
--          levels, statuses, incidents and their timeline
-- Dependencies: 03_locations.sql
--               06_ambulances.sql
--               07_hospitals.sql
--               08_hospital_capacity.sql
-- ==================================================
-- Lifecycle (unchanged): Registered -> Assigned -> EnRoute -> AtScene
--   -> Transporting -> HospitalArrived -> Closed, or Cancelled.

USE SafeRouteDB;

CREATE TABLE IF NOT EXISTS incident_categories (
    category_code  VARCHAR(16) NOT NULL,
    category_name  VARCHAR(48) NOT NULL,
    CONSTRAINT pk_incident_categories PRIMARY KEY (category_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Broad groups of emergency types';

INSERT IGNORE INTO incident_categories (category_code, category_name) VALUES
    ('TRAUMA',   'Trauma and injury'),
    ('MEDICAL',  'Medical'),
    ('FIRE',     'Fire and burns'),
    ('TRANSFER', 'Interfacility transfer'),
    ('OTHER',    'Other');

-- emergency_type keeps the exact strings the API and UI already use.
-- required_bed_category decides which bed a dispatch reserves.
CREATE TABLE IF NOT EXISTS emergency_types (
    emergency_type         VARCHAR(64)  NOT NULL,
    category_code          VARCHAR(16)  NOT NULL,
    required_bed_category  VARCHAR(16)  NOT NULL,
    description            VARCHAR(200) NOT NULL,
    sort_order             TINYINT      NOT NULL,
    is_active              BOOLEAN      NOT NULL DEFAULT TRUE,
    CONSTRAINT pk_emergency_types PRIMARY KEY (emergency_type),
    CONSTRAINT fk_emergency_types_category FOREIGN KEY (category_code) REFERENCES incident_categories (category_code),
    CONSTRAINT fk_emergency_types_bed FOREIGN KEY (required_bed_category) REFERENCES bed_categories (bed_category_code),
    CONSTRAINT ck_emergency_types_active CHECK (is_active IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Incident types offered to dispatchers';

INSERT IGNORE INTO emergency_types (emergency_type, category_code, required_bed_category, description, sort_order) VALUES
    ('Road collision',         'TRAUMA',   'TRAUMA',     'Traffic accident with injuries',            1),
    ('Medical emergency',      'MEDICAL',  'GENERAL_ER', 'Sudden illness',                            2),
    ('Cardiac emergency',      'MEDICAL',  'CARDIAC',    'Chest pain, cardiac arrest or stroke signs', 3),
    ('Paediatric emergency',   'MEDICAL',  'PAEDIATRIC', 'Emergency involving a child',               4),
    ('Fire response',          'FIRE',     'TRAUMA',     'Fire with burns or smoke inhalation',       5),
    ('Interfacility transfer', 'TRANSFER', 'GENERAL_ER', 'Patient moved between facilities',          6),
    ('Other emergency',        'OTHER',    'GENERAL_ER', 'Anything else',                             7);

-- Higher number = more urgent (the dispatch queue serves 5 first).
CREATE TABLE IF NOT EXISTS severity_levels (
    severity_level           TINYINT     NOT NULL,
    level_name               VARCHAR(24) NOT NULL,
    target_response_minutes  SMALLINT    NOT NULL,
    CONSTRAINT pk_severity_levels PRIMARY KEY (severity_level),
    CONSTRAINT ck_severity_levels_range CHECK (severity_level BETWEEN 1 AND 5),
    CONSTRAINT ck_severity_levels_target CHECK (target_response_minutes > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Priority levels with response-time targets';

INSERT IGNORE INTO severity_levels (severity_level, level_name, target_response_minutes) VALUES
    (1, 'Minor',    45),
    (2, 'Standard', 30),
    (3, 'Urgent',   20),
    (4, 'Serious',  12),
    (5, 'Critical',  8);

-- is_active: an ambulance is committed to the incident.
CREATE TABLE IF NOT EXISTS incident_statuses (
    status_code  VARCHAR(24) NOT NULL,
    status_name  VARCHAR(40) NOT NULL,
    sort_order   TINYINT     NOT NULL,
    is_active    BOOLEAN     NOT NULL,
    is_terminal  BOOLEAN     NOT NULL,
    CONSTRAINT pk_incident_statuses PRIMARY KEY (status_code),
    CONSTRAINT ck_incident_statuses_flags CHECK (is_active IN (0, 1) AND is_terminal IN (0, 1)
        AND NOT (is_active = 1 AND is_terminal = 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Incident lifecycle states';

INSERT IGNORE INTO incident_statuses (status_code, status_name, sort_order, is_active, is_terminal) VALUES
    ('Registered',      'Registered',        1, 0, 0),
    ('Assigned',        'Assigned',          2, 1, 0),
    ('EnRoute',         'En route',          3, 1, 0),
    ('AtScene',         'At scene',          4, 1, 0),
    ('Transporting',    'Transporting',      5, 1, 0),
    ('HospitalArrived', 'Hospital arrived',  6, 1, 0),
    ('Closed',          'Closed',            7, 0, 1),
    ('Cancelled',       'Cancelled',         8, 0, 1);

-- incident_id keeps the existing IDs (SR-0001).
-- assigned_ambulance_id / destination_hospital_id hold the CURRENT
-- assignment; dispatch_assignments keeps every revision.
-- route_snapshot is the exact plan returned by the API (intentional
-- denormalization; route_plans holds the same data in rows).
-- registered_by / updated_by are usernames kept as text: practice
-- guests and the 'system' actor have no account row.
CREATE TABLE IF NOT EXISTS incidents (
    incident_id              VARCHAR(32)  NOT NULL,
    location_id              VARCHAR(48)  NOT NULL,
    emergency_type           VARCHAR(64)  NOT NULL,
    severity_level           TINYINT      NOT NULL,
    status_code              VARCHAR(24)  NOT NULL DEFAULT 'Registered',
    hospital_decision        VARCHAR(12)  NOT NULL DEFAULT 'None',
    caller_name              VARCHAR(100) NULL,
    caller_phone             VARCHAR(20)  NULL,
    description              VARCHAR(500) NULL,
    registered_by            VARCHAR(40)  NULL,
    registered_at            DATETIME(3)  NOT NULL,
    assigned_at              DATETIME(3)  NULL,
    at_scene_at              DATETIME(3)  NULL,
    completed_at             DATETIME(3)  NULL,
    cancellation_reason      VARCHAR(200) NULL,
    assigned_ambulance_id    VARCHAR(48)  NULL,
    destination_hospital_id  VARCHAR(48)  NULL,
    revision                 INT          NOT NULL DEFAULT 1,
    route_snapshot           JSON         NULL,
    updated_at               DATETIME(3)  NOT NULL,
    updated_by               VARCHAR(40)  NULL,
    -- Holds the ambulance only while the incident is active. The UNIQUE
    -- index on it stops one ambulance serving two active incidents
    -- (MySQL has no partial indexes, so a generated column is used).
    active_ambulance_id      VARCHAR(48)  GENERATED ALWAYS AS (
        CASE WHEN status_code IN ('Assigned', 'EnRoute', 'AtScene', 'Transporting', 'HospitalArrived')
             THEN assigned_ambulance_id END) STORED,
    CONSTRAINT pk_incidents PRIMARY KEY (incident_id),
    CONSTRAINT uq_incidents_active_ambulance UNIQUE (active_ambulance_id),
    CONSTRAINT fk_incidents_location FOREIGN KEY (location_id) REFERENCES locations (location_id),
    CONSTRAINT fk_incidents_type FOREIGN KEY (emergency_type) REFERENCES emergency_types (emergency_type),
    CONSTRAINT fk_incidents_severity FOREIGN KEY (severity_level) REFERENCES severity_levels (severity_level),
    CONSTRAINT fk_incidents_status FOREIGN KEY (status_code) REFERENCES incident_statuses (status_code),
    CONSTRAINT fk_incidents_ambulance FOREIGN KEY (assigned_ambulance_id) REFERENCES ambulances (ambulance_id),
    CONSTRAINT fk_incidents_hospital FOREIGN KEY (destination_hospital_id) REFERENCES hospitals (hospital_id),
    CONSTRAINT ck_incidents_decision CHECK (hospital_decision IN ('None', 'Awaiting', 'Accepted', 'Reselect')),
    CONSTRAINT ck_incidents_revision CHECK (revision >= 1),
    CONSTRAINT ck_incidents_assignment CHECK (status_code IN ('Registered', 'Cancelled') OR assigned_ambulance_id IS NOT NULL),
    CONSTRAINT ck_incidents_completed CHECK (completed_at IS NULL OR completed_at >= registered_at),
    CONSTRAINT ck_incidents_route_json CHECK (route_snapshot IS NULL OR JSON_VALID(route_snapshot))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Emergency incidents and their current assignment';

-- Written only by trg_incident_status_history.
CREATE TABLE IF NOT EXISTS incident_status_history (
    history_id         BIGINT      NOT NULL AUTO_INCREMENT,
    incident_id        VARCHAR(32) NOT NULL,
    old_status_code    VARCHAR(24) NULL,
    new_status_code    VARCHAR(24) NOT NULL,
    hospital_decision  VARCHAR(12) NOT NULL,
    changed_at         DATETIME(3) NOT NULL,
    changed_by         VARCHAR(40) NULL,
    CONSTRAINT pk_incident_status_history PRIMARY KEY (history_id),
    CONSTRAINT fk_incident_status_history_incident FOREIGN KEY (incident_id) REFERENCES incidents (incident_id),
    CONSTRAINT fk_incident_status_history_status FOREIGN KEY (new_status_code) REFERENCES incident_statuses (status_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Incident timeline: every status change with who and when';

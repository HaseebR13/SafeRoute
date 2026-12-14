-- ==================================================
-- SafeRoute Database
-- File: 06_ambulances.sql
-- Purpose: Fleet management: ambulance types, statuses,
--          vehicles, equipment, maintenance and history
-- Dependencies: 03_locations.sql
--               05_ambulance_stations.sql
-- ==================================================

USE SafeRouteDB;

CREATE TABLE IF NOT EXISTS ambulance_types (
    ambulance_type_code  VARCHAR(16)  NOT NULL,
    type_name            VARCHAR(60)  NOT NULL,
    description          VARCHAR(200) NOT NULL,
    minimum_crew         TINYINT      NOT NULL,
    CONSTRAINT pk_ambulance_types PRIMARY KEY (ambulance_type_code),
    CONSTRAINT ck_ambulance_types_crew CHECK (minimum_crew BETWEEN 1 AND 6)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Ambulance categories';

INSERT IGNORE INTO ambulance_types (ambulance_type_code, type_name, description, minimum_crew) VALUES
    ('BLS', 'Basic Life Support',    'Oxygen, first aid and stretcher; driver and EMT', 2),
    ('ALS', 'Advanced Life Support', 'Cardiac monitor, defibrillator and drugs; paramedic on board', 2),
    ('PTS', 'Patient Transport',     'Non-emergency transfers between facilities', 1);

-- is_dispatchable: may receive a new incident.
-- is_on_incident: is serving an incident right now.
CREATE TABLE IF NOT EXISTS ambulance_statuses (
    status_code      VARCHAR(16) NOT NULL,
    status_name      VARCHAR(40) NOT NULL,
    is_dispatchable  BOOLEAN     NOT NULL,
    is_on_incident   BOOLEAN     NOT NULL,
    sort_order       TINYINT     NOT NULL,
    CONSTRAINT pk_ambulance_statuses PRIMARY KEY (status_code),
    CONSTRAINT ck_ambulance_statuses_flags CHECK (is_dispatchable IN (0, 1) AND is_on_incident IN (0, 1)
        AND NOT (is_dispatchable = 1 AND is_on_incident = 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Operational statuses of an ambulance';

INSERT IGNORE INTO ambulance_statuses (status_code, status_name, is_dispatchable, is_on_incident, sort_order) VALUES
    ('Available',    'Available',         1, 0, 1),
    ('Assigned',     'Assigned',          0, 1, 2),
    ('EnRoute',      'En route to scene', 0, 1, 3),
    ('AtScene',      'At scene',          0, 1, 4),
    ('Transporting', 'Transporting',      0, 1, 5),
    ('AtHospital',   'At hospital',       0, 1, 6),
    ('Maintenance',  'Under maintenance', 0, 0, 7),
    ('Offline',      'Offline',           0, 0, 8);

-- ambulance_id keeps the existing IDs (AMB-01).
CREATE TABLE IF NOT EXISTS ambulances (
    ambulance_id          VARCHAR(48)  NOT NULL,
    call_sign             VARCHAR(100) NOT NULL,
    registration_number   VARCHAR(16)  NULL,
    vehicle_model         VARCHAR(60)  NULL,
    model_year            SMALLINT     NULL,
    ambulance_type_code   VARCHAR(16)  NOT NULL DEFAULT 'BLS',
    home_station_id       INT          NULL,
    status_code           VARCHAR(16)  NOT NULL DEFAULT 'Available',
    current_location_id   VARCHAR(48)  NOT NULL,
    location_updated_at   DATETIME(3)  NOT NULL,
    fuel_level_percent    TINYINT      NULL,
    status_updated_at     DATETIME(3)  NOT NULL,
    status_updated_by     VARCHAR(40)  NULL,
    created_at            DATETIME(3)  NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
    CONSTRAINT pk_ambulances PRIMARY KEY (ambulance_id),
    CONSTRAINT uq_ambulances_registration UNIQUE (registration_number),
    CONSTRAINT fk_ambulances_type FOREIGN KEY (ambulance_type_code) REFERENCES ambulance_types (ambulance_type_code),
    CONSTRAINT fk_ambulances_station FOREIGN KEY (home_station_id) REFERENCES ambulance_stations (station_id),
    CONSTRAINT fk_ambulances_status FOREIGN KEY (status_code) REFERENCES ambulance_statuses (status_code),
    CONSTRAINT fk_ambulances_location FOREIGN KEY (current_location_id) REFERENCES locations (location_id),
    CONSTRAINT ck_ambulances_fuel CHECK (fuel_level_percent BETWEEN 0 AND 100),
    CONSTRAINT ck_ambulances_year CHECK (model_year BETWEEN 1990 AND 2100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Fleet vehicles with their current status and position';

CREATE TABLE IF NOT EXISTS equipment_types (
    equipment_code  VARCHAR(24)  NOT NULL,
    equipment_name  VARCHAR(80)  NOT NULL,
    category        VARCHAR(24)  NOT NULL,
    CONSTRAINT pk_equipment_types PRIMARY KEY (equipment_code),
    CONSTRAINT ck_equipment_types_category CHECK (category IN ('Cardiac', 'Airway', 'Trauma', 'Transport', 'Monitoring'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Kinds of medical equipment carried by ambulances';

INSERT IGNORE INTO equipment_types (equipment_code, equipment_name, category) VALUES
    ('AED',          'Automated external defibrillator', 'Cardiac'),
    ('CARDIAC_MON',  'Cardiac monitor',                  'Monitoring'),
    ('OXYGEN',       'Oxygen cylinder',                  'Airway'),
    ('VENTILATOR',   'Transport ventilator',             'Airway'),
    ('SUCTION',      'Suction unit',                     'Airway'),
    ('SPINE_BOARD',  'Spine board',                      'Trauma'),
    ('TRAUMA_KIT',   'Trauma and bleeding control kit',  'Trauma'),
    ('STRETCHER',    'Stretcher',                        'Transport'),
    ('PULSE_OXI',    'Pulse oximeter',                   'Monitoring');

-- Many-to-many: an ambulance carries many equipment types and
-- an equipment type is carried by many ambulances.
CREATE TABLE IF NOT EXISTS ambulance_equipment (
    ambulance_id     VARCHAR(48) NOT NULL,
    equipment_code   VARCHAR(24) NOT NULL,
    quantity         SMALLINT    NOT NULL DEFAULT 1,
    last_checked_on  DATE        NULL,
    CONSTRAINT pk_ambulance_equipment PRIMARY KEY (ambulance_id, equipment_code),
    CONSTRAINT fk_ambulance_equipment_ambulance FOREIGN KEY (ambulance_id) REFERENCES ambulances (ambulance_id),
    CONSTRAINT fk_ambulance_equipment_type FOREIGN KEY (equipment_code) REFERENCES equipment_types (equipment_code),
    CONSTRAINT ck_ambulance_equipment_quantity CHECK (quantity > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Equipment carried by each ambulance';

-- The last maintenance date is derived from this table (vw_ambulance_status).
CREATE TABLE IF NOT EXISTS ambulance_maintenance (
    maintenance_id    INT            NOT NULL AUTO_INCREMENT,
    ambulance_id      VARCHAR(48)    NOT NULL,
    maintenance_type  VARCHAR(16)    NOT NULL,
    started_at        DATETIME(3)    NOT NULL,
    completed_at      DATETIME(3)    NULL,
    odometer_km       INT            NULL,
    cost_pkr          DECIMAL(10, 2) NULL,
    notes             VARCHAR(300)   NULL,
    CONSTRAINT pk_ambulance_maintenance PRIMARY KEY (maintenance_id),
    CONSTRAINT fk_ambulance_maintenance_ambulance FOREIGN KEY (ambulance_id) REFERENCES ambulances (ambulance_id),
    CONSTRAINT ck_ambulance_maintenance_type CHECK (maintenance_type IN ('Scheduled', 'Repair', 'Inspection', 'Cleaning')),
    CONSTRAINT ck_ambulance_maintenance_dates CHECK (completed_at IS NULL OR completed_at >= started_at),
    CONSTRAINT ck_ambulance_maintenance_cost CHECK (cost_pkr IS NULL OR cost_pkr >= 0),
    CONSTRAINT ck_ambulance_maintenance_odometer CHECK (odometer_km IS NULL OR odometer_km >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Maintenance jobs per ambulance';

-- Written only by trg_ambulance_status_history.
CREATE TABLE IF NOT EXISTS ambulance_status_history (
    history_id       BIGINT      NOT NULL AUTO_INCREMENT,
    ambulance_id     VARCHAR(48) NOT NULL,
    old_status_code  VARCHAR(16) NULL,
    new_status_code  VARCHAR(16) NOT NULL,
    changed_at       DATETIME(3) NOT NULL,
    changed_by       VARCHAR(40) NULL,
    CONSTRAINT pk_ambulance_status_history PRIMARY KEY (history_id),
    CONSTRAINT fk_ambulance_status_history_ambulance FOREIGN KEY (ambulance_id) REFERENCES ambulances (ambulance_id),
    CONSTRAINT fk_ambulance_status_history_status FOREIGN KEY (new_status_code) REFERENCES ambulance_statuses (status_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Every change of ambulance status';

-- Written only by trg_ambulance_location_history, and only while the
-- ambulance is on an incident. Kept for 90 days (sp_purge_location_history).
CREATE TABLE IF NOT EXISTS ambulance_location_history (
    history_id    BIGINT      NOT NULL AUTO_INCREMENT,
    ambulance_id  VARCHAR(48) NOT NULL,
    location_id   VARCHAR(48) NOT NULL,
    status_code   VARCHAR(16) NOT NULL,
    recorded_at   DATETIME(3) NOT NULL,
    CONSTRAINT pk_ambulance_location_history PRIMARY KEY (history_id),
    CONSTRAINT fk_ambulance_location_history_ambulance FOREIGN KEY (ambulance_id) REFERENCES ambulances (ambulance_id),
    CONSTRAINT fk_ambulance_location_history_location FOREIGN KEY (location_id) REFERENCES locations (location_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Positions reported during active incidents';

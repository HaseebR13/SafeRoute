-- ==================================================
-- SafeRoute Database
-- File: 08_hospital_capacity.sql
-- Purpose: Bed categories, declared bed capacity per
--          hospital and category, and its history
-- Dependencies: 07_hospitals.sql
-- ==================================================
-- Single source of truth for free beds:
--   available = total_beds - occupied_beds - out_of_service_beds
--               - active SafeRoute reservations (bed_reservations)
-- computed by vw_hospital_bed_availability. No free-bed counter is stored.

USE SafeRouteDB;

CREATE TABLE IF NOT EXISTS bed_categories (
    bed_category_code  VARCHAR(16)  NOT NULL,
    category_name      VARCHAR(60)  NOT NULL,
    description        VARCHAR(200) NOT NULL,
    sort_order         TINYINT      NOT NULL,
    CONSTRAINT pk_bed_categories PRIMARY KEY (bed_category_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Kinds of emergency beds';

INSERT IGNORE INTO bed_categories (bed_category_code, category_name, description, sort_order) VALUES
    ('GENERAL_ER',  'General emergency bed',    'Default emergency department bed', 1),
    ('TRAUMA',      'Trauma bed',               'Resuscitation bay for injuries and burns', 2),
    ('CARDIAC',     'Cardiac emergency bed',    'Monitored bed for chest pain and cardiac arrest', 3),
    ('ICU',         'Intensive care bed',       'Critical care with ventilation', 4),
    ('PAEDIATRIC',  'Paediatric emergency bed', 'Emergency bed for children', 5);

-- What the hospital declares. occupied_beds counts patients that did not
-- arrive through SafeRoute; SafeRoute patients are counted from bed_reservations.
CREATE TABLE IF NOT EXISTS hospital_bed_capacity (
    hospital_id          VARCHAR(48) NOT NULL,
    bed_category_code    VARCHAR(16) NOT NULL,
    total_beds           SMALLINT    NOT NULL,
    occupied_beds        SMALLINT    NOT NULL DEFAULT 0,
    out_of_service_beds  SMALLINT    NOT NULL DEFAULT 0,
    updated_at           DATETIME(3) NOT NULL,
    updated_by           VARCHAR(40) NULL,
    CONSTRAINT pk_hospital_bed_capacity PRIMARY KEY (hospital_id, bed_category_code),
    CONSTRAINT fk_hospital_bed_capacity_hospital FOREIGN KEY (hospital_id) REFERENCES hospitals (hospital_id),
    CONSTRAINT fk_hospital_bed_capacity_category FOREIGN KEY (bed_category_code) REFERENCES bed_categories (bed_category_code),
    CONSTRAINT ck_hospital_bed_capacity_non_negative CHECK (total_beds >= 0 AND occupied_beds >= 0 AND out_of_service_beds >= 0),
    CONSTRAINT ck_hospital_bed_capacity_within_total CHECK (occupied_beds + out_of_service_beds <= total_beds)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Declared bed capacity per hospital and bed category';

-- Written only by trg_hospital_capacity_history.
CREATE TABLE IF NOT EXISTS hospital_capacity_history (
    history_id               BIGINT      NOT NULL AUTO_INCREMENT,
    hospital_id              VARCHAR(48) NOT NULL,
    bed_category_code        VARCHAR(16) NOT NULL,
    old_total_beds           SMALLINT    NULL,
    new_total_beds           SMALLINT    NOT NULL,
    old_occupied_beds        SMALLINT    NULL,
    new_occupied_beds        SMALLINT    NOT NULL,
    old_out_of_service_beds  SMALLINT    NULL,
    new_out_of_service_beds  SMALLINT    NOT NULL,
    changed_at               DATETIME(3) NOT NULL,
    changed_by               VARCHAR(40) NULL,
    CONSTRAINT pk_hospital_capacity_history PRIMARY KEY (history_id),
    CONSTRAINT fk_hospital_capacity_history_capacity FOREIGN KEY (hospital_id, bed_category_code)
        REFERENCES hospital_bed_capacity (hospital_id, bed_category_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Every change of declared bed capacity';

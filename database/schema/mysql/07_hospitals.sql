-- ==================================================
-- SafeRoute Database
-- File: 07_hospitals.sql
-- Purpose: Hospitals, medical specialties and hospital
--          departments (including emergency departments)
-- Dependencies: 03_locations.sql
-- ==================================================

USE SafeRouteDB;

-- hospital_id keeps the existing IDs (H-01).
-- capacity_updated_at is the version token the capacity form sends back.
CREATE TABLE IF NOT EXISTS hospitals (
    hospital_id          VARCHAR(48)  NOT NULL,
    hospital_name        VARCHAR(100) NOT NULL,
    location_id          VARCHAR(48)  NOT NULL,
    hospital_type        VARCHAR(16)  NOT NULL DEFAULT 'Public',
    phone                VARCHAR(20)  NULL,
    emergency_phone      VARCHAR(20)  NULL,
    address              VARCHAR(200) NULL,
    is_er_open           BOOLEAN      NOT NULL DEFAULT TRUE,
    capacity_updated_at  DATETIME(3)  NOT NULL,
    capacity_updated_by  VARCHAR(40)  NULL,
    created_at           DATETIME(3)  NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
    CONSTRAINT pk_hospitals PRIMARY KEY (hospital_id),
    CONSTRAINT fk_hospitals_location FOREIGN KEY (location_id) REFERENCES locations (location_id),
    CONSTRAINT ck_hospitals_type CHECK (hospital_type IN ('Public', 'Private', 'Teaching', 'Military', 'Trust')),
    CONSTRAINT ck_hospitals_er_open CHECK (is_er_open IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Receiving hospitals';

CREATE TABLE IF NOT EXISTS medical_specialties (
    specialty_code  VARCHAR(24) NOT NULL,
    specialty_name  VARCHAR(80) NOT NULL,
    CONSTRAINT pk_medical_specialties PRIMARY KEY (specialty_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Medical specialties offered by hospitals';

INSERT IGNORE INTO medical_specialties (specialty_code, specialty_name) VALUES
    ('EMERGENCY',       'Emergency medicine'),
    ('TRAUMA',          'Trauma surgery'),
    ('CARDIOLOGY',      'Cardiology'),
    ('PAEDIATRICS',     'Paediatrics'),
    ('NEUROLOGY',       'Neurology'),
    ('BURNS',           'Burns and plastic surgery'),
    ('CRITICAL_CARE',   'Critical care'),
    ('GENERAL_SURGERY', 'General surgery');

-- Many-to-many between hospitals and specialties, with its own
-- attributes. Emergency departments are rows with is_emergency = 1.
CREATE TABLE IF NOT EXISTS hospital_departments (
    department_id    INT          NOT NULL AUTO_INCREMENT,
    hospital_id      VARCHAR(48)  NOT NULL,
    specialty_code   VARCHAR(24)  NOT NULL,
    department_name  VARCHAR(100) NOT NULL,
    is_emergency     BOOLEAN      NOT NULL DEFAULT FALSE,
    phone            VARCHAR(20)  NULL,
    is_open          BOOLEAN      NOT NULL DEFAULT TRUE,
    CONSTRAINT pk_hospital_departments PRIMARY KEY (department_id),
    CONSTRAINT uq_hospital_departments_specialty UNIQUE (hospital_id, specialty_code),
    CONSTRAINT fk_hospital_departments_hospital FOREIGN KEY (hospital_id) REFERENCES hospitals (hospital_id),
    CONSTRAINT fk_hospital_departments_specialty FOREIGN KEY (specialty_code) REFERENCES medical_specialties (specialty_code),
    CONSTRAINT ck_hospital_departments_flags CHECK (is_emergency IN (0, 1) AND is_open IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Departments of each hospital';

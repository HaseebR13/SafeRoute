-- ==================================================
-- SafeRoute Database
-- File: 11_ambulance_staff.sql
-- Purpose: Ambulance crew, driver and paramedic profiles
--          (specialization) and crew shifts
-- Dependencies: 05_ambulance_stations.sql
--               06_ambulances.sql
--               10_users.sql
-- ==================================================

USE SafeRouteDB;

-- Supertype of the EERD specialization Driver / Paramedic / EMT.
CREATE TABLE IF NOT EXISTS staff_members (
    staff_id         INT          NOT NULL AUTO_INCREMENT,
    staff_code       VARCHAR(16)  NOT NULL,
    full_name        VARCHAR(100) NOT NULL,
    staff_type       VARCHAR(12)  NOT NULL,
    phone            VARCHAR(20)  NULL,
    home_station_id  INT          NULL,
    username         VARCHAR(40)  NULL,
    hired_on         DATE         NULL,
    is_active        BOOLEAN      NOT NULL DEFAULT TRUE,
    CONSTRAINT pk_staff_members PRIMARY KEY (staff_id),
    CONSTRAINT uq_staff_members_code UNIQUE (staff_code),
    CONSTRAINT uq_staff_members_username UNIQUE (username),
    CONSTRAINT uq_staff_members_id_type UNIQUE (staff_id, staff_type),
    CONSTRAINT fk_staff_members_station FOREIGN KEY (home_station_id) REFERENCES ambulance_stations (station_id),
    CONSTRAINT fk_staff_members_user FOREIGN KEY (username) REFERENCES users (username),
    CONSTRAINT ck_staff_members_type CHECK (staff_type IN ('Driver', 'Paramedic', 'EMT')),
    CONSTRAINT ck_staff_members_active CHECK (is_active IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Ambulance crew members';

-- Subtype tables. The composite foreign key (staff_id, staff_type) plus
-- the fixed staff_type value make the specialization disjoint: a driver
-- profile can only belong to a staff member whose type is Driver.
CREATE TABLE IF NOT EXISTS driver_profiles (
    staff_id            INT         NOT NULL,
    staff_type          VARCHAR(12) NOT NULL DEFAULT 'Driver',
    licence_number      VARCHAR(24) NOT NULL,
    licence_class       VARCHAR(8)  NOT NULL DEFAULT 'LTV',
    licence_expires_on  DATE        NOT NULL,
    CONSTRAINT pk_driver_profiles PRIMARY KEY (staff_id),
    CONSTRAINT uq_driver_profiles_licence UNIQUE (licence_number),
    CONSTRAINT fk_driver_profiles_staff FOREIGN KEY (staff_id, staff_type) REFERENCES staff_members (staff_id, staff_type),
    CONSTRAINT ck_driver_profiles_type CHECK (staff_type = 'Driver'),
    CONSTRAINT ck_driver_profiles_class CHECK (licence_class IN ('LTV', 'HTV', 'PSV'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Driver-specific details';

CREATE TABLE IF NOT EXISTS paramedic_profiles (
    staff_id                  INT         NOT NULL,
    staff_type                VARCHAR(12) NOT NULL DEFAULT 'Paramedic',
    certification_level       VARCHAR(16) NOT NULL,
    registration_number       VARCHAR(24) NOT NULL,
    certification_expires_on  DATE        NOT NULL,
    CONSTRAINT pk_paramedic_profiles PRIMARY KEY (staff_id),
    CONSTRAINT uq_paramedic_profiles_registration UNIQUE (registration_number),
    CONSTRAINT fk_paramedic_profiles_staff FOREIGN KEY (staff_id, staff_type) REFERENCES staff_members (staff_id, staff_type),
    CONSTRAINT ck_paramedic_profiles_type CHECK (staff_type = 'Paramedic'),
    CONSTRAINT ck_paramedic_profiles_level CHECK (certification_level IN ('Paramedic', 'Critical Care', 'Flight'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Paramedic-specific details';

-- Which staff member crews which ambulance, and when.
CREATE TABLE IF NOT EXISTS staff_shifts (
    shift_id      INT         NOT NULL AUTO_INCREMENT,
    staff_id      INT         NOT NULL,
    ambulance_id  VARCHAR(48) NOT NULL,
    shift_role    VARCHAR(12) NOT NULL,
    starts_at     DATETIME(3) NOT NULL,
    ends_at       DATETIME(3) NOT NULL,
    CONSTRAINT pk_staff_shifts PRIMARY KEY (shift_id),
    CONSTRAINT uq_staff_shifts_start UNIQUE (staff_id, starts_at),
    CONSTRAINT fk_staff_shifts_staff FOREIGN KEY (staff_id) REFERENCES staff_members (staff_id),
    CONSTRAINT fk_staff_shifts_ambulance FOREIGN KEY (ambulance_id) REFERENCES ambulances (ambulance_id),
    CONSTRAINT ck_staff_shifts_role CHECK (shift_role IN ('Driver', 'Paramedic', 'EMT')),
    CONSTRAINT ck_staff_shifts_times CHECK (ends_at > starts_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Crew rosters';

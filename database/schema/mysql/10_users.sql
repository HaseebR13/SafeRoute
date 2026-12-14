-- ==================================================
-- SafeRoute Database
-- File: 10_users.sql
-- Purpose: Login accounts, profiles, sign-in attempts and
--          password change metadata
-- Dependencies: 06_ambulances.sql
--               07_hospitals.sql
--               09_roles_permissions.sql
-- ==================================================
-- Passwords are stored only as PBKDF2 hashes (ASP.NET Core
-- PasswordHasher). No table here ever stores a plaintext password.

USE SafeRouteDB;

-- A Driver account may link one ambulance and a Hospital account one
-- hospital. Two real foreign keys replace the old resource_id column,
-- which pointed at either table and could not be checked.
CREATE TABLE IF NOT EXISTS users (
    username             VARCHAR(40)  NOT NULL,
    role_code            VARCHAR(16)  NOT NULL,
    password_hash        VARCHAR(512) NOT NULL,
    is_active            BOOLEAN      NOT NULL DEFAULT TRUE,
    linked_ambulance_id  VARCHAR(48)  NULL,
    linked_hospital_id   VARCHAR(48)  NULL,
    revision             INT          NOT NULL DEFAULT 1,
    created_at           DATETIME(3)  NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
    updated_at           DATETIME(3)  NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
    deactivated_at       DATETIME(3)  NULL,
    password_changed_at  DATETIME(3)  NULL,
    CONSTRAINT pk_users PRIMARY KEY (username),
    CONSTRAINT fk_users_role FOREIGN KEY (role_code) REFERENCES roles (role_code),
    CONSTRAINT fk_users_ambulance FOREIGN KEY (linked_ambulance_id) REFERENCES ambulances (ambulance_id),
    CONSTRAINT fk_users_hospital FOREIGN KEY (linked_hospital_id) REFERENCES hospitals (hospital_id),
    CONSTRAINT ck_users_active CHECK (is_active IN (0, 1)),
    CONSTRAINT ck_users_revision CHECK (revision >= 1),
    CONSTRAINT ck_users_ambulance_link CHECK (linked_ambulance_id IS NULL OR role_code = 'Driver'),
    CONSTRAINT ck_users_hospital_link CHECK (linked_hospital_id IS NULL OR role_code = 'Hospital'),
    CONSTRAINT ck_users_username CHECK (CHAR_LENGTH(username) BETWEEN 3 AND 40)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Login accounts';

-- One-to-one optional details, kept apart so the login table stays small.
CREATE TABLE IF NOT EXISTS user_profiles (
    username    VARCHAR(40)  NOT NULL,
    full_name   VARCHAR(100) NULL,
    phone       VARCHAR(20)  NULL,
    email       VARCHAR(120) NULL,
    updated_at  DATETIME(3)  NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
    CONSTRAINT pk_user_profiles PRIMARY KEY (username),
    CONSTRAINT fk_user_profiles_user FOREIGN KEY (username) REFERENCES users (username),
    CONSTRAINT uq_user_profiles_email UNIQUE (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Optional personal details of an account';

-- Login history and failed attempts in one table.
-- username is set only when the entered name matched an account.
CREATE TABLE IF NOT EXISTS login_attempts (
    attempt_id        BIGINT      NOT NULL AUTO_INCREMENT,
    username_entered  VARCHAR(40) NOT NULL,
    username          VARCHAR(40) NULL,
    login_method      VARCHAR(12) NOT NULL,
    succeeded         BOOLEAN     NOT NULL,
    failure_reason    VARCHAR(24) NULL,
    client_address    VARCHAR(45) NULL,
    attempted_at      DATETIME(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
    CONSTRAINT pk_login_attempts PRIMARY KEY (attempt_id),
    CONSTRAINT fk_login_attempts_user FOREIGN KEY (username) REFERENCES users (username),
    CONSTRAINT ck_login_attempts_method CHECK (login_method IN ('password', 'qr')),
    CONSTRAINT ck_login_attempts_result CHECK (
        (succeeded = 1 AND failure_reason IS NULL) OR
        (succeeded = 0 AND failure_reason IN ('unknown_user', 'wrong_password', 'inactive', 'stale_account')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Successful and failed sign-in attempts';

-- Metadata only: who changed a password and when. Never a hash.
CREATE TABLE IF NOT EXISTS password_changes (
    change_id      BIGINT      NOT NULL AUTO_INCREMENT,
    username       VARCHAR(40) NOT NULL,
    change_reason  VARCHAR(16) NOT NULL,
    changed_at     DATETIME(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
    changed_by     VARCHAR(40) NOT NULL,
    CONSTRAINT pk_password_changes PRIMARY KEY (change_id),
    CONSTRAINT fk_password_changes_user FOREIGN KEY (username) REFERENCES users (username),
    CONSTRAINT ck_password_changes_reason CHECK (change_reason IN ('initial', 'admin_reset', 'migration'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Password change history (no secrets)';

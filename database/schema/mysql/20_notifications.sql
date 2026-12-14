-- ==================================================
-- SafeRoute Database
-- File: 20_notifications.sql
-- Purpose: Notifications about important dispatch events
--          and the accounts that should see them
-- Dependencies: 06_ambulances.sql
--               07_hospitals.sql
--               10_users.sql
--               12_emergency_incidents.sql
-- ==================================================

USE SafeRouteDB;

CREATE TABLE IF NOT EXISTS notification_types (
    notification_type  VARCHAR(32)  NOT NULL,
    type_name          VARCHAR(60)  NOT NULL,
    priority           VARCHAR(8)   NOT NULL,
    audience           VARCHAR(100) NOT NULL,
    CONSTRAINT pk_notification_types PRIMARY KEY (notification_type),
    CONSTRAINT ck_notification_types_priority CHECK (priority IN ('Low', 'Normal', 'High', 'Critical'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Kinds of system notifications';

INSERT IGNORE INTO notification_types (notification_type, type_name, priority, audience) VALUES
    ('INCIDENT_REGISTERED',   'New incident registered',          'High',     'Dispatchers'),
    ('AMBULANCE_ASSIGNED',    'Ambulance assigned',               'High',     'Dispatchers, assigned driver'),
    ('BED_REQUESTED',         'Hospital reservation requested',   'High',     'Destination hospital'),
    ('HOSPITAL_ACCEPTED',     'Hospital accepted the patient',    'Normal',   'Dispatchers, assigned driver'),
    ('HOSPITAL_REJECTED',     'Hospital rejected the patient',    'Critical', 'Dispatchers'),
    ('AMBULANCE_AT_SCENE',    'Ambulance arrived at the scene',   'Normal',   'Dispatchers'),
    ('PATIENT_AT_HOSPITAL',   'Patient reached the hospital',     'Normal',   'Dispatchers, destination hospital'),
    ('ROAD_BLOCKED',          'Road blocked',                     'High',     'Dispatchers, drivers on that road'),
    ('ROUTE_RECALCULATED',    'Route recalculated',               'Normal',   'Assigned driver'),
    ('AMBULANCE_UNAVAILABLE', 'Ambulance unavailable',            'Normal',   'Dispatchers'),
    ('INCIDENT_COMPLETED',    'Incident completed',               'Low',      'Dispatchers'),
    ('INCIDENT_CANCELLED',    'Incident cancelled',               'Normal',   'Dispatchers, assigned driver, destination hospital');

CREATE TABLE IF NOT EXISTS notifications (
    notification_id    BIGINT       NOT NULL AUTO_INCREMENT,
    notification_type  VARCHAR(32)  NOT NULL,
    incident_id        VARCHAR(32)  NULL,
    ambulance_id       VARCHAR(48)  NULL,
    hospital_id        VARCHAR(48)  NULL,
    subject_ref        VARCHAR(100) NULL,
    message            VARCHAR(300) NOT NULL,
    created_at         DATETIME(3)  NOT NULL,
    created_by         VARCHAR(40)  NOT NULL,
    CONSTRAINT pk_notifications PRIMARY KEY (notification_id),
    CONSTRAINT fk_notifications_type FOREIGN KEY (notification_type) REFERENCES notification_types (notification_type),
    CONSTRAINT fk_notifications_incident FOREIGN KEY (incident_id) REFERENCES incidents (incident_id),
    CONSTRAINT fk_notifications_ambulance FOREIGN KEY (ambulance_id) REFERENCES ambulances (ambulance_id),
    CONSTRAINT fk_notifications_hospital FOREIGN KEY (hospital_id) REFERENCES hospitals (hospital_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='System notifications';

CREATE TABLE IF NOT EXISTS notification_recipients (
    notification_id  BIGINT      NOT NULL,
    username         VARCHAR(40) NOT NULL,
    read_at          DATETIME(3) NULL,
    CONSTRAINT pk_notification_recipients PRIMARY KEY (notification_id, username),
    CONSTRAINT fk_notification_recipients_notification FOREIGN KEY (notification_id) REFERENCES notifications (notification_id),
    CONSTRAINT fk_notification_recipients_user FOREIGN KEY (username) REFERENCES users (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Who should see each notification and when they read it';

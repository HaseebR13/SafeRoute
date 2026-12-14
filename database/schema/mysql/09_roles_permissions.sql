-- ==================================================
-- SafeRoute Database
-- File: 09_roles_permissions.sql
-- Purpose: Role-based access control (RBAC) matrix
-- Dependencies: 02_system_core.sql
-- ==================================================
-- The API enforces these rules in C# (Endpoints.cs, Dispatch.cs).
-- This matrix documents the same policy so it can be queried and
-- explained; a database test checks that both agree.

USE SafeRouteDB;

CREATE TABLE IF NOT EXISTS roles (
    role_code              VARCHAR(16)  NOT NULL,
    role_name              VARCHAR(40)  NOT NULL,
    description            VARCHAR(200) NOT NULL,
    can_link_ambulance     BOOLEAN      NOT NULL DEFAULT FALSE,
    can_link_hospital      BOOLEAN      NOT NULL DEFAULT FALSE,
    CONSTRAINT pk_roles PRIMARY KEY (role_code),
    CONSTRAINT ck_roles_single_link CHECK (NOT (can_link_ambulance = 1 AND can_link_hospital = 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Login roles';

INSERT IGNORE INTO roles (role_code, role_name, description, can_link_ambulance, can_link_hospital) VALUES
    ('Admin',      'Administrator', 'Manages users, map, fleet, hospitals and the routing model; can dispatch', 0, 0),
    ('Dispatcher', 'Dispatcher',    'Registers incidents and confirms ambulance and hospital assignments',      0, 0),
    ('Driver',     'Driver',        'Crews one ambulance and reports journey progress and position',             1, 0),
    ('Hospital',   'Hospital',      'Accepts or rejects arrivals and reports free beds for one hospital',        0, 1),
    ('Viewer',     'Viewer',        'Uses the separate practice workspace only',                                 0, 0);

CREATE TABLE IF NOT EXISTS permissions (
    permission_code  VARCHAR(48)  NOT NULL,
    description      VARCHAR(200) NOT NULL,
    CONSTRAINT pk_permissions PRIMARY KEY (permission_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Actions that can be granted to roles';

INSERT IGNORE INTO permissions (permission_code, description) VALUES
    ('map.view',                 'View the service map'),
    ('board.view_all',           'View every incident, ambulance and hospital'),
    ('board.view_own',           'View only the incidents of the linked ambulance or hospital'),
    ('incident.register',        'Register a new incident'),
    ('incident.close_cancel',    'Close or cancel an incident'),
    ('dispatch.plan',            'Request an ambulance and hospital recommendation'),
    ('dispatch.confirm',         'Confirm or override an assignment'),
    ('dispatch.history',         'Read dispatch history and analytics'),
    ('journey.update_status',    'Move the linked ambulance through the journey'),
    ('ambulance.report_position','Report the linked ambulance position'),
    ('road.block',               'Close or reopen a road segment'),
    ('hospital.decide_arrival',  'Accept or reject an incoming patient'),
    ('hospital.update_capacity', 'Report free beds and emergency department status'),
    ('assistant.use',            'Use the dispatch assistant'),
    ('admin.manage_users',       'Create and edit accounts'),
    ('admin.edit_map',           'Import locations and roads'),
    ('admin.manage_resources',   'Add ambulances and hospitals, change availability'),
    ('admin.change_model',       'Choose the traffic prediction model'),
    ('practice.use',             'Use the practice workspace');

-- Junction table for the many-to-many relationship roles <-> permissions.
CREATE TABLE IF NOT EXISTS role_permissions (
    role_code        VARCHAR(16) NOT NULL,
    permission_code  VARCHAR(48) NOT NULL,
    CONSTRAINT pk_role_permissions PRIMARY KEY (role_code, permission_code),
    CONSTRAINT fk_role_permissions_role FOREIGN KEY (role_code) REFERENCES roles (role_code),
    CONSTRAINT fk_role_permissions_permission FOREIGN KEY (permission_code) REFERENCES permissions (permission_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Which role holds which permission';

INSERT IGNORE INTO role_permissions (role_code, permission_code) VALUES
    ('Admin', 'map.view'), ('Admin', 'board.view_all'), ('Admin', 'incident.register'),
    ('Admin', 'incident.close_cancel'), ('Admin', 'dispatch.plan'), ('Admin', 'dispatch.confirm'),
    ('Admin', 'dispatch.history'), ('Admin', 'road.block'), ('Admin', 'hospital.update_capacity'),
    ('Admin', 'assistant.use'), ('Admin', 'admin.manage_users'), ('Admin', 'admin.edit_map'),
    ('Admin', 'admin.manage_resources'), ('Admin', 'admin.change_model'),
    ('Dispatcher', 'map.view'), ('Dispatcher', 'board.view_all'), ('Dispatcher', 'incident.register'),
    ('Dispatcher', 'incident.close_cancel'), ('Dispatcher', 'dispatch.plan'), ('Dispatcher', 'dispatch.confirm'),
    ('Dispatcher', 'dispatch.history'), ('Dispatcher', 'road.block'), ('Dispatcher', 'assistant.use'),
    ('Driver', 'map.view'), ('Driver', 'board.view_own'), ('Driver', 'journey.update_status'),
    ('Driver', 'ambulance.report_position'), ('Driver', 'road.block'),
    ('Hospital', 'map.view'), ('Hospital', 'board.view_own'), ('Hospital', 'hospital.decide_arrival'),
    ('Hospital', 'hospital.update_capacity'),
    ('Viewer', 'practice.use');

-- ==================================================
-- SafeRoute Database
-- File: 17_route_history.sql
-- Purpose: Routes calculated by the routing engine, kept as
--          historical snapshots
-- Dependencies: 03_locations.sql
--               12_emergency_incidents.sql
--               14_dispatch_assignments.sql
-- ==================================================
-- The C# routing engine calculates routes; the database only stores
-- the results. A new route_revision is written only when a leg's path
-- or travel time changes. Steps store location IDs, so a snapshot stays
-- readable even after roads are edited or closed.

USE SafeRouteDB;

CREATE TABLE IF NOT EXISTS route_plans (
    route_plan_id            BIGINT        NOT NULL AUTO_INCREMENT,
    incident_id              VARCHAR(32)   NOT NULL,
    assignment_id            BIGINT        NULL,
    route_revision           INT           NOT NULL,
    leg_type                 VARCHAR(12)   NOT NULL,
    algorithm                VARCHAR(12)   NOT NULL,
    origin_location_id       VARCHAR(48)   NOT NULL,
    destination_location_id  VARCHAR(48)   NOT NULL,
    is_reachable             BOOLEAN       NOT NULL,
    distance_km              DECIMAL(9, 4) NULL,
    estimated_minutes        DECIMAL(8, 2) NULL,
    nodes_expanded           INT           NOT NULL DEFAULT 0,
    weight_source            VARCHAR(32)   NOT NULL,
    weights_as_of            DATETIME(3)   NULL,
    calculation_reason       VARCHAR(16)   NOT NULL,
    calculated_at            DATETIME(3)   NOT NULL,
    CONSTRAINT pk_route_plans PRIMARY KEY (route_plan_id),
    CONSTRAINT uq_route_plans_revision UNIQUE (incident_id, route_revision, leg_type, algorithm),
    CONSTRAINT fk_route_plans_incident FOREIGN KEY (incident_id) REFERENCES incidents (incident_id),
    CONSTRAINT fk_route_plans_assignment FOREIGN KEY (assignment_id) REFERENCES dispatch_assignments (assignment_id),
    CONSTRAINT fk_route_plans_origin FOREIGN KEY (origin_location_id) REFERENCES locations (location_id),
    CONSTRAINT fk_route_plans_destination FOREIGN KEY (destination_location_id) REFERENCES locations (location_id),
    CONSTRAINT ck_route_plans_leg CHECK (leg_type IN ('ToPatient', 'ToHospital')),
    CONSTRAINT ck_route_plans_algorithm CHECK (algorithm IN ('dijkstra', 'astar')),
    CONSTRAINT ck_route_plans_reason CHECK (calculation_reason IN
        ('Dispatch', 'Refresh', 'RoadClosure', 'PositionUpdate', 'StatusChange', 'ModelChange', 'MapChange', 'Migration')),
    CONSTRAINT ck_route_plans_reachable CHECK (is_reachable IN (0, 1)
        AND (is_reachable = 0 OR estimated_minutes IS NOT NULL)),
    CONSTRAINT ck_route_plans_values CHECK ((distance_km IS NULL OR distance_km >= 0)
        AND (estimated_minutes IS NULL OR estimated_minutes >= 0) AND nodes_expanded >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Calculated route per incident, leg, algorithm and revision';

CREATE TABLE IF NOT EXISTS route_plan_steps (
    route_plan_id  BIGINT      NOT NULL,
    step_number    SMALLINT    NOT NULL,
    location_id    VARCHAR(48) NOT NULL,
    CONSTRAINT pk_route_plan_steps PRIMARY KEY (route_plan_id, step_number),
    CONSTRAINT fk_route_plan_steps_plan FOREIGN KEY (route_plan_id) REFERENCES route_plans (route_plan_id),
    CONSTRAINT fk_route_plan_steps_location FOREIGN KEY (location_id) REFERENCES locations (location_id),
    CONSTRAINT ck_route_plan_steps_number CHECK (step_number >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Ordered locations along each calculated route';

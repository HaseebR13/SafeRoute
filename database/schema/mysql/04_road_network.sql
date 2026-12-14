-- ==================================================
-- SafeRoute Database
-- File: 04_road_network.sql
-- Purpose: Road categories, named roads and the directed
--          road segments used by Dijkstra and A*
-- Dependencies: 03_locations.sql
-- ==================================================

USE SafeRouteDB;

CREATE TABLE IF NOT EXISTS road_categories (
    category_code            VARCHAR(16) NOT NULL,
    category_name            VARCHAR(48) NOT NULL,
    default_speed_limit_kph  SMALLINT    NOT NULL,
    CONSTRAINT pk_road_categories PRIMARY KEY (category_code),
    CONSTRAINT ck_road_categories_speed CHECK (default_speed_limit_kph BETWEEN 10 AND 130)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Road classes with their usual speed limit';

INSERT IGNORE INTO road_categories (category_code, category_name, default_speed_limit_kph) VALUES
    ('EXPRESSWAY', 'Expressway or ring road', 100),
    ('ARTERIAL',   'Arterial road',            60),
    ('COLLECTOR',  'Collector road',           40),
    ('LOCAL',      'Local street',             30);

-- A named road (Canal Road, Jail Road) is made of many segments.
CREATE TABLE IF NOT EXISTS roads (
    road_id        INT          NOT NULL AUTO_INCREMENT,
    city_id        INT          NOT NULL,
    road_name      VARCHAR(100) NOT NULL,
    category_code  VARCHAR(16)  NOT NULL,
    CONSTRAINT pk_roads PRIMARY KEY (road_id),
    CONSTRAINT uq_roads_city_name UNIQUE (city_id, road_name),
    CONSTRAINT fk_roads_city FOREIGN KEY (city_id) REFERENCES cities (city_id),
    CONSTRAINT fk_roads_category FOREIGN KEY (category_code) REFERENCES road_categories (category_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Named roads';

-- Directed edge of the routing graph. A two-way street is two rows,
-- one per direction, so one-way streets need no extra flag.
CREATE TABLE IF NOT EXISTS road_segments (
    origin_location_id       VARCHAR(48)   NOT NULL,
    destination_location_id  VARCHAR(48)   NOT NULL,
    road_id                  INT           NULL,
    distance_km              DECIMAL(9, 4) NOT NULL,
    speed_limit_kph          DECIMAL(6, 2) NOT NULL,
    segment_status           VARCHAR(12)   NOT NULL DEFAULT 'Open',
    status_reason            VARCHAR(200)  NULL,
    updated_at               DATETIME(3)   NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
    updated_by               VARCHAR(40)   NULL,
    CONSTRAINT pk_road_segments PRIMARY KEY (origin_location_id, destination_location_id),
    CONSTRAINT fk_road_segments_origin FOREIGN KEY (origin_location_id) REFERENCES locations (location_id),
    CONSTRAINT fk_road_segments_destination FOREIGN KEY (destination_location_id) REFERENCES locations (location_id),
    CONSTRAINT fk_road_segments_road FOREIGN KEY (road_id) REFERENCES roads (road_id),
    CONSTRAINT ck_road_segments_not_loop CHECK (origin_location_id <> destination_location_id),
    CONSTRAINT ck_road_segments_distance CHECK (distance_km > 0),
    CONSTRAINT ck_road_segments_speed CHECK (speed_limit_kph > 0 AND speed_limit_kph <= 200),
    CONSTRAINT ck_road_segments_status CHECK (segment_status IN ('Open', 'Blocked', 'Maintenance'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Directed road segments (graph edges)';

-- Written only by trg_road_status_history.
CREATE TABLE IF NOT EXISTS road_status_history (
    history_id               BIGINT        NOT NULL AUTO_INCREMENT,
    origin_location_id       VARCHAR(48)   NOT NULL,
    destination_location_id  VARCHAR(48)   NOT NULL,
    old_status               VARCHAR(12)   NULL,
    new_status               VARCHAR(12)   NOT NULL,
    old_speed_limit_kph      DECIMAL(6, 2) NULL,
    new_speed_limit_kph      DECIMAL(6, 2) NOT NULL,
    reason                   VARCHAR(200)  NULL,
    changed_at               DATETIME(3)   NOT NULL,
    changed_by               VARCHAR(40)   NULL,
    CONSTRAINT pk_road_status_history PRIMARY KEY (history_id),
    CONSTRAINT fk_road_status_history_segment FOREIGN KEY (origin_location_id, destination_location_id)
        REFERENCES road_segments (origin_location_id, destination_location_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='History of road closures, reopenings and speed changes';

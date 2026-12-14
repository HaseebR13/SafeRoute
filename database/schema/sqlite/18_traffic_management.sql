-- ==================================================
-- SafeRoute Database (SQLite version)
-- File: 18_traffic_management.sql
-- Purpose: Congestion levels and traffic observations used
--          for analysis and model training
-- Dependencies: 04_road_network.sql
-- ==================================================
-- data_source separates real measurements ('observed') from generated
-- data ('simulated'). Predictions live in traffic_predictions.
-- Local weekday and hour use Lahore time (UTC+5, no daylight saving).

-- Levels by observed speed divided by the speed limit.
CREATE TABLE IF NOT EXISTS congestion_levels (
    congestion_level  VARCHAR(12)   NOT NULL,
    level_name        VARCHAR(40)   NOT NULL,
    min_speed_ratio   DECIMAL(4, 2) NOT NULL,
    max_speed_ratio   DECIMAL(4, 2) NOT NULL,
    sort_order        TINYINT       NOT NULL,
    CONSTRAINT pk_congestion_levels PRIMARY KEY (congestion_level),
    CONSTRAINT ck_congestion_levels_range CHECK (min_speed_ratio >= 0 AND max_speed_ratio > min_speed_ratio)
);

INSERT OR IGNORE INTO congestion_levels (congestion_level, level_name, min_speed_ratio, max_speed_ratio, sort_order) VALUES
    ('Free',     'Free flow',          0.80, 9.99, 1),
    ('Moderate', 'Moderate traffic',   0.60, 0.80, 2),
    ('Heavy',    'Heavy traffic',      0.40, 0.60, 3),
    ('Severe',   'Severe congestion',  0.00, 0.40, 4);

-- series_key keeps the original "origin/destination" text. The two
-- location columns are its atomic parts and reference road_segments
-- when that segment exists in the current map.
CREATE TABLE IF NOT EXISTS traffic_observations (
    observation_id           INTEGER       NOT NULL,
    series_key               VARCHAR(100)  NOT NULL,
    sample_number            INT           NOT NULL,
    origin_location_id       VARCHAR(48)   NULL,
    destination_location_id  VARCHAR(48)   NULL,
    observed_at              TEXT          NOT NULL,
    vehicle_count            INT           NOT NULL,
    average_speed_kph        DECIMAL(6, 2) NOT NULL,
    data_source              VARCHAR(12)   NOT NULL,
    -- 0 = Monday ... 6 = Sunday, the same numbering as MySQL WEEKDAY().
    local_weekday            INTEGER       GENERATED ALWAYS AS ((CAST(strftime('%w', observed_at, '+5 hours') AS INTEGER) + 6) % 7) STORED,
    local_hour               INTEGER       GENERATED ALWAYS AS (CAST(strftime('%H', observed_at, '+5 hours') AS INTEGER)) STORED,
    CONSTRAINT pk_traffic_observations PRIMARY KEY (observation_id),
    CONSTRAINT uq_traffic_observations_sample UNIQUE (series_key, sample_number),
    CONSTRAINT fk_traffic_observations_segment FOREIGN KEY (origin_location_id, destination_location_id)
        REFERENCES road_segments (origin_location_id, destination_location_id),
    CONSTRAINT ck_traffic_observations_count CHECK (vehicle_count >= 0),
    CONSTRAINT ck_traffic_observations_speed CHECK (average_speed_kph > 0),
    CONSTRAINT ck_traffic_observations_source CHECK (data_source IN ('observed', 'simulated')),
    CONSTRAINT ck_traffic_observations_segment CHECK ((origin_location_id IS NULL) = (destination_location_id IS NULL))
);

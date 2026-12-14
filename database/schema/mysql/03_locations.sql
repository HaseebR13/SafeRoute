-- ==================================================
-- SafeRoute Database
-- File: 03_locations.sql
-- Purpose: Cities, areas and the map locations that are
--          the nodes of the routing graph
-- Dependencies: 02_system_core.sql
-- ==================================================

USE SafeRouteDB;

CREATE TABLE IF NOT EXISTS cities (
    city_id             INT         NOT NULL AUTO_INCREMENT,
    city_name           VARCHAR(80) NOT NULL,
    province            VARCHAR(80) NOT NULL,
    country             VARCHAR(80) NOT NULL DEFAULT 'Pakistan',
    utc_offset_minutes  SMALLINT    NOT NULL DEFAULT 300,
    CONSTRAINT pk_cities PRIMARY KEY (city_id),
    CONSTRAINT uq_cities_name UNIQUE (city_name, province),
    CONSTRAINT ck_cities_offset CHECK (utc_offset_minutes BETWEEN -720 AND 840)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Cities served by SafeRoute';

-- Lahore is reference data: the application seeds its areas into it.
INSERT IGNORE INTO cities (city_id, city_name, province, country, utc_offset_minutes)
VALUES (1, 'Lahore', 'Punjab', 'Pakistan', 300);

CREATE TABLE IF NOT EXISTS areas (
    area_id    INT         NOT NULL AUTO_INCREMENT,
    city_id    INT         NOT NULL,
    area_name  VARCHAR(80) NOT NULL,
    area_type  VARCHAR(16) NOT NULL DEFAULT 'Neighbourhood',
    CONSTRAINT pk_areas PRIMARY KEY (area_id),
    CONSTRAINT uq_areas_city_name UNIQUE (city_id, area_name),
    CONSTRAINT fk_areas_city FOREIGN KEY (city_id) REFERENCES cities (city_id),
    CONSTRAINT ck_areas_type CHECK (area_type IN ('Neighbourhood', 'Town', 'Cantonment', 'Commercial', 'Corridor'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Districts, towns and neighbourhoods inside a city';

-- location_id keeps the existing graph IDs (depot, g05-06, osm-...).
CREATE TABLE IF NOT EXISTS locations (
    location_id    VARCHAR(48)    NOT NULL,
    location_name  VARCHAR(120)   NOT NULL,
    area_id        INT            NULL,
    location_type  VARCHAR(16)    NOT NULL DEFAULT 'Junction',
    latitude       DECIMAL(10, 7) NOT NULL,
    longitude      DECIMAL(10, 7) NOT NULL,
    created_at     DATETIME(3)    NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
    updated_at     DATETIME(3)    NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
    CONSTRAINT pk_locations PRIMARY KEY (location_id),
    CONSTRAINT fk_locations_area FOREIGN KEY (area_id) REFERENCES areas (area_id),
    CONSTRAINT ck_locations_type CHECK (location_type IN ('Junction', 'Landmark', 'Hospital', 'Station', 'Incident')),
    CONSTRAINT ck_locations_latitude CHECK (latitude BETWEEN -90 AND 90),
    CONSTRAINT ck_locations_longitude CHECK (longitude BETWEEN -180 AND 180)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Map points; the nodes of the routing graph';

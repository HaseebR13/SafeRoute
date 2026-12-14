-- ==================================================
-- SafeRoute Database (SQLite version)
-- File: 05_ambulance_stations.sql
-- Purpose: Ambulance stations (bases where vehicles wait)
-- Dependencies: 03_locations.sql
-- ==================================================

CREATE TABLE IF NOT EXISTS ambulance_stations (
    station_id     INTEGER      NOT NULL,
    station_code   VARCHAR(16)  NOT NULL,
    station_name   VARCHAR(100) NOT NULL,
    location_id    VARCHAR(48)  NOT NULL,
    phone          VARCHAR(20)  NULL,
    bay_capacity   SMALLINT     NOT NULL DEFAULT 4,
    is_active      INTEGER      NOT NULL DEFAULT 1,
    CONSTRAINT pk_ambulance_stations PRIMARY KEY (station_id),
    CONSTRAINT uq_ambulance_stations_code UNIQUE (station_code),
    CONSTRAINT fk_ambulance_stations_location FOREIGN KEY (location_id) REFERENCES locations (location_id),
    CONSTRAINT ck_ambulance_stations_bays CHECK (bay_capacity > 0),
    CONSTRAINT ck_ambulance_stations_active CHECK (is_active IN (0, 1))
);

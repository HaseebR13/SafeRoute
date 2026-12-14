-- ==================================================
-- SafeRoute Database (SQLite version)
-- File: 27_triggers.sql
-- Purpose: Write history rows automatically and block
--          changes that would leave negative free beds
-- Dependencies: 25_views.sql and every table file
-- ==================================================
-- Same triggers as MySQL. SQLite puts the condition in a WHEN clause
-- and stops a change with RAISE(ABORT, ...) instead of SIGNAL.

-- ---------- Incident timeline ----------

CREATE TRIGGER IF NOT EXISTS trg_incident_status_history_insert
AFTER INSERT ON incidents
BEGIN
    INSERT INTO incident_status_history (incident_id, old_status_code, new_status_code, hospital_decision, changed_at, changed_by)
    VALUES (NEW.incident_id, NULL, NEW.status_code, NEW.hospital_decision, NEW.updated_at, NEW.updated_by);
END;

CREATE TRIGGER IF NOT EXISTS trg_incident_status_history
AFTER UPDATE OF status_code ON incidents
WHEN OLD.status_code IS NOT NEW.status_code
BEGIN
    INSERT INTO incident_status_history (incident_id, old_status_code, new_status_code, hospital_decision, changed_at, changed_by)
    VALUES (NEW.incident_id, OLD.status_code, NEW.status_code, NEW.hospital_decision, NEW.updated_at, NEW.updated_by);
END;

-- ---------- Ambulance status and position ----------

CREATE TRIGGER IF NOT EXISTS trg_ambulance_status_history_insert
AFTER INSERT ON ambulances
BEGIN
    INSERT INTO ambulance_status_history (ambulance_id, old_status_code, new_status_code, changed_at, changed_by)
    VALUES (NEW.ambulance_id, NULL, NEW.status_code, NEW.status_updated_at, NEW.status_updated_by);
END;

CREATE TRIGGER IF NOT EXISTS trg_ambulance_status_history
AFTER UPDATE OF status_code ON ambulances
WHEN OLD.status_code IS NOT NEW.status_code
BEGIN
    INSERT INTO ambulance_status_history (ambulance_id, old_status_code, new_status_code, changed_at, changed_by)
    VALUES (NEW.ambulance_id, OLD.status_code, NEW.status_code, NEW.status_updated_at, NEW.status_updated_by);
END;

-- Positions are kept only while the ambulance is serving an incident.
CREATE TRIGGER IF NOT EXISTS trg_ambulance_location_history
AFTER UPDATE OF current_location_id ON ambulances
WHEN OLD.current_location_id IS NOT NEW.current_location_id
 AND EXISTS (SELECT 1 FROM ambulance_statuses WHERE status_code = NEW.status_code AND is_on_incident = 1)
BEGIN
    INSERT INTO ambulance_location_history (ambulance_id, location_id, status_code, recorded_at)
    VALUES (NEW.ambulance_id, NEW.current_location_id, NEW.status_code, NEW.location_updated_at);
END;

-- ---------- Hospital capacity ----------

CREATE TRIGGER IF NOT EXISTS trg_hospital_capacity_history_insert
AFTER INSERT ON hospital_bed_capacity
BEGIN
    INSERT INTO hospital_capacity_history (hospital_id, bed_category_code, old_total_beds, new_total_beds,
        old_occupied_beds, new_occupied_beds, old_out_of_service_beds, new_out_of_service_beds, changed_at, changed_by)
    VALUES (NEW.hospital_id, NEW.bed_category_code, NULL, NEW.total_beds,
        NULL, NEW.occupied_beds, NULL, NEW.out_of_service_beds, NEW.updated_at, NEW.updated_by);
END;

CREATE TRIGGER IF NOT EXISTS trg_hospital_capacity_history
AFTER UPDATE ON hospital_bed_capacity
WHEN OLD.total_beds <> NEW.total_beds OR OLD.occupied_beds <> NEW.occupied_beds
  OR OLD.out_of_service_beds <> NEW.out_of_service_beds
BEGIN
    INSERT INTO hospital_capacity_history (hospital_id, bed_category_code, old_total_beds, new_total_beds,
        old_occupied_beds, new_occupied_beds, old_out_of_service_beds, new_out_of_service_beds, changed_at, changed_by)
    VALUES (NEW.hospital_id, NEW.bed_category_code, OLD.total_beds, NEW.total_beds,
        OLD.occupied_beds, NEW.occupied_beds, OLD.out_of_service_beds, NEW.out_of_service_beds, NEW.updated_at, NEW.updated_by);
END;

-- ---------- Road network ----------

CREATE TRIGGER IF NOT EXISTS trg_road_status_history
AFTER UPDATE ON road_segments
WHEN OLD.segment_status <> NEW.segment_status OR OLD.speed_limit_kph <> NEW.speed_limit_kph
BEGIN
    INSERT INTO road_status_history (origin_location_id, destination_location_id, old_status, new_status,
        old_speed_limit_kph, new_speed_limit_kph, reason, changed_at, changed_by)
    VALUES (NEW.origin_location_id, NEW.destination_location_id, OLD.segment_status, NEW.segment_status,
        OLD.speed_limit_kph, NEW.speed_limit_kph, NEW.status_reason, NEW.updated_at, NEW.updated_by);
END;

-- ---------- Bed safety net ----------
-- SQLite allows one writer at a time, so the count below cannot change
-- between the check and the insert.

CREATE TRIGGER IF NOT EXISTS trg_prevent_negative_beds
BEFORE INSERT ON bed_reservations
WHEN NEW.status IN ('Reserved', 'Admitted')
 AND COALESCE((SELECT available_beds FROM vw_hospital_bed_availability
                WHERE hospital_id = NEW.hospital_id AND bed_category_code = NEW.bed_category_code), 0) < 1
BEGIN
    SELECT RAISE(ABORT, 'No free bed: the reservation would make availability negative.');
END;

CREATE TRIGGER IF NOT EXISTS trg_prevent_negative_beds_capacity
BEFORE UPDATE ON hospital_bed_capacity
WHEN NEW.total_beds - NEW.occupied_beds - NEW.out_of_service_beds <
     (SELECT COUNT(*) FROM bed_reservations
       WHERE hospital_id = NEW.hospital_id AND bed_category_code = NEW.bed_category_code
         AND status IN ('Reserved', 'Admitted'))
BEGIN
    SELECT RAISE(ABORT, 'Capacity cannot be lower than the beds already reserved.');
END;

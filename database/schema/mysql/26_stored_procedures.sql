-- ==================================================
-- SafeRoute Database
-- File: 26_stored_procedures.sql
-- Purpose: Reporting procedures, bed reservation
--          demonstrations and data retention
-- Dependencies: 24_functions.sql
--               25_views.sql
-- ==================================================
-- The application keeps all dispatch rules in C#. These procedures are
-- for reports and for demonstrating transactions in MySQL Workbench.
-- sp_reserve_hospital_bed / sp_release_hospital_bed do in SQL what the
-- C# dispatch code does; the app does not call them.
--
-- Not built, on purpose: sp_register_incident, sp_assign_ambulance,
-- sp_update_incident_status, sp_reassign_ambulance, sp_cancel_incident
-- and sp_complete_incident. They would copy the C# state machine,
-- authorization and routing, and the two copies would drift apart.

USE SafeRouteDB;

DELIMITER $$

-- Every assignment revision of one incident, newest first.
CREATE PROCEDURE IF NOT EXISTS sp_get_dispatch_history(IN p_incident_id VARCHAR(32))
READS SQL DATA
BEGIN
    SELECT revision, assignment_type, ambulance_id, hospital_id,
           recommended_ambulance_id, recommended_hospital_id, followed_recommendation,
           is_override, override_reason, dispatcher_username, confirmed_at,
           estimated_pickup_minutes, estimated_hospital_minutes, hospital_response
    FROM vw_dispatch_history
    WHERE incident_id = p_incident_id
    ORDER BY revision DESC;
END$$

-- The full, ordered timeline of one incident.
CREATE PROCEDURE IF NOT EXISTS sp_get_incident_timeline(IN p_incident_id VARCHAR(32))
READS SQL DATA
BEGIN
    SELECT event_at, event_type, detail, actor
    FROM vw_incident_timeline
    WHERE incident_id = p_incident_id
    ORDER BY event_at, event_type;
END$$

-- Daily report for one Lahore calendar day. Returns four result sets:
-- 1 summary, 2 incidents by type, 3 hospital activity, 4 ambulance activity.
CREATE PROCEDURE IF NOT EXISTS sp_generate_daily_report(IN p_report_date DATE)
READS SQL DATA
BEGIN
    DECLARE v_from DATETIME(3) DEFAULT TIMESTAMP(p_report_date) - INTERVAL 5 HOUR;
    DECLARE v_to   DATETIME(3) DEFAULT TIMESTAMP(p_report_date) + INTERVAL 19 HOUR;

    SELECT p_report_date AS report_date,
           COUNT(*) AS incidents,
           SUM(CASE WHEN status_code = 'Closed' THEN 1 ELSE 0 END) AS closed,
           SUM(CASE WHEN status_code = 'Cancelled' THEN 1 ELSE 0 END) AS cancelled,
           ROUND(AVG(fn_calculate_response_time(registered_at, at_scene_at)), 2) AS avg_response_minutes,
           MAX(fn_calculate_response_time(registered_at, at_scene_at)) AS longest_response_minutes
    FROM incidents
    WHERE registered_at >= v_from AND registered_at < v_to;

    SELECT i.emergency_type,
           COUNT(*) AS incidents,
           ROUND(AVG(i.severity_level), 2) AS avg_severity,
           ROUND(AVG(fn_calculate_response_time(i.registered_at, i.at_scene_at)), 2) AS avg_response_minutes
    FROM incidents i
    WHERE i.registered_at >= v_from AND i.registered_at < v_to
    GROUP BY i.emergency_type
    ORDER BY incidents DESC;

    SELECT h.hospital_id,
           h.hospital_name,
           SUM(CASE WHEN r.response = 'Accepted' THEN 1 ELSE 0 END) AS accepted,
           SUM(CASE WHEN r.response = 'Rejected' THEN 1 ELSE 0 END) AS rejected
    FROM hospitals h
    JOIN hospital_responses r ON r.hospital_id = h.hospital_id
    WHERE r.responded_at >= v_from AND r.responded_at < v_to
    GROUP BY h.hospital_id, h.hospital_name
    ORDER BY h.hospital_id;

    SELECT d.ambulance_id,
           COUNT(DISTINCT d.incident_id) AS incidents_assigned,
           SUM(CASE WHEN d.is_override = 1 THEN 1 ELSE 0 END) AS overrides
    FROM dispatch_assignments d
    WHERE d.confirmed_at >= v_from AND d.confirmed_at < v_to
    GROUP BY d.ambulance_id
    ORDER BY incidents_assigned DESC;
END$$

-- Demonstration: reserve one bed safely under concurrency.
-- SELECT ... FOR UPDATE locks the capacity row, so a second session
-- trying to take the same last bed waits, then sees it is gone.
CREATE PROCEDURE IF NOT EXISTS sp_reserve_hospital_bed(
    IN  p_incident_id       VARCHAR(32),
    IN  p_hospital_id       VARCHAR(48),
    IN  p_bed_category_code VARCHAR(16),
    OUT p_reservation_id    BIGINT
)
MODIFIES SQL DATA
BEGIN
    DECLARE v_total INT DEFAULT NULL;
    DECLARE v_required VARCHAR(16) DEFAULT NULL;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    SELECT total_beds INTO v_total
    FROM hospital_bed_capacity
    WHERE hospital_id = p_hospital_id AND bed_category_code = p_bed_category_code
    FOR UPDATE;

    IF v_total IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This hospital has no beds of that category.';
    END IF;

    IF fn_get_available_beds(p_hospital_id, p_bed_category_code) < 1 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'No free bed of that category is left.';
    END IF;

    SELECT et.required_bed_category INTO v_required
    FROM incidents i
    JOIN emergency_types et ON et.emergency_type = i.emergency_type
    WHERE i.incident_id = p_incident_id;

    IF v_required IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Incident not found.';
    END IF;

    INSERT INTO bed_reservations (incident_id, hospital_id, bed_category_code, required_bed_category, status, reserved_at)
    VALUES (p_incident_id, p_hospital_id, p_bed_category_code, v_required, 'Reserved', UTC_TIMESTAMP(3));

    SET p_reservation_id = LAST_INSERT_ID();
    COMMIT;
END$$

-- Demonstration: give a reserved bed back.
CREATE PROCEDURE IF NOT EXISTS sp_release_hospital_bed(
    IN p_reservation_id BIGINT,
    IN p_reason         VARCHAR(100)
)
MODIFIES SQL DATA
BEGIN
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;
    UPDATE bed_reservations
       SET status = 'Released', released_at = UTC_TIMESTAMP(3), release_reason = p_reason
     WHERE reservation_id = p_reservation_id AND status = 'Reserved';

    IF ROW_COUNT() = 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only a reservation in the Reserved state can be released.';
    END IF;
    COMMIT;
END$$

-- Retention: delete ambulance positions older than p_keep_days (default policy: 90).
CREATE PROCEDURE IF NOT EXISTS sp_purge_location_history(IN p_keep_days INT)
MODIFIES SQL DATA
BEGIN
    IF p_keep_days IS NULL OR p_keep_days < 1 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Keep at least one day of history.';
    END IF;
    DELETE FROM ambulance_location_history
     WHERE recorded_at < UTC_TIMESTAMP(3) - INTERVAL p_keep_days DAY;
    SELECT ROW_COUNT() AS deleted_rows;
END$$

DELIMITER ;

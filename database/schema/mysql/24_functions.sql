-- ==================================================
-- SafeRoute Database
-- File: 24_functions.sql
-- Purpose: Reusable calculations for views, procedures and
--          triggers
-- Dependencies: 08_hospital_capacity.sql
--               15_hospital_reservations.sql
--               18_traffic_management.sql
-- ==================================================
-- Not built, on purpose:
--   fn_get_ambulance_status  - a one-column lookup; a join is simpler.
--   fn_calculate_prediction_error - traffic_predictions.absolute_error_kph
--                                   is a generated column instead.
-- With binary logging on, a non-administrator account needs
-- log_bin_trust_function_creators = 1 to create functions and triggers.

USE SafeRouteDB;

DELIMITER $$

-- Minutes between two moments, or NULL if either is missing.
-- Used for response time (registered -> at scene) and journey times.
CREATE FUNCTION IF NOT EXISTS fn_calculate_response_time(
    p_started_at  DATETIME(3),
    p_finished_at DATETIME(3)
)
RETURNS DECIMAL(10, 2)
DETERMINISTIC
NO SQL
BEGIN
    IF p_started_at IS NULL OR p_finished_at IS NULL THEN
        RETURN NULL;
    END IF;
    RETURN ROUND(TIMESTAMPDIFF(MICROSECOND, p_started_at, p_finished_at) / 60000000, 2);
END$$

-- Minutes to drive a distance at a speed.
CREATE FUNCTION IF NOT EXISTS fn_calculate_travel_time(
    p_distance_km DECIMAL(9, 4),
    p_speed_kph   DECIMAL(6, 2)
)
RETURNS DECIMAL(10, 2)
DETERMINISTIC
NO SQL
BEGIN
    IF p_distance_km IS NULL OR p_speed_kph IS NULL OR p_speed_kph <= 0 THEN
        RETURN NULL;
    END IF;
    RETURN ROUND(p_distance_km / p_speed_kph * 60, 2);
END$$

-- Free beds for one hospital and category (NULL category = all categories).
-- Same formula as vw_hospital_bed_availability.
CREATE FUNCTION IF NOT EXISTS fn_get_available_beds(
    p_hospital_id       VARCHAR(48),
    p_bed_category_code VARCHAR(16)
)
RETURNS INT
READS SQL DATA
BEGIN
    DECLARE v_declared INT DEFAULT 0;
    DECLARE v_held INT DEFAULT 0;

    SELECT COALESCE(SUM(total_beds - occupied_beds - out_of_service_beds), 0)
      INTO v_declared
      FROM hospital_bed_capacity
     WHERE hospital_id = p_hospital_id
       AND (p_bed_category_code IS NULL OR bed_category_code = p_bed_category_code);

    SELECT COUNT(*)
      INTO v_held
      FROM bed_reservations
     WHERE hospital_id = p_hospital_id
       AND (p_bed_category_code IS NULL OR bed_category_code = p_bed_category_code)
       AND status IN ('Reserved', 'Admitted');

    RETURN v_declared - v_held;
END$$

-- Congestion band for an observed speed on a road with a speed limit.
CREATE FUNCTION IF NOT EXISTS fn_congestion_level(
    p_speed_kph       DECIMAL(6, 2),
    p_speed_limit_kph DECIMAL(6, 2)
)
RETURNS VARCHAR(12)
READS SQL DATA
BEGIN
    DECLARE v_level VARCHAR(12) DEFAULT NULL;
    IF p_speed_kph IS NULL OR p_speed_limit_kph IS NULL OR p_speed_limit_kph <= 0 THEN
        RETURN NULL;
    END IF;
    SELECT congestion_level
      INTO v_level
      FROM congestion_levels
     WHERE p_speed_kph / p_speed_limit_kph >= min_speed_ratio
       AND p_speed_kph / p_speed_limit_kph < max_speed_ratio
     ORDER BY sort_order
     LIMIT 1;
    RETURN v_level;
END$$

DELIMITER ;

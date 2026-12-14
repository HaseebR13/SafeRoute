-- ==================================================
-- SafeRoute Database
-- File: 25_views.sql
-- Purpose: Views for the application, the assistant,
--          reports and dashboards
-- Dependencies: 02_system_core.sql .. 24_functions.sql
-- ==================================================
-- vw_hospital_bed_availability is the single authoritative source of
-- free beds; the API reads hospital bed counts from it.
-- Times are UTC; "local" dates use Lahore time (UTC+5).

USE SafeRouteDB;

-- ---------- Hospitals and beds ----------

CREATE OR REPLACE VIEW vw_hospital_bed_availability AS
SELECT c.hospital_id,
       h.hospital_name,
       h.is_er_open,
       c.bed_category_code,
       c.total_beds,
       c.occupied_beds,
       c.out_of_service_beds,
       COALESCE(r.reserved_beds, 0) AS reserved_beds,
       COALESCE(r.admitted_beds, 0) AS admitted_beds,
       c.total_beds - c.occupied_beds - c.out_of_service_beds
           - COALESCE(r.reserved_beds, 0) - COALESCE(r.admitted_beds, 0) AS available_beds,
       c.updated_at
FROM hospital_bed_capacity c
JOIN hospitals h ON h.hospital_id = c.hospital_id
LEFT JOIN (
    SELECT hospital_id,
           bed_category_code,
           SUM(CASE WHEN status = 'Reserved' THEN 1 ELSE 0 END) AS reserved_beds,
           SUM(CASE WHEN status = 'Admitted' THEN 1 ELSE 0 END) AS admitted_beds
    FROM bed_reservations
    WHERE status IN ('Reserved', 'Admitted')
    GROUP BY hospital_id, bed_category_code
) r ON r.hospital_id = c.hospital_id AND r.bed_category_code = c.bed_category_code;

CREATE OR REPLACE VIEW vw_available_hospitals AS
SELECT h.hospital_id,
       h.hospital_name,
       h.location_id,
       l.location_name,
       a.area_name,
       h.emergency_phone,
       SUM(b.available_beds) AS available_beds,
       SUM(CASE WHEN b.bed_category_code = 'GENERAL_ER' THEN b.available_beds ELSE 0 END) AS general_er_beds,
       SUM(CASE WHEN b.bed_category_code = 'TRAUMA'     THEN b.available_beds ELSE 0 END) AS trauma_beds,
       SUM(CASE WHEN b.bed_category_code = 'CARDIAC'    THEN b.available_beds ELSE 0 END) AS cardiac_beds,
       SUM(CASE WHEN b.bed_category_code = 'ICU'        THEN b.available_beds ELSE 0 END) AS icu_beds,
       SUM(CASE WHEN b.bed_category_code = 'PAEDIATRIC' THEN b.available_beds ELSE 0 END) AS paediatric_beds
FROM hospitals h
JOIN locations l ON l.location_id = h.location_id
LEFT JOIN areas a ON a.area_id = l.area_id
JOIN vw_hospital_bed_availability b ON b.hospital_id = h.hospital_id
WHERE h.is_er_open = 1
GROUP BY h.hospital_id, h.hospital_name, h.location_id, l.location_name, a.area_name, h.emergency_phone
HAVING SUM(b.available_beds) > 0;

-- ---------- Ambulances ----------

CREATE OR REPLACE VIEW vw_available_ambulances AS
SELECT a.ambulance_id,
       a.call_sign,
       a.registration_number,
       t.type_name AS ambulance_type,
       s.station_name AS home_station,
       a.current_location_id,
       l.location_name AS current_location,
       ar.area_name,
       a.location_updated_at,
       a.fuel_level_percent
FROM ambulances a
JOIN ambulance_statuses st ON st.status_code = a.status_code AND st.is_dispatchable = 1
JOIN ambulance_types t ON t.ambulance_type_code = a.ambulance_type_code
JOIN locations l ON l.location_id = a.current_location_id
LEFT JOIN areas ar ON ar.area_id = l.area_id
LEFT JOIN ambulance_stations s ON s.station_id = a.home_station_id;

CREATE OR REPLACE VIEW vw_ambulance_status AS
SELECT a.ambulance_id,
       a.call_sign,
       a.ambulance_type_code,
       a.status_code,
       st.status_name,
       st.is_dispatchable,
       a.current_location_id,
       l.location_name AS current_location,
       a.location_updated_at,
       a.status_updated_at,
       a.status_updated_by,
       a.fuel_level_percent,
       i.incident_id AS current_incident_id,
       (SELECT MAX(m.completed_at)
          FROM ambulance_maintenance m
         WHERE m.ambulance_id = a.ambulance_id) AS last_maintenance_at
FROM ambulances a
JOIN ambulance_statuses st ON st.status_code = a.status_code
JOIN locations l ON l.location_id = a.current_location_id
LEFT JOIN incidents i
       ON i.assigned_ambulance_id = a.ambulance_id
      AND i.status_code IN (SELECT status_code FROM incident_statuses WHERE is_active = 1);

-- ---------- Incidents ----------

CREATE OR REPLACE VIEW vw_active_incidents AS
SELECT i.incident_id,
       i.emergency_type,
       et.category_code,
       i.severity_level,
       sl.level_name AS severity_name,
       sl.target_response_minutes,
       i.status_code,
       i.hospital_decision,
       i.location_id,
       l.location_name,
       ar.area_name,
       i.assigned_ambulance_id,
       i.destination_hospital_id,
       h.hospital_name,
       i.registered_by,
       i.registered_at,
       i.assigned_at,
       i.at_scene_at,
       fn_calculate_response_time(i.registered_at, UTC_TIMESTAMP(3)) AS minutes_open
FROM incidents i
JOIN incident_statuses s ON s.status_code = i.status_code AND s.is_terminal = 0
JOIN emergency_types et ON et.emergency_type = i.emergency_type
JOIN severity_levels sl ON sl.severity_level = i.severity_level
JOIN locations l ON l.location_id = i.location_id
LEFT JOIN areas ar ON ar.area_id = l.area_id
LEFT JOIN hospitals h ON h.hospital_id = i.destination_hospital_id;

CREATE OR REPLACE VIEW vw_completed_incidents AS
SELECT i.incident_id,
       i.emergency_type,
       i.severity_level,
       sl.target_response_minutes,
       i.status_code,
       i.cancellation_reason,
       i.assigned_ambulance_id,
       i.destination_hospital_id,
       i.registered_at,
       i.assigned_at,
       i.at_scene_at,
       i.completed_at,
       fn_calculate_response_time(i.registered_at, i.assigned_at) AS assignment_minutes,
       fn_calculate_response_time(i.registered_at, i.at_scene_at) AS response_minutes,
       fn_calculate_response_time(i.registered_at, i.completed_at) AS total_minutes,
       (SELECT fn_calculate_response_time(j.started_at, j.completed_at)
          FROM journey_legs j
         WHERE j.incident_id = i.incident_id AND j.leg_type = 'ToPatient' AND j.outcome = 'Completed'
         ORDER BY j.completed_at DESC LIMIT 1) AS to_patient_minutes,
       (SELECT fn_calculate_response_time(j.started_at, j.completed_at)
          FROM journey_legs j
         WHERE j.incident_id = i.incident_id AND j.leg_type = 'ToHospital' AND j.outcome = 'Completed'
         ORDER BY j.completed_at DESC LIMIT 1) AS to_hospital_minutes,
       CASE WHEN i.at_scene_at IS NULL THEN NULL
            WHEN fn_calculate_response_time(i.registered_at, i.at_scene_at) <= sl.target_response_minutes THEN 1
            ELSE 0 END AS met_response_target
FROM incidents i
JOIN incident_statuses s ON s.status_code = i.status_code AND s.is_terminal = 1
JOIN severity_levels sl ON sl.severity_level = i.severity_level;

CREATE OR REPLACE VIEW vw_incident_timeline AS
SELECT h.incident_id,
       h.changed_at AS event_at,
       'Status' AS event_type,
       CONCAT(COALESCE(h.old_status_code, 'New'), ' -> ', h.new_status_code) AS detail,
       h.changed_by AS actor
FROM incident_status_history h
UNION ALL
SELECT d.incident_id, d.confirmed_at, 'Assignment',
       CONCAT(d.assignment_type, ': ', d.ambulance_id, ' to ', d.hospital_id,
              CASE WHEN d.is_override = 1 THEN CONCAT(' (override: ', d.override_reason, ')') ELSE '' END),
       d.dispatcher_username
FROM dispatch_assignments d
UNION ALL
SELECT r.incident_id, r.responded_at, 'HospitalResponse',
       CONCAT(r.hospital_id, ' ', r.response), r.responded_by
FROM hospital_responses r
UNION ALL
SELECT b.incident_id, b.reserved_at, 'BedReserved',
       CONCAT(b.bed_category_code, ' bed at ', b.hospital_id), NULL
FROM bed_reservations b;

-- ---------- Dispatch ----------

CREATE OR REPLACE VIEW vw_active_dispatches AS
SELECT d.assignment_id,
       d.incident_id,
       d.revision,
       d.assignment_type,
       i.status_code,
       i.hospital_decision,
       d.ambulance_id,
       d.hospital_id,
       d.dispatcher_username,
       d.confirmed_at,
       d.estimated_pickup_minutes,
       d.estimated_hospital_minutes,
       d.confirmed_at + INTERVAL ROUND(d.estimated_pickup_minutes * 60) SECOND AS expected_pickup_at,
       d.confirmed_at + INTERVAL ROUND((d.estimated_pickup_minutes + d.estimated_hospital_minutes) * 60) SECOND
           AS expected_hospital_arrival_at
FROM dispatch_assignments d
JOIN incidents i ON i.incident_id = d.incident_id
JOIN incident_statuses s ON s.status_code = i.status_code AND s.is_active = 1
WHERE d.revision = (SELECT MAX(d2.revision) FROM dispatch_assignments d2 WHERE d2.incident_id = d.incident_id);

CREATE OR REPLACE VIEW vw_dispatch_history AS
SELECT d.assignment_id,
       d.incident_id,
       d.revision,
       d.assignment_type,
       i.emergency_type,
       i.severity_level,
       d.ambulance_id,
       d.hospital_id,
       d.recommended_ambulance_id,
       d.recommended_hospital_id,
       CASE WHEN d.recommended_ambulance_id IS NULL THEN NULL
            WHEN d.recommended_ambulance_id = d.ambulance_id AND d.recommended_hospital_id = d.hospital_id THEN 1
            ELSE 0 END AS followed_recommendation,
       d.is_override,
       d.override_reason,
       d.dispatcher_username,
       d.confirmed_at,
       d.estimated_pickup_minutes,
       d.estimated_hospital_minutes,
       (SELECT r.response FROM hospital_responses r
         WHERE r.assignment_id = d.assignment_id
         ORDER BY r.responded_at DESC LIMIT 1) AS hospital_response
FROM dispatch_assignments d
JOIN incidents i ON i.incident_id = d.incident_id;

-- ---------- Reports ----------

CREATE OR REPLACE VIEW vw_daily_incident_summary AS
SELECT DATE(i.registered_at + INTERVAL 5 HOUR) AS incident_date,
       COUNT(*) AS total_incidents,
       SUM(CASE WHEN i.severity_level >= 4 THEN 1 ELSE 0 END) AS high_severity_incidents,
       SUM(CASE WHEN i.status_code = 'Closed' THEN 1 ELSE 0 END) AS closed_incidents,
       SUM(CASE WHEN i.status_code = 'Cancelled' THEN 1 ELSE 0 END) AS cancelled_incidents,
       SUM(CASE WHEN s.is_terminal = 0 THEN 1 ELSE 0 END) AS open_incidents,
       ROUND(AVG(fn_calculate_response_time(i.registered_at, i.at_scene_at)), 2) AS avg_response_minutes
FROM incidents i
JOIN incident_statuses s ON s.status_code = i.status_code
GROUP BY DATE(i.registered_at + INTERVAL 5 HOUR);

CREATE OR REPLACE VIEW vw_average_response_time AS
SELECT sl.severity_level,
       sl.level_name,
       sl.target_response_minutes,
       COUNT(i.at_scene_at) AS responses,
       ROUND(AVG(fn_calculate_response_time(i.registered_at, i.assigned_at)), 2) AS avg_assignment_minutes,
       ROUND(AVG(fn_calculate_response_time(i.registered_at, i.at_scene_at)), 2) AS avg_response_minutes,
       ROUND(100 * SUM(CASE WHEN fn_calculate_response_time(i.registered_at, i.at_scene_at) <= sl.target_response_minutes
                            THEN 1 ELSE 0 END) / NULLIF(COUNT(i.at_scene_at), 0), 1) AS percent_within_target
FROM severity_levels sl
LEFT JOIN incidents i ON i.severity_level = sl.severity_level
GROUP BY sl.severity_level, sl.level_name, sl.target_response_minutes;

CREATE OR REPLACE VIEW vw_ambulance_performance AS
SELECT a.ambulance_id,
       a.call_sign,
       a.ambulance_type_code,
       (SELECT COUNT(DISTINCT d.incident_id) FROM dispatch_assignments d
         WHERE d.ambulance_id = a.ambulance_id) AS incidents_assigned,
       (SELECT COUNT(*) FROM incidents i
         WHERE i.assigned_ambulance_id = a.ambulance_id AND i.status_code = 'Closed') AS incidents_completed,
       (SELECT ROUND(AVG(fn_calculate_response_time(i.assigned_at, i.at_scene_at)), 2) FROM incidents i
         WHERE i.assigned_ambulance_id = a.ambulance_id) AS avg_minutes_to_scene,
       (SELECT ROUND(AVG(fn_calculate_response_time(j.started_at, j.completed_at)), 2) FROM journey_legs j
         WHERE j.ambulance_id = a.ambulance_id AND j.leg_type = 'ToHospital' AND j.outcome = 'Completed') AS avg_transport_minutes,
       (SELECT MAX(d.confirmed_at) FROM dispatch_assignments d
         WHERE d.ambulance_id = a.ambulance_id) AS last_assigned_at
FROM ambulances a;

CREATE OR REPLACE VIEW vw_hospital_performance AS
SELECT h.hospital_id,
       h.hospital_name,
       (SELECT COUNT(DISTINCT d.incident_id) FROM dispatch_assignments d
         WHERE d.hospital_id = h.hospital_id) AS incidents_sent,
       (SELECT COUNT(*) FROM hospital_responses r
         WHERE r.hospital_id = h.hospital_id AND r.response = 'Accepted') AS accepted,
       (SELECT COUNT(*) FROM hospital_responses r
         WHERE r.hospital_id = h.hospital_id AND r.response = 'Rejected') AS rejected,
       (SELECT ROUND(100 * SUM(CASE WHEN r.response = 'Accepted' THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0), 1)
          FROM hospital_responses r WHERE r.hospital_id = h.hospital_id) AS acceptance_rate_percent,
       (SELECT COUNT(*) FROM bed_reservations b
         WHERE b.hospital_id = h.hospital_id AND b.admitted_at IS NOT NULL) AS patients_admitted
FROM hospitals h;

-- ---------- Traffic and machine learning ----------

CREATE OR REPLACE VIEW vw_traffic_summary AS
SELECT rs.origin_location_id,
       rs.destination_location_id,
       lo.location_name AS origin_name,
       ld.location_name AS destination_name,
       r.road_name,
       r.category_code,
       rs.distance_km,
       rs.speed_limit_kph,
       rs.segment_status,
       CASE WHEN EXISTS (SELECT 1 FROM road_segments rev
                          WHERE rev.origin_location_id = rs.destination_location_id
                            AND rev.destination_location_id = rs.origin_location_id)
            THEN 'Two-way' ELSE 'One-way' END AS direction,
       COALESCE(o.observation_count, 0) AS observation_count,
       o.average_speed_kph,
       fn_congestion_level(o.average_speed_kph, rs.speed_limit_kph) AS congestion_level,
       fn_calculate_travel_time(rs.distance_km, rs.speed_limit_kph) AS free_flow_minutes,
       fn_calculate_travel_time(rs.distance_km, o.average_speed_kph) AS typical_minutes,
       rs.updated_at
FROM road_segments rs
JOIN locations lo ON lo.location_id = rs.origin_location_id
JOIN locations ld ON ld.location_id = rs.destination_location_id
LEFT JOIN roads r ON r.road_id = rs.road_id
LEFT JOIN (
    SELECT origin_location_id, destination_location_id,
           COUNT(*) AS observation_count,
           ROUND(AVG(average_speed_kph), 2) AS average_speed_kph
    FROM traffic_observations
    WHERE origin_location_id IS NOT NULL
    GROUP BY origin_location_id, destination_location_id
) o ON o.origin_location_id = rs.origin_location_id AND o.destination_location_id = rs.destination_location_id;

-- Average speed per segment, weekday and hour: the shape of the data the
-- traffic model learns from.
CREATE OR REPLACE VIEW vw_traffic_hourly_profile AS
SELECT t.origin_location_id,
       t.destination_location_id,
       t.local_weekday,
       t.local_hour,
       t.data_source,
       COUNT(*) AS samples,
       ROUND(AVG(t.average_speed_kph), 2) AS average_speed_kph,
       ROUND(AVG(t.vehicle_count), 1) AS average_vehicle_count
FROM traffic_observations t
WHERE t.origin_location_id IS NOT NULL
GROUP BY t.origin_location_id, t.destination_location_id, t.local_weekday, t.local_hour, t.data_source;

CREATE OR REPLACE VIEW vw_ml_prediction_accuracy AS
SELECT v.model_version_id,
       v.model_code,
       m.model_name,
       v.version_label,
       v.data_source,
       (SELECT COUNT(*) FROM traffic_predictions p WHERE p.model_version_id = v.model_version_id) AS predictions,
       (SELECT COUNT(p.actual_speed_kph) FROM traffic_predictions p WHERE p.model_version_id = v.model_version_id) AS predictions_with_actual,
       (SELECT ROUND(AVG(p.absolute_error_kph), 3) FROM traffic_predictions p
         WHERE p.model_version_id = v.model_version_id) AS live_mae,
       (SELECT ROUND(SQRT(AVG(p.absolute_error_kph * p.absolute_error_kph)), 3) FROM traffic_predictions p
         WHERE p.model_version_id = v.model_version_id) AS live_rmse,
       (SELECT e.metric_value FROM ml_model_evaluations e
         WHERE e.model_version_id = v.model_version_id AND e.dataset = 'test' AND e.metric_code = 'MAE') AS test_mae,
       (SELECT e.metric_value FROM ml_model_evaluations e
         WHERE e.model_version_id = v.model_version_id AND e.dataset = 'test' AND e.metric_code = 'RMSE') AS test_rmse,
       (SELECT e.metric_value FROM ml_model_evaluations e
         WHERE e.model_version_id = v.model_version_id AND e.dataset = 'test' AND e.metric_code = 'R2') AS test_r2
FROM ml_model_versions v
JOIN ml_models m ON m.model_code = v.model_code;

-- ---------- Dashboard, privacy and access control ----------

CREATE OR REPLACE VIEW vw_dashboard_statistics AS
SELECT
    (SELECT COUNT(*) FROM incidents i JOIN incident_statuses s ON s.status_code = i.status_code
      WHERE s.is_terminal = 0) AS open_incidents,
    (SELECT COUNT(*) FROM incidents WHERE status_code = 'Registered') AS awaiting_dispatch,
    (SELECT COUNT(*) FROM ambulances a JOIN ambulance_statuses s ON s.status_code = a.status_code
      WHERE s.is_dispatchable = 1) AS available_ambulances,
    (SELECT COUNT(*) FROM ambulances) AS total_ambulances,
    (SELECT COALESCE(SUM(available_beds), 0) FROM vw_hospital_bed_availability WHERE is_er_open = 1) AS free_emergency_beds,
    (SELECT COUNT(*) FROM road_segments WHERE segment_status <> 'Open') AS closed_road_segments,
    (SELECT COUNT(*) FROM incidents
      WHERE registered_at >= TIMESTAMP(DATE(UTC_TIMESTAMP() + INTERVAL 5 HOUR)) - INTERVAL 5 HOUR) AS incidents_today,
    (SELECT ROUND(AVG(fn_calculate_response_time(registered_at, at_scene_at)), 2) FROM incidents
      WHERE at_scene_at >= TIMESTAMP(DATE(UTC_TIMESTAMP() + INTERVAL 5 HOUR)) - INTERVAL 5 HOUR) AS avg_response_minutes_today;

-- Patient data without names, contacts or notes (data minimization).
CREATE OR REPLACE VIEW vw_patient_summary AS
SELECT p.patient_id,
       p.incident_id,
       i.emergency_type,
       i.severity_level,
       p.is_identified,
       CASE WHEN p.age_years IS NULL THEN 'Unknown'
            WHEN p.age_years < 13 THEN 'Child'
            WHEN p.age_years < 18 THEN 'Adolescent'
            WHEN p.age_years < 65 THEN 'Adult'
            ELSE 'Older adult' END AS age_group,
       p.gender,
       i.destination_hospital_id,
       CASE WHEN EXISTS (SELECT 1 FROM bed_reservations b
                          WHERE b.patient_id = p.patient_id AND b.status = 'Admitted') THEN 1 ELSE 0 END AS is_admitted
FROM patients p
JOIN incidents i ON i.incident_id = p.incident_id;

CREATE OR REPLACE VIEW vw_role_permissions AS
SELECT r.role_code,
       r.role_name,
       p.permission_code,
       p.description AS permission_description
FROM roles r
JOIN role_permissions rp ON rp.role_code = r.role_code
JOIN permissions p ON p.permission_code = rp.permission_code;

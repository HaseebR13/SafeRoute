-- ==================================================
-- SafeRoute Database (MySQL only, optional)
-- File: optional/01_database_roles.sql
-- Purpose: Least-privilege MySQL roles for the application,
--          for reporting and for administration
-- Dependencies: every schema file (run as a MySQL administrator,
--               for example root in MySQL Workbench)
-- ==================================================
-- setup.py never runs this file. Roles hold permissions; they cannot log in.
-- To use one, create an account and grant it the role, choosing your own
-- password at the prompt or in Workbench. Never save the password here:
--
--   CREATE USER 'saferoute_app'@'localhost' IDENTIFIED BY '<choose a password>';
--   GRANT saferoute_app_role TO 'saferoute_app'@'localhost';
--   SET DEFAULT ROLE saferoute_app_role TO 'saferoute_app'@'localhost';
--
-- If your database has another name, replace SafeRouteDB below.

USE SafeRouteDB;

CREATE ROLE IF NOT EXISTS saferoute_app_role, saferoute_report_role, saferoute_schema_admin_role;

-- The API reads and writes rows and calls functions. It cannot change the
-- schema, so a bug or an injected statement cannot drop a table.
GRANT SELECT, INSERT, UPDATE, DELETE, EXECUTE ON SafeRouteDB.* TO saferoute_app_role;

-- Reports read views only. vw_patient_summary has age group and gender but
-- no names or phone numbers, and the patients table itself is not granted.
GRANT SELECT ON SafeRouteDB.vw_hospital_bed_availability TO saferoute_report_role;
GRANT SELECT ON SafeRouteDB.vw_available_hospitals TO saferoute_report_role;
GRANT SELECT ON SafeRouteDB.vw_available_ambulances TO saferoute_report_role;
GRANT SELECT ON SafeRouteDB.vw_ambulance_status TO saferoute_report_role;
GRANT SELECT ON SafeRouteDB.vw_active_incidents TO saferoute_report_role;
GRANT SELECT ON SafeRouteDB.vw_completed_incidents TO saferoute_report_role;
GRANT SELECT ON SafeRouteDB.vw_incident_timeline TO saferoute_report_role;
GRANT SELECT ON SafeRouteDB.vw_active_dispatches TO saferoute_report_role;
GRANT SELECT ON SafeRouteDB.vw_dispatch_history TO saferoute_report_role;
GRANT SELECT ON SafeRouteDB.vw_daily_incident_summary TO saferoute_report_role;
GRANT SELECT ON SafeRouteDB.vw_average_response_time TO saferoute_report_role;
GRANT SELECT ON SafeRouteDB.vw_ambulance_performance TO saferoute_report_role;
GRANT SELECT ON SafeRouteDB.vw_hospital_performance TO saferoute_report_role;
GRANT SELECT ON SafeRouteDB.vw_traffic_summary TO saferoute_report_role;
GRANT SELECT ON SafeRouteDB.vw_traffic_hourly_profile TO saferoute_report_role;
GRANT SELECT ON SafeRouteDB.vw_ml_prediction_accuracy TO saferoute_report_role;
GRANT SELECT ON SafeRouteDB.vw_dashboard_statistics TO saferoute_report_role;
GRANT SELECT ON SafeRouteDB.vw_patient_summary TO saferoute_report_role;
GRANT SELECT ON SafeRouteDB.vw_role_permissions TO saferoute_report_role;
GRANT EXECUTE ON PROCEDURE SafeRouteDB.sp_generate_daily_report TO saferoute_report_role;
GRANT EXECUTE ON PROCEDURE SafeRouteDB.sp_get_dispatch_history TO saferoute_report_role;
GRANT EXECUTE ON PROCEDURE SafeRouteDB.sp_get_incident_timeline TO saferoute_report_role;

-- Runs setup.py install/upgrade. Creating functions and triggers on a server
-- with binary logging also needs log_bin_trust_function_creators = ON
-- (set in compose.yaml) or the SUPER/SET_ANY_DEFINER privilege.
GRANT ALL PRIVILEGES ON SafeRouteDB.* TO saferoute_schema_admin_role;

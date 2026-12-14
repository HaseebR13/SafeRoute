-- ==================================================
-- SafeRoute Database
-- File: 23_indexes.sql
-- Purpose: Secondary indexes for the application's frequent
--          queries and reports
-- Dependencies: 02_system_core.sql .. 22_audit_logs.sql
-- ==================================================
-- Primary keys, UNIQUE constraints and foreign keys are declared with
-- their tables; InnoDB indexes every foreign key automatically. This
-- file adds only indexes that serve a specific query. When a composite
-- index below starts with a foreign key column, MySQL drops the
-- automatic single-column index, so no index is duplicated.
--
-- MySQL 8.4 has no CREATE INDEX IF NOT EXISTS, so this helper checks
-- information_schema first. That keeps the file safe to run again.

USE SafeRouteDB;

DELIMITER $$

CREATE PROCEDURE IF NOT EXISTS sp_create_index_if_missing(
    IN p_table_name VARCHAR(64),
    IN p_index_name VARCHAR(64),
    IN p_columns    VARCHAR(300)
)
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.statistics
        WHERE table_schema = DATABASE()
          AND table_name = p_table_name
          AND index_name = p_index_name
    ) THEN
        SET @create_index_sql = CONCAT('CREATE INDEX ', p_index_name, ' ON ', p_table_name, ' (', p_columns, ')');
        PREPARE create_index_statement FROM @create_index_sql;
        EXECUTE create_index_statement;
        DEALLOCATE PREPARE create_index_statement;
    END IF;
END$$

DELIMITER ;

-- Available ambulances: WHERE status_code = 'Available'
CALL sp_create_index_if_missing('ambulances', 'ix_ambulances_status_location', 'status_code, current_location_id');

-- Active incidents and the dispatch queue: WHERE status_code ... ORDER BY registered_at
CALL sp_create_index_if_missing('incidents', 'ix_incidents_status_registered', 'status_code, registered_at');
-- Search by date and severity, daily reports
CALL sp_create_index_if_missing('incidents', 'ix_incidents_registered_severity', 'registered_at, severity_level');
-- Hospital and driver boards: WHERE destination_hospital_id = ? / assigned_ambulance_id = ? ORDER BY registered_at
CALL sp_create_index_if_missing('incidents', 'ix_incidents_hospital_registered', 'destination_hospital_id, registered_at');
CALL sp_create_index_if_missing('incidents', 'ix_incidents_ambulance_registered', 'assigned_ambulance_id, registered_at');

-- Incident timeline and status history
CALL sp_create_index_if_missing('incident_status_history', 'ix_incident_status_history_incident_time', 'incident_id, changed_at');
CALL sp_create_index_if_missing('ambulance_status_history', 'ix_ambulance_status_history_ambulance_time', 'ambulance_id, changed_at');
CALL sp_create_index_if_missing('ambulance_location_history', 'ix_ambulance_location_history_ambulance_time', 'ambulance_id, recorded_at');
CALL sp_create_index_if_missing('ambulance_location_history', 'ix_ambulance_location_history_time', 'recorded_at');

-- Bed availability: count active reservations per hospital and category
CALL sp_create_index_if_missing('bed_reservations', 'ix_bed_reservations_capacity_status', 'hospital_id, bed_category_code, status');
-- Hospital reservation history
CALL sp_create_index_if_missing('bed_reservations', 'ix_bed_reservations_reserved_at', 'reserved_at');
CALL sp_create_index_if_missing('hospital_responses', 'ix_hospital_responses_hospital_time', 'hospital_id, responded_at');

-- Dispatch history
CALL sp_create_index_if_missing('dispatch_assignments', 'ix_dispatch_assignments_confirmed', 'confirmed_at');
CALL sp_create_index_if_missing('dispatch_assignments', 'ix_dispatch_assignments_ambulance_time', 'ambulance_id, confirmed_at');

-- Traffic by road and time; training exports by time
CALL sp_create_index_if_missing('traffic_observations', 'ix_traffic_observations_segment_time', 'origin_location_id, destination_location_id, observed_at');
CALL sp_create_index_if_missing('traffic_observations', 'ix_traffic_observations_time', 'observed_at');
CALL sp_create_index_if_missing('traffic_predictions', 'ix_traffic_predictions_segment_time', 'origin_location_id, destination_location_id, predicted_for');

-- Console event list (ORDER BY occurred_at DESC LIMIT 16) and record history
CALL sp_create_index_if_missing('audit_logs', 'ix_audit_logs_time', 'occurred_at');
CALL sp_create_index_if_missing('audit_logs', 'ix_audit_logs_entity_time', 'entity_type, entity_id, occurred_at');

-- Assistant conversation history: WHERE username = ? ORDER BY created_at
CALL sp_create_index_if_missing('chat_messages', 'ix_chat_messages_user_time', 'username, created_at');
CALL sp_create_index_if_missing('assistant_proposals', 'ix_assistant_proposals_user_time', 'username, created_at');

-- Sign-in history and notifications
CALL sp_create_index_if_missing('login_attempts', 'ix_login_attempts_entered_time', 'username_entered, attempted_at');
CALL sp_create_index_if_missing('notifications', 'ix_notifications_time', 'created_at');
CALL sp_create_index_if_missing('notification_recipients', 'ix_notification_recipients_unread', 'username, read_at');

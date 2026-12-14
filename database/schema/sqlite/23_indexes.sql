-- ==================================================
-- SafeRoute Database (SQLite version)
-- File: 23_indexes.sql
-- Purpose: Secondary indexes for frequent queries, plus
--          indexes on foreign key columns
-- Dependencies: 02_system_core.sql .. 22_audit_logs.sql
-- ==================================================
-- Unlike InnoDB, SQLite does not index foreign key columns by itself,
-- so the second part of this file adds them where joins or parent
-- lookups use them.

-- ---------- Indexes that serve specific queries (same as MySQL) ----------
CREATE INDEX IF NOT EXISTS ix_ambulances_status_location ON ambulances (status_code, current_location_id);
CREATE INDEX IF NOT EXISTS ix_incidents_status_registered ON incidents (status_code, registered_at);
CREATE INDEX IF NOT EXISTS ix_incidents_registered_severity ON incidents (registered_at, severity_level);
CREATE INDEX IF NOT EXISTS ix_incidents_hospital_registered ON incidents (destination_hospital_id, registered_at);
CREATE INDEX IF NOT EXISTS ix_incidents_ambulance_registered ON incidents (assigned_ambulance_id, registered_at);
CREATE INDEX IF NOT EXISTS ix_incident_status_history_incident_time ON incident_status_history (incident_id, changed_at);
CREATE INDEX IF NOT EXISTS ix_ambulance_status_history_ambulance_time ON ambulance_status_history (ambulance_id, changed_at);
CREATE INDEX IF NOT EXISTS ix_ambulance_location_history_ambulance_time ON ambulance_location_history (ambulance_id, recorded_at);
CREATE INDEX IF NOT EXISTS ix_ambulance_location_history_time ON ambulance_location_history (recorded_at);
CREATE INDEX IF NOT EXISTS ix_bed_reservations_capacity_status ON bed_reservations (hospital_id, bed_category_code, status);
CREATE INDEX IF NOT EXISTS ix_bed_reservations_reserved_at ON bed_reservations (reserved_at);
CREATE INDEX IF NOT EXISTS ix_hospital_responses_hospital_time ON hospital_responses (hospital_id, responded_at);
CREATE INDEX IF NOT EXISTS ix_dispatch_assignments_confirmed ON dispatch_assignments (confirmed_at);
CREATE INDEX IF NOT EXISTS ix_dispatch_assignments_ambulance_time ON dispatch_assignments (ambulance_id, confirmed_at);
CREATE INDEX IF NOT EXISTS ix_traffic_observations_segment_time ON traffic_observations (origin_location_id, destination_location_id, observed_at);
CREATE INDEX IF NOT EXISTS ix_traffic_observations_time ON traffic_observations (observed_at);
CREATE INDEX IF NOT EXISTS ix_traffic_predictions_segment_time ON traffic_predictions (origin_location_id, destination_location_id, predicted_for);
CREATE INDEX IF NOT EXISTS ix_audit_logs_time ON audit_logs (occurred_at);
CREATE INDEX IF NOT EXISTS ix_audit_logs_entity_time ON audit_logs (entity_type, entity_id, occurred_at);
CREATE INDEX IF NOT EXISTS ix_chat_messages_user_time ON chat_messages (username, created_at);
CREATE INDEX IF NOT EXISTS ix_assistant_proposals_user_time ON assistant_proposals (username, created_at);
CREATE INDEX IF NOT EXISTS ix_login_attempts_entered_time ON login_attempts (username_entered, attempted_at);
CREATE INDEX IF NOT EXISTS ix_notifications_time ON notifications (created_at);
CREATE INDEX IF NOT EXISTS ix_notification_recipients_unread ON notification_recipients (username, read_at);

-- ---------- Foreign key columns (InnoDB creates these automatically) ----------
CREATE INDEX IF NOT EXISTS ix_locations_area ON locations (area_id);
CREATE INDEX IF NOT EXISTS ix_road_segments_destination ON road_segments (destination_location_id);
CREATE INDEX IF NOT EXISTS ix_road_segments_road ON road_segments (road_id);
CREATE INDEX IF NOT EXISTS ix_road_status_history_segment ON road_status_history (origin_location_id, destination_location_id);
CREATE INDEX IF NOT EXISTS ix_ambulance_stations_location ON ambulance_stations (location_id);
CREATE INDEX IF NOT EXISTS ix_ambulances_location ON ambulances (current_location_id);
CREATE INDEX IF NOT EXISTS ix_ambulances_station ON ambulances (home_station_id);
CREATE INDEX IF NOT EXISTS ix_ambulance_equipment_type ON ambulance_equipment (equipment_code);
CREATE INDEX IF NOT EXISTS ix_ambulance_maintenance_ambulance ON ambulance_maintenance (ambulance_id);
CREATE INDEX IF NOT EXISTS ix_hospitals_location ON hospitals (location_id);
CREATE INDEX IF NOT EXISTS ix_hospital_capacity_history_capacity ON hospital_capacity_history (hospital_id, bed_category_code);
CREATE INDEX IF NOT EXISTS ix_users_role ON users (role_code);
CREATE INDEX IF NOT EXISTS ix_users_ambulance ON users (linked_ambulance_id);
CREATE INDEX IF NOT EXISTS ix_users_hospital ON users (linked_hospital_id);
CREATE INDEX IF NOT EXISTS ix_login_attempts_user ON login_attempts (username);
CREATE INDEX IF NOT EXISTS ix_password_changes_user ON password_changes (username);
CREATE INDEX IF NOT EXISTS ix_staff_members_station ON staff_members (home_station_id);
CREATE INDEX IF NOT EXISTS ix_staff_shifts_ambulance ON staff_shifts (ambulance_id);
CREATE INDEX IF NOT EXISTS ix_incidents_location ON incidents (location_id);
CREATE INDEX IF NOT EXISTS ix_incidents_type ON incidents (emergency_type);
CREATE INDEX IF NOT EXISTS ix_patients_incident ON patients (incident_id);
CREATE INDEX IF NOT EXISTS ix_dispatch_assignments_hospital ON dispatch_assignments (hospital_id);
CREATE INDEX IF NOT EXISTS ix_hospital_responses_incident ON hospital_responses (incident_id);
CREATE INDEX IF NOT EXISTS ix_hospital_responses_assignment ON hospital_responses (assignment_id);
CREATE INDEX IF NOT EXISTS ix_request_receipts_result ON request_receipts (result_id);
CREATE INDEX IF NOT EXISTS ix_bed_reservations_incident ON bed_reservations (incident_id);
CREATE INDEX IF NOT EXISTS ix_bed_reservations_assignment ON bed_reservations (assignment_id);
CREATE INDEX IF NOT EXISTS ix_bed_reservations_patient ON bed_reservations (patient_id);
CREATE INDEX IF NOT EXISTS ix_journey_legs_incident ON journey_legs (incident_id);
CREATE INDEX IF NOT EXISTS ix_journey_legs_ambulance ON journey_legs (ambulance_id);
CREATE INDEX IF NOT EXISTS ix_route_plans_assignment ON route_plans (assignment_id);
CREATE INDEX IF NOT EXISTS ix_notifications_incident ON notifications (incident_id);
CREATE INDEX IF NOT EXISTS ix_chat_messages_proposal ON chat_messages (proposal_id);
CREATE INDEX IF NOT EXISTS ix_assistant_decisions_incident ON assistant_proposal_decisions (result_incident_id);

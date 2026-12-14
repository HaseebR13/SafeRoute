-- ==================================================
-- SafeRoute Database (MySQL version)
-- File: migrations/mysql/02_copy_legacy_v1_data.sql
-- Purpose: Upgrade step 2 of 2: copy every record from the
--          archived legacy_v1_* tables into the new schema
-- Runs: after 01_archive_legacy_v1.sql and the schema files;
--       setup.py runs the INSERTs in one transaction
-- ==================================================
-- Same rules as the SQLite version. Old text times become DATETIME(3)
-- in UTC through a temporary helper function, removed at the end.
-- Each INSERT skips rows that already exist, so the step can be repeated.
--
-- Not recoverable from the old schema, so left empty: stations, staff,
-- patients, journey legs, notifications. Each migrated incident gets a
-- single status-history row (its state at upgrade time, by 'migration').

-- '2026-12-14T22:34:25.958Z' or '2026-01-12T08:30:00+05:00' -> UTC DATETIME(3).
-- CONVERT_TZ with numeric offsets needs no time zone tables.
CREATE FUNCTION IF NOT EXISTS fn_legacy_v1_utc(p_text VARCHAR(40))
RETURNS DATETIME(3)
DETERMINISTIC NO SQL
RETURN CASE
    WHEN p_text IS NULL OR p_text = '' THEN NULL
    WHEN p_text LIKE '%Z' THEN CAST(REPLACE(LEFT(p_text, CHAR_LENGTH(p_text) - 1), 'T', ' ') AS DATETIME(3))
    WHEN p_text REGEXP '[+-][0-9]{2}:[0-9]{2}$'
        THEN CONVERT_TZ(CAST(REPLACE(LEFT(p_text, CHAR_LENGTH(p_text) - 6), 'T', ' ') AS DATETIME(3)),
                        RIGHT(p_text, 6), '+00:00')
    ELSE CAST(REPLACE(p_text, 'T', ' ') AS DATETIME(3))
END;

-- ---------- Settings ----------
INSERT INTO system_settings (setting_key, setting_value, value_type, description, updated_at, updated_by)
SELECT s.id, s.val, 'text', NULL, UTC_TIMESTAMP(3), 'migration'
FROM legacy_v1_settings s
WHERE NOT EXISTS (SELECT 1 FROM system_settings n WHERE n.setting_key = s.id);

-- ---------- Areas and locations ----------
-- Grid labels look like "Gulberg · 3 / 4"; the part before " · " is the area.
INSERT INTO areas (city_id, area_name, area_type)
SELECT DISTINCT 1, TRIM(SUBSTRING(s.label, 1, LOCATE(' · ', s.label) - 1)), 'Neighbourhood'
FROM legacy_v1_sites s
WHERE LOCATE(' · ', s.label) > 1
  AND NOT EXISTS (SELECT 1 FROM areas a
                   WHERE a.city_id = 1 AND a.area_name = TRIM(SUBSTRING(s.label, 1, LOCATE(' · ', s.label) - 1)));

INSERT INTO locations (location_id, location_name, area_id, location_type, latitude, longitude, created_at, updated_at)
SELECT s.id,
       s.label,
       (SELECT a.area_id FROM areas a
         WHERE a.city_id = 1 AND LOCATE(' · ', s.label) > 1
           AND a.area_name = TRIM(SUBSTRING(s.label, 1, LOCATE(' · ', s.label) - 1))),
       CASE WHEN EXISTS (SELECT 1 FROM legacy_v1_hospitals h WHERE h.node = s.id) THEN 'Hospital' ELSE 'Junction' END,
       s.latitude,
       s.longitude,
       UTC_TIMESTAMP(3),
       UTC_TIMESTAMP(3)
FROM legacy_v1_sites s
WHERE NOT EXISTS (SELECT 1 FROM locations l WHERE l.location_id = s.id);

INSERT INTO road_segments (origin_location_id, destination_location_id, road_id, distance_km, speed_limit_kph,
                           segment_status, status_reason, updated_at, updated_by)
SELECT r.origin, r.destination, NULL, r.km, r.kph,
       CASE WHEN r.blocked <> 0 THEN 'Blocked' ELSE 'Open' END,
       NULL, UTC_TIMESTAMP(3), 'migration'
FROM legacy_v1_roads r
WHERE NOT EXISTS (SELECT 1 FROM road_segments n
                   WHERE n.origin_location_id = r.origin AND n.destination_location_id = r.destination);

-- ---------- Fleet ----------
INSERT INTO ambulances (ambulance_id, call_sign, ambulance_type_code, status_code, current_location_id,
                        location_updated_at, status_updated_at, status_updated_by)
SELECT u.id,
       u.label,
       'BLS',
       CASE WHEN u.available <> 0 THEN 'Available'
            ELSE COALESCE((SELECT CASE i.state WHEN 'HospitalArrived' THEN 'AtHospital' ELSE i.state END
                             FROM legacy_v1_incidents i
                            WHERE i.unit_id = u.id
                              AND i.state IN ('Assigned', 'EnRoute', 'AtScene', 'Transporting', 'HospitalArrived')
                            LIMIT 1), 'Offline') END,
       u.node,
       fn_legacy_v1_utc(u.seen),
       fn_legacy_v1_utc(u.seen),
       'migration'
FROM legacy_v1_units u
WHERE NOT EXISTS (SELECT 1 FROM ambulances a WHERE a.ambulance_id = u.id);

-- ---------- Hospitals and declared capacity ----------
INSERT INTO hospitals (hospital_id, hospital_name, location_id, hospital_type, is_er_open, capacity_updated_at)
SELECT h.id, h.label, h.node, 'Public',
       CASE WHEN h.er <> 0 THEN TRUE ELSE FALSE END,
       fn_legacy_v1_utc(h.updated)
FROM legacy_v1_hospitals h
WHERE NOT EXISTS (SELECT 1 FROM hospitals n WHERE n.hospital_id = h.id);

-- Old beds = beds still free. Held beds become reservations below, so the
-- declared total is free + held and availability is unchanged.
INSERT INTO hospital_bed_capacity (hospital_id, bed_category_code, total_beds, occupied_beds, out_of_service_beds,
                                   updated_at, updated_by)
SELECT h.id, 'GENERAL_ER',
       h.beds + (SELECT COUNT(*) FROM legacy_v1_incidents i
                  WHERE i.hospital_id = h.id AND i.decision IN ('Awaiting', 'Accepted') AND i.state <> 'Cancelled'),
       0, 0,
       fn_legacy_v1_utc(h.updated),
       'migration'
FROM legacy_v1_hospitals h
WHERE NOT EXISTS (SELECT 1 FROM hospital_bed_capacity c WHERE c.hospital_id = h.id);

-- ---------- Accounts ----------
INSERT INTO users (username, role_code, password_hash, is_active, linked_ambulance_id, linked_hospital_id,
                   revision, created_at, updated_at, deactivated_at)
SELECT a.username, a.role, a.hash_value,
       CASE WHEN a.active <> 0 THEN TRUE ELSE FALSE END,
       CASE WHEN a.role = 'Driver' THEN a.resource_id END,
       CASE WHEN a.role = 'Hospital' THEN a.resource_id END,
       a.revision,
       UTC_TIMESTAMP(3),
       UTC_TIMESTAMP(3),
       CASE WHEN a.active = 0 THEN UTC_TIMESTAMP(3) END
FROM legacy_v1_accounts a
WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.username = a.username);

-- ---------- Incidents ----------
INSERT INTO incidents (incident_id, location_id, emergency_type, severity_level, status_code, hospital_decision,
                       registered_by, registered_at, assigned_at, at_scene_at, completed_at,
                       assigned_ambulance_id, destination_hospital_id, revision, route_snapshot, updated_at, updated_by)
SELECT i.id, i.node, i.kind, i.severity, i.state, i.decision,
       (SELECT l.actor FROM legacy_v1_audit_log l
         WHERE l.topic = 'Registered' AND l.ref_id = i.id ORDER BY l.stamp LIMIT 1),
       fn_legacy_v1_utc(i.created),
       fn_legacy_v1_utc(i.assigned),
       fn_legacy_v1_utc(i.at_scene),
       CASE WHEN i.state IN ('Closed', 'Cancelled') THEN fn_legacy_v1_utc(i.updated) END,
       i.unit_id, i.hospital_id, i.rev,
       CASE WHEN JSON_VALID(i.route_data) THEN i.route_data END,
       fn_legacy_v1_utc(i.updated),
       'migration'
FROM legacy_v1_incidents i
WHERE NOT EXISTS (SELECT 1 FROM incidents n WHERE n.incident_id = i.id);

-- ---------- Dispatch history ----------
-- LAG compares each revision with the previous one.
INSERT INTO dispatch_assignments (incident_id, revision, assignment_type, ambulance_id, hospital_id,
                                  dispatcher_username, is_override, override_reason, confirmed_at,
                                  estimated_pickup_minutes, estimated_hospital_minutes,
                                  available_beds_at_confirmation, selection_snapshot)
SELECT d.incident_id, d.revision,
       CASE WHEN d.previous_unit IS NULL THEN 'Initial'
            WHEN d.previous_unit <> d.unit_id THEN 'Reassignment'
            ELSE 'HospitalReselection' END,
       d.unit_id, d.hospital_id, d.actor,
       CASE WHEN d.reason <> '' THEN TRUE ELSE FALSE END,
       NULLIF(d.reason, ''),
       fn_legacy_v1_utc(d.confirmed),
       JSON_VALUE(d.selection_data, '$.Dijkstra.ToPatient.Minutes' RETURNING DECIMAL(8, 2)),
       JSON_VALUE(d.selection_data, '$.Dijkstra.ToHospital.Minutes' RETURNING DECIMAL(8, 2)),
       JSON_VALUE(d.selection_data, '$.AvailableBeds' RETURNING SIGNED),
       d.selection_data
FROM (SELECT r.*, LAG(r.unit_id) OVER (PARTITION BY r.incident_id ORDER BY r.revision) AS previous_unit
        FROM legacy_v1_dispatch_records r) d
WHERE NOT EXISTS (SELECT 1 FROM dispatch_assignments n WHERE n.incident_id = d.incident_id AND n.revision = d.revision)
ORDER BY d.incident_id, d.revision;

INSERT INTO hospital_responses (incident_id, hospital_id, assignment_id, response, responded_at, responded_by)
SELECT x.incident_id, x.hospital_id,
       (SELECT MAX(a.assignment_id) FROM dispatch_assignments a
         WHERE a.incident_id = x.incident_id AND a.hospital_id = x.hospital_id AND a.confirmed_at <= x.responded_at),
       x.response, x.responded_at, x.responded_by
FROM (
    SELECT d.incident_id, d.hospital_id, 'Rejected' AS response,
           COALESCE((SELECT fn_legacy_v1_utc(MIN(l.stamp)) FROM legacy_v1_audit_log l
                      WHERE l.topic = 'Destination declined' AND l.ref_id = d.incident_id AND l.detail = d.hospital_id),
                    (SELECT fn_legacy_v1_utc(i.updated) FROM legacy_v1_incidents i WHERE i.id = d.incident_id))
               AS responded_at,
           (SELECT l.actor FROM legacy_v1_audit_log l
             WHERE l.topic = 'Destination declined' AND l.ref_id = d.incident_id AND l.detail = d.hospital_id
             ORDER BY l.stamp LIMIT 1) AS responded_by
    FROM legacy_v1_declined d
    UNION ALL
    SELECT l.ref_id, l.detail, 'Accepted', fn_legacy_v1_utc(l.stamp), l.actor
    FROM legacy_v1_audit_log l
    WHERE l.topic = 'Arrival accepted'
      AND EXISTS (SELECT 1 FROM legacy_v1_incidents i WHERE i.id = l.ref_id)
      AND EXISTS (SELECT 1 FROM legacy_v1_hospitals h WHERE h.id = l.detail)
) x
WHERE NOT EXISTS (SELECT 1 FROM hospital_responses r
                   WHERE r.incident_id = x.incident_id AND r.hospital_id = x.hospital_id
                     AND r.response = x.response AND r.responded_at = x.responded_at)
ORDER BY x.responded_at;

-- ---------- Beds held by incidents ----------
INSERT INTO bed_reservations (incident_id, assignment_id, hospital_id, bed_category_code, required_bed_category,
                              status, reserved_at, admitted_at)
SELECT i.id,
       (SELECT MAX(a.assignment_id) FROM dispatch_assignments a
         WHERE a.incident_id = i.id AND a.hospital_id = i.hospital_id),
       i.hospital_id,
       'GENERAL_ER',
       et.required_bed_category,
       CASE WHEN i.state IN ('HospitalArrived', 'Closed') THEN 'Admitted' ELSE 'Reserved' END,
       COALESCE((SELECT MAX(a.confirmed_at) FROM dispatch_assignments a
                  WHERE a.incident_id = i.id AND a.hospital_id = i.hospital_id),
                fn_legacy_v1_utc(i.assigned),
                fn_legacy_v1_utc(i.created)),
       CASE WHEN i.state IN ('HospitalArrived', 'Closed') THEN fn_legacy_v1_utc(i.updated) END
FROM legacy_v1_incidents i
JOIN emergency_types et ON et.emergency_type = i.kind
WHERE i.hospital_id IS NOT NULL
  AND i.decision IN ('Awaiting', 'Accepted')
  AND i.state <> 'Cancelled'
  AND NOT EXISTS (SELECT 1 FROM bed_reservations b WHERE b.incident_id = i.id);

-- ---------- Route snapshots into rows ----------
-- JSON paths must be literals in MySQL, so the four legs are listed.
INSERT INTO route_plans (incident_id, assignment_id, route_revision, leg_type, algorithm,
                         origin_location_id, destination_location_id, is_reachable, distance_km,
                         estimated_minutes, nodes_expanded, weight_source, weights_as_of,
                         calculation_reason, calculated_at)
SELECT g.incident_id,
       (SELECT MAX(a.assignment_id) FROM dispatch_assignments a WHERE a.incident_id = g.incident_id),
       1,
       g.leg_type,
       g.algorithm,
       JSON_VALUE(g.leg, '$.Path[0]'),
       JSON_VALUE(g.leg, '$.Path[last]'),
       JSON_UNQUOTE(JSON_EXTRACT(g.leg, '$.Reachable')) = 'true',
       NULL,
       JSON_VALUE(g.leg, '$.Minutes' RETURNING DECIMAL(8, 2)),
       COALESCE(JSON_VALUE(g.leg, '$.NodesExpanded' RETURNING SIGNED), 0),
       COALESCE(JSON_VALUE(g.route_data, '$.WeightSource'), 'Unknown'),
       fn_legacy_v1_utc(JSON_VALUE(g.route_data, '$.AsOf')),
       'Migration',
       g.calculated_at
FROM (
    SELECT i.id AS incident_id, i.route_data, fn_legacy_v1_utc(i.updated) AS calculated_at,
           'ToPatient' AS leg_type, 'dijkstra' AS algorithm, JSON_EXTRACT(i.route_data, '$.Dijkstra.ToPatient') AS leg
    FROM legacy_v1_incidents i WHERE JSON_VALID(i.route_data)
    UNION ALL
    SELECT i.id, i.route_data, fn_legacy_v1_utc(i.updated), 'ToHospital', 'dijkstra', JSON_EXTRACT(i.route_data, '$.Dijkstra.ToHospital')
    FROM legacy_v1_incidents i WHERE JSON_VALID(i.route_data)
    UNION ALL
    SELECT i.id, i.route_data, fn_legacy_v1_utc(i.updated), 'ToPatient', 'astar', JSON_EXTRACT(i.route_data, '$.Astar.ToPatient')
    FROM legacy_v1_incidents i WHERE JSON_VALID(i.route_data)
    UNION ALL
    SELECT i.id, i.route_data, fn_legacy_v1_utc(i.updated), 'ToHospital', 'astar', JSON_EXTRACT(i.route_data, '$.Astar.ToHospital')
    FROM legacy_v1_incidents i WHERE JSON_VALID(i.route_data)
) g
WHERE JSON_TYPE(g.leg) = 'OBJECT'
  AND COALESCE(JSON_LENGTH(g.leg, '$.Path'), 0) > 0
  AND NOT EXISTS (SELECT 1 FROM route_plans p
                   WHERE p.incident_id = g.incident_id AND p.route_revision = 1
                     AND p.leg_type = g.leg_type AND p.algorithm = g.algorithm);

-- JSON_TABLE turns each Path array into one row per step.
INSERT INTO route_plan_steps (route_plan_id, step_number, location_id)
SELECT p.route_plan_id, j.step_number, j.location_id
FROM route_plans p
JOIN legacy_v1_incidents i ON i.id = p.incident_id
JOIN JSON_TABLE(
        CASE CONCAT(p.algorithm, '/', p.leg_type)
            WHEN 'dijkstra/ToPatient'  THEN JSON_EXTRACT(i.route_data, '$.Dijkstra.ToPatient.Path')
            WHEN 'dijkstra/ToHospital' THEN JSON_EXTRACT(i.route_data, '$.Dijkstra.ToHospital.Path')
            WHEN 'astar/ToPatient'     THEN JSON_EXTRACT(i.route_data, '$.Astar.ToPatient.Path')
            ELSE JSON_EXTRACT(i.route_data, '$.Astar.ToHospital.Path') END,
        '$[*]' COLUMNS (step_number FOR ORDINALITY, location_id VARCHAR(48) PATH '$')) j
WHERE p.calculation_reason = 'Migration'
  AND NOT EXISTS (SELECT 1 FROM route_plan_steps s WHERE s.route_plan_id = p.route_plan_id);

-- ---------- Idempotency receipts ----------
INSERT INTO request_receipts (username, action_key, operation, result_id, created_at)
SELECT r.actor, r.action_key, r.operation, r.result_id, UTC_TIMESTAMP(3)
FROM legacy_v1_receipts r
WHERE NOT EXISTS (SELECT 1 FROM request_receipts n WHERE n.username = r.actor AND n.action_key = r.action_key);

-- ---------- Traffic observations ----------
INSERT INTO traffic_observations (series_key, sample_number, origin_location_id, destination_location_id,
                                  observed_at, vehicle_count, average_speed_kph, data_source)
SELECT o.series, o.sample,
       rs.origin_location_id,
       rs.destination_location_id,
       fn_legacy_v1_utc(o.stamp),
       o.vehicle_count, o.speed,
       CASE WHEN o.source_type = 'observed' THEN 'observed' ELSE 'simulated' END
FROM legacy_v1_observations o
LEFT JOIN road_segments rs
       ON rs.origin_location_id = SUBSTRING_INDEX(o.series, '/', 1)
      AND rs.destination_location_id = SUBSTRING(o.series, LOCATE('/', o.series) + 1)
WHERE NOT EXISTS (SELECT 1 FROM traffic_observations n WHERE n.series_key = o.series AND n.sample_number = o.sample);

-- ---------- Assistant ----------
INSERT INTO assistant_proposals (proposal_id, username, action_type, incident_id, payload, created_at, expires_at)
SELECT p.id, p.owner,
       JSON_VALUE(p.payload, '$.Type'),
       JSON_VALUE(p.payload, '$.IncidentId'),
       p.payload,
       fn_legacy_v1_utc(p.created),
       DATE_ADD(fn_legacy_v1_utc(p.created), INTERVAL 15 MINUTE)
FROM legacy_v1_chat_proposals p
WHERE NOT EXISTS (SELECT 1 FROM assistant_proposals n WHERE n.proposal_id = p.id);

INSERT INTO assistant_proposal_decisions (proposal_id, decision, decided_at, decided_by, result_incident_id)
SELECT c.proposal_id, 'Cancelled', fn_legacy_v1_utc(c.cancelled_at), p.owner, NULL
FROM legacy_v1_chat_proposal_cancellations c
JOIN legacy_v1_chat_proposals p ON p.id = c.proposal_id
WHERE NOT EXISTS (SELECT 1 FROM assistant_proposal_decisions d WHERE d.proposal_id = c.proposal_id);

INSERT INTO assistant_proposal_decisions (proposal_id, decision, decided_at, decided_by, result_incident_id)
SELECT p.id, 'Confirmed',
       COALESCE((SELECT fn_legacy_v1_utc(MIN(l.stamp)) FROM legacy_v1_audit_log l
                  WHERE l.topic = 'Assistant confirmation' AND l.ref_id = p.result_id
                    AND l.actor = p.owner AND l.stamp >= p.created),
                fn_legacy_v1_utc(p.created)),
       p.owner, p.result_id
FROM legacy_v1_chat_proposals p
WHERE p.result_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM assistant_proposal_decisions d WHERE d.proposal_id = p.id);

INSERT INTO chat_messages (message_id, username, sender, body, message_kind, detected_intent, proposal_id, created_at)
SELECT l.id, l.owner, l.sender, l.body, l.kind, NULL, l.proposal_id, fn_legacy_v1_utc(l.stamp)
FROM legacy_v1_chat_lines l
WHERE NOT EXISTS (SELECT 1 FROM chat_messages n WHERE n.message_id = l.id);

INSERT INTO chat_contexts (username, draft, updated_at)
SELECT c.owner,
       CASE WHEN JSON_VALID(c.val) AND LEFT(c.val, 1) = '{' THEN c.val ELSE JSON_QUOTE(c.val) END,
       UTC_TIMESTAMP(3)
FROM legacy_v1_chat_context c
WHERE NOT EXISTS (SELECT 1 FROM chat_contexts n WHERE n.username = c.owner);

-- ---------- Audit trail ----------
INSERT INTO audit_logs (occurred_at, actor_username, action, entity_type, entity_id, outcome, detail)
SELECT fn_legacy_v1_utc(l.stamp),
       l.actor,
       l.topic,
       CASE WHEN l.ref_id LIKE 'SR-%' THEN 'incident'
            WHEN l.topic IN ('Telemetry', 'Unit availability') OR l.ref_id LIKE 'AMB-%' THEN 'ambulance'
            WHEN l.topic = 'Capacity updated' OR l.ref_id LIKE 'H-%' THEN 'hospital'
            WHEN l.topic IN ('Road closed', 'Road reopened') THEN 'road_segment'
            WHEN l.topic IN ('Account created', 'Account updated', 'Signed in') THEN 'user'
            WHEN l.topic LIKE 'Assistant%' THEN 'assistant'
            WHEN l.topic = 'Map updated' THEN 'map'
            WHEN l.topic = 'Model changed' THEN 'traffic'
            ELSE 'system' END,
       l.ref_id,
       'Success',
       l.detail
FROM legacy_v1_audit_log l
WHERE NOT EXISTS (SELECT 1 FROM audit_logs)
ORDER BY l.stamp, l.id;

DROP FUNCTION IF EXISTS fn_legacy_v1_utc;

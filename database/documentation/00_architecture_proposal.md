# SafeRoute Database — Audit and Proposed Architecture

Status: **proposal, awaiting approval**. Nothing outside this file has been changed.

This document covers phases 1–4 of the enhancement plan: what the current database does, what is wrong with it, what the new database will look like, how existing data moves into it, and how the backend keeps working. Each proposed feature is marked:

- **Essential** — needed for correctness, integrity or the features you asked for.
- **Recommended** — adds real value for the project and viva; built now.
- **Future** — designed for, but not built in this round.

Decisions you already made are listed in section 1. Points that still need your answer are in section 12.

---

## 1. Decisions already agreed

| # | Decision |
|---|----------|
| 1 | No commits or pushes from me. You will push the database work to a `database` branch yourself. I work in the current working tree only. |
| 2 | Tables and columns are renamed to a clean `snake_case` design. All C# and Python queries are rewritten. **API responses keep exactly the same JSON shape**, so the React frontend does not change. |
| 3 | SQLite and MySQL both get the full set of new tables. |
| 4 | Every proposed table is built. Modules with no screen today (patients, staff, equipment, maintenance, notifications reading) get schema, seed data and documentation, but no new UI or API. |
| 5 | The bed category comes from the incident type (trauma → trauma bed, cardiac → cardiac bed, otherwise general emergency). |
| 6 | C# stays in charge of dispatch transactions and rules. Stored procedures are for reports and Workbench demonstrations. Triggers only write history rows, which the app never writes itself. `trg_prevent_negative_beds` is a safety net on top of CHECK constraints. |
| 7 | *(not answered — I'm using my default)* The existing map, IDs (`AMB-01`, `H-01`, `g05-06`, `SR-0001`) and the generated demo grid in `City.cs` stay, so routing checks and tests keep passing. The realistic Lahore dataset is a separate, optional seed. |
| 9 | Documentation is Markdown in `database/documentation/`, with Mermaid ERDs. |

---

## 2. How the current system uses the database

```mermaid
flowchart LR
    UI[React console] -->|HTTP JSON| API[ASP.NET Core API<br/>Dispatch.cs, Accounts.cs, City.cs,<br/>Traffic.cs, Assistant.cs, Endpoints.cs]
    API -->|JSON lines over stdin/stdout<br/>begin / query / exec / many / commit| W[database/storage.py<br/>one worker process per workspace]
    W --> S[(SQLite<br/>App_Data/saferoute.db)]
    W --> M[(MySQL 8.4<br/>database 'saferoute')]
    API --> R[routing-engine<br/>Dijkstra, A*, MinHeap]
    API -->|HTTP| P[ml/prediction.py<br/>Random Forest speeds]
    W -->|assistant_lookup| I[ml/assistant_intent.py<br/>runs its own SELECTs]
```

Points that shape the new design:

1. **One channel for all SQL.** C# never talks to the database directly. It sends JSON to `storage.py`, which turns `?` into `%s` for MySQL. All C# code reads rows by column name, mostly with `SELECT *`.
2. **Writes are serialized.** `Database.Write` starts a transaction and, on MySQL, locks the single `app_lock` row with `SELECT … FOR UPDATE` (on SQLite it uses `BEGIN IMMEDIATE`). Only one write transaction runs at a time per database. This is what makes concurrent dispatches safe today.
3. **Optimistic concurrency.** Incidents carry `rev`, accounts carry `revision`, and hospitals use the `updated` string as a version token (`input.Updated != hospital.Updated`). The API rejects stale edits with HTTP 409.
4. **Idempotency.** `receipts` stores `(actor, action_key)` so retrying a register or confirm call returns the first result instead of creating a duplicate.
5. **Data is created by C# at startup.** `City.Seed` (demo grid, 4 ambulances, 4 hospitals, settings), `Liberty.Seed` (OpenStreetMap area), `Traffic.Initialize` (loads `ml/traffic.csv` into `observations`), and `AccountStore.Initialize` (first admin).
6. **A second, SQLite-only workspace** (`App_Data/Practice`) exists even on MySQL installs, so SQLite must stay fully working.
7. **The ML model and the intent model are files** (`traffic_model.json`, `assistant_model.json`). The database never stores model versions or metrics today.

---

## 3. Audit of the current 17 tables

### 3.1 Table by table

| Table | Rows come from | Main problems found |
|---|---|---|
| `app_lock` | storage.py | Works. Name doesn't say what it locks. |
| `sites` | City/Liberty seed, map editor | Coordinates as `DOUBLE`; no area/district; `label` mixes area and grid position (`"Gulberg · 3 / 4"`), so area cannot be queried. |
| `roads` | seed, map editor, road closures | Cryptic names `km`, `kph`; `blocked` is an `INTEGER` with no CHECK (could be 7); no road name, category or history of closures; no CHECK that distance and speed are positive; no index on `destination`. |
| `units` | seed, admin | Only `available` true/false — cannot express En Route, At Scene, Maintenance, Offline. No registration number, type, station. `seen` is a string. Nothing in the database stops one ambulance being on two active incidents. |
| `hospitals` | seed, admin, capacity form | `beds` is one number changed by `beds-1` / `beds+1`. Nothing records *which* incident holds a bed, so the number cannot be checked. When a hospital types a new free-bed count while beds are reserved, it is unclear whether the reserved ones are included — the counter can drift. No CHECK, so it can go negative from raw SQL. `er` is an untyped integer. |
| `accounts` | first start, admin | `resource_id` points to **either** `units` or `hospitals` depending on `role` (a polymorphic reference). It has no foreign key, so it can point at nothing. No timestamps, no login history, no failed attempts. |
| `incidents` | dispatch workflow | Dates are `VARCHAR(32)`. `state`, `decision`, `kind`, `severity` have no CHECK or lookup. `route_data` is a JSON blob that is **overwritten** on every route refresh, so route history is lost. No status history, no record of who registered it. |
| `declined` | hospital rejection | No timestamp, no record of who rejected, no link to the dispatch revision. |
| `audit_log` | everywhere | GUID string key, string timestamp, no entity type, no before/after values. The console reads `ORDER BY stamp DESC LIMIT 16` with **no index on `stamp`** (full scan and sort). |
| `receipts` | register / confirm | No timestamp, so old receipts can never be cleaned up. `actor` not linked to accounts. |
| `settings` | seed, admin | Key/value with untyped `val`. Acceptable for configuration, but no description or change time. |
| `observations` | traffic.csv | `series` stores `"origin/destination"` in **one column** (not atomic, breaks 1NF in spirit, cannot join to `roads`). Timestamps carry `+05:00` while everything else uses `Z` (mixed time zones). `source_type` is free text. |
| `chat_proposals` | assistant | `owner` not linked to accounts; status is spread over `result_id` here and a second table. |
| `chat_proposal_cancellations` | assistant | Added later — `copy_to_mysql.py` already needs a special case because older databases don't have it. This is the clearest evidence that the project needs **versioned migrations**. |
| `chat_context` | assistant | Fine as a draft store; no timestamp. |
| `dispatch_records` | confirm | Does not record what the system *recommended*, so an override can only be guessed from a non-empty `reason`. `selection_data` repeats `unit_id`/`hospital_id` inside JSON. Not queryable for ETAs. |
| `chat_lines` | assistant | No index on `(owner, stamp)` although every history call filters and sorts by them. The detected intent is not stored. |

### 3.2 Cross-cutting findings

1. **Dates stored as text (16 columns).** Sorting works only because every writer uses the same format; there is no validation, and date arithmetic (response times, daily reports) is impossible in SQL.
2. **Integrity lives only in C#.** No CHECK constraints anywhere: severity 1–5, non-negative beds, positive distances, valid states and decisions are all enforced only by application code. Any direct SQL (Workbench, a test, a future tool) can break them.
3. **Missing indexes.** MySQL creates indexes for foreign keys automatically; **SQLite does not**, so on the default SQLite database `incidents.unit_id`, `incidents.hospital_id` and `declined.hospital_id` are unindexed. `audit_log.stamp`, `incidents.state` and `chat_lines(owner, stamp)` are used in `WHERE`/`ORDER BY` and have no index on either database.
4. **Inconsistent naming.** `km`, `kph`, `er`, `rev` vs `revision`, `val`, `node`, `label`, `stamp` / `created` / `updated` / `seen` for timestamps; singular and plural table names mixed.
5. **Schema loading is fragile.** `storage.py` splits `001_schema.sql` on `;`. This breaks on stored procedures, triggers, and any `;` in a string or comment, and there is no record of which schema version a database has.
6. **Character set depends on the server.** Tables declare no engine or charset; only the connection sets `utf8mb4`.
7. **Incident numbering uses `COUNT(*) + 1`.** Safe today only because of the global write lock and because incidents are never deleted. Kept as is, but documented.
8. **Privacy decision in the code.** `Dispatch.Position` deliberately keeps only the latest ambulance position (*"Keep only the latest position … without retaining coordinates"*). An ambulance location-history table changes that decision — see question Q3 in section 12.

### 3.3 Normalization check

- **1NF:** mostly met. Exceptions: `observations.series` (two values in one column) and the JSON blobs (`route_data`, `selection_data`, `payload`).
- **2NF:** met. The composite-key tables (`roads`, `declined`, `receipts`, `observations`, `dispatch_records`) have no columns that depend on only part of the key.
- **3NF:** mostly met. `dispatch_records.selection_data` repeats `unit_id`/`hospital_id`; `hospitals.beds` is a stored total with nothing to derive it from. The bigger problem is **missing entities** (statuses, types, categories, history), not transitive dependencies.

### 3.4 What already works well (and is kept)

- The global write lock — simple and correct; kept as the main concurrency guard.
- Optimistic revision numbers on incidents and accounts.
- Idempotency receipts.
- Password hashing with ASP.NET Core `PasswordHasher` (PBKDF2). No plaintext passwords anywhere.
- Stable business IDs (`AMB-01`, `H-01`, `SR-0001`) that the routing graph, API, assistant and tests all depend on.

---

## 4. Design principles for the new database

1. **Keep the business IDs as primary keys** for the core entities that already have them (locations, ambulances, hospitals, incidents, users). They are stable, already exposed in the API and the routing graph, and changing them would break every route and test. **New tables use `INT`/`BIGINT AUTO_INCREMENT` surrogate keys.** Both choices are explained in the documentation (natural vs surrogate keys is a common viva question).
2. **Lookup tables where a value has its own attributes** (incident statuses with "is terminal", severity levels with a target response time, bed categories, ambulance statuses with "can be dispatched"). **CHECK constraints for tiny fixed sets** the code hard-codes (hospital decision, journey leg type, reservation status). The status values stay identical to today's strings (`Registered`, `EnRoute`, …), so the C# state machine does not change.
3. **Time in UTC.** MySQL: `DATETIME(3)` in UTC. SQLite: ISO-8601 text `YYYY-MM-DDTHH:MM:SS.fffZ` with a CHECK on the format. `storage.py` converts both ways so C# keeps receiving the exact same strings (this matters because hospitals use the timestamp as a version token). Lahore local time (fixed UTC+5, no daylight saving) is derived where ML needs it.
4. **One authoritative source for bed availability** (section 5.4).
5. **Integrity in three layers:** C# rules → database constraints (FK, CHECK, UNIQUE) → triggers as a last safety net. The database rejects bad data even when the C# check is bypassed.
6. **History is append-only.** Current state lives on the main row; every change is copied into a history table by a trigger. The app never writes those history rows, so nothing is recorded twice.
7. **Actor columns in history and audit tables are plain usernames, not foreign keys**, because the actor may be `system` and history must survive if an account is later changed. This is an intentional, documented choice.
8. **Intentional denormalization only where it pays off**, each one documented:
   - `incidents.route_snapshot` (JSON): the exact plan the dispatcher saw, returned by the API unchanged. Structured route rows sit beside it for querying.
   - `incidents.assigned_at`, `at_scene_at`, `completed_at`: milestone times that could be derived from status history, kept for fast response-time reports.
   - `incidents.assigned_ambulance_id` / `destination_hospital_id`: the *current* assignment, while `dispatch_assignments` keeps the full history.

---

## 5. Proposed modules and tables

**65 tables** in total (17 today). "App writes" means the backend inserts or updates the table during normal use. "Trigger" means only database triggers write it. "Seed / manual" means it is filled by seed scripts or Workbench only in this round.

### 5.1 System core — `02_system_core.sql`

| Table | Replaces | Purpose | Writes | Class |
|---|---|---|---|---|
| `schema_migrations` | — | Which schema file or migration was applied, when, with which checksum and result. | setup.py | Essential |
| `write_lock` | `app_lock` | The single row every write transaction locks first. | storage.py | Essential |
| `system_settings` | `settings` | Configuration (`model`, `graph_revision`, `area`) plus value type, description, last change time and user. | App | Essential |

### 5.2 Locations and road network — `03_locations.sql`, `04_road_network.sql`

| Table | Replaces | Purpose | Writes | Class |
|---|---|---|---|---|
| `cities` | — | Lahore (and room for others). | Reference data | Recommended |
| `areas` | — | Gulberg, Model Town, DHA, Johar Town … with their city. | Seed, City.cs | Recommended |
| `locations` | `sites` | Graph nodes: `location_id` (same IDs), `location_name`, `area_id`, `latitude`/`longitude` `DECIMAL(9,6)`, `location_type`. | App | Essential |
| `road_categories` | — | Expressway, arterial, collector, local, with default speed limit. | Reference data | Recommended |
| `roads` | — | Named roads (Canal Road, Jail Road, Mall Road) grouping many segments. | Seed | Recommended |
| `road_segments` | `roads` | Directed graph edges: `PK (origin_location_id, destination_location_id)`, `road_id`, `distance_km`, `speed_limit_kph`, `segment_status` (`Open` / `Blocked` / `Maintenance`, CHECK), `updated_at`, `updated_by`. | App | Essential |
| `road_status_history` | — | Every status or speed-limit change of a segment. | Trigger | Essential |

Kept compatible with the routing engine: the C# graph still gets `(from, to, km, kph, blocked)`, where `blocked` = status is not `Open`. **One-way vs two-way** is not stored as a flag, because it can be derived (a segment is two-way when its reverse exists); a view shows it, which avoids a column that could contradict the data. **Current average speed, congestion level and estimated travel time** are derived from traffic data in `vw_traffic_summary`, not stored on the segment.

### 5.3 Ambulances, stations and staff — `05`, `06`, `11`

| Table | Replaces | Purpose | Writes | Class |
|---|---|---|---|---|
| `ambulance_stations` | — | Stations with a location, phone and bay capacity. | Seed, City.cs | Essential |
| `ambulance_types` | — | BLS, ALS, patient transport (ambulance category). | Reference data | Essential |
| `ambulance_statuses` | — | Available, Assigned, EnRoute, AtScene, Transporting, AtHospital, Maintenance, Offline, plus `is_dispatchable`. | Reference data | Essential |
| `ambulances` | `units` | `ambulance_id` (same IDs), `call_sign`, `registration_number` (UNIQUE, nullable for migrated rows), `vehicle_model`, `ambulance_type_code`, `home_station_id`, `status_code`, `current_location_id`, `location_updated_at`, `fuel_level_percent` (CHECK 0–100), `status_updated_by`. | App | Essential |
| `ambulance_status_history` | — | Every status change, with who and when. | Trigger | Essential |
| `ambulance_location_history` | — | Position changes (see Q3 for privacy). | Trigger | Recommended |
| `equipment_types` | — | Defibrillator, ventilator, stretcher … | Reference data | Recommended |
| `ambulance_equipment` | — | **Many-to-many** ambulances ↔ equipment, with quantity and last check date. | Seed | Recommended |
| `ambulance_maintenance` | — | Maintenance jobs: type, start, end, notes, cost. Last maintenance date is derived from here in a view, not stored twice. | Seed | Recommended |
| `staff_members` | — | Crew: name, staff type, phone, station, optional link to a login account (one-to-one). | Seed | Recommended |
| `driver_profiles` | — | **Specialization** of staff: licence number and expiry. | Seed | Recommended |
| `paramedic_profiles` | — | **Specialization** of staff: certification level and expiry. | Seed | Recommended |
| `staff_shifts` | — | Who crews which ambulance from when to when (covers "shifts" and "staff assignments" in one table; CHECK end > start). | Seed | Recommended |

How the app maps statuses: assigning sets `Assigned`, driver transitions set `EnRoute` / `AtScene` / `Transporting` / `AtHospital`, closing or cancelling sets `Available`, and the existing admin availability toggle switches between `Available` and `Offline`. The API's `available: true/false` becomes "status is `Available`", so the frontend sees no change.

**One ambulance, one active incident** is enforced by the database itself:
- MySQL: a generated column on `incidents` that holds the ambulance ID only while the incident is active, with a UNIQUE index on it (MySQL has no partial indexes, so this is the standard workaround).
- SQLite: a partial unique index `… WHERE status_code NOT IN ('Registered','Closed','Cancelled')`.

### 5.4 Hospitals and beds — `07_hospitals.sql`, `08_hospital_capacity.sql`, `15_hospital_reservations.sql`

| Table | Replaces | Purpose | Writes | Class |
|---|---|---|---|---|
| `hospitals` | `hospitals` | `hospital_id` (same IDs), name, location, hospital type, phone, emergency phone, address, `is_er_open`, `capacity_updated_at` (the API's version token), `capacity_updated_by`. | App | Essential |
| `medical_specialties` | — | Cardiology, trauma surgery, paediatrics … | Reference data | Recommended |
| `hospital_departments` | — | **Many-to-many** hospitals ↔ specialties with attributes (is emergency department, phone, open). Emergency departments are rows with `is_emergency = 1`. | Seed | Recommended |
| `bed_categories` | — | `GENERAL_ER`, `ICU`, `CARDIAC`, `TRAUMA`, `PAEDIATRIC`. | Reference data | Essential |
| `hospital_bed_capacity` | `hospitals.beds` | **Composite key `(hospital_id, bed_category_code)`**: `total_beds`, `occupied_beds` (patients not brought by SafeRoute), `out_of_service_beds`, `updated_at`, `updated_by`. CHECK: all ≥ 0 and `occupied + out_of_service ≤ total`. | App | Essential |
| `hospital_capacity_history` | — | Every capacity change. | Trigger | Essential |
| `bed_reservations` | (the `beds-1`) | One row per bed SafeRoute holds: incident, assignment, hospital, category, patient, status `Reserved` → `Admitted`, or `Released` / `Rejected`, with times and reason. At most one active reservation per incident. | App | Essential |
| `hospital_responses` | `declined` | Accept/reject history per incident, hospital and dispatch revision, with who and when. | App | Essential |

**The single authoritative source for bed availability:**

```
available beds = total_beds − occupied_beds − out_of_service_beds
                 − (active SafeRoute reservations: status Reserved or Admitted)
```

It is computed in **`vw_hospital_bed_availability`**, and the API reads its bed counts from this view. The counter that `beds-1` used to change no longer exists, so it cannot drift. The existing capacity form still means "free beds now" for the general emergency category; the backend turns that number into the category's declared numbers.

**The last bed cannot be reserved twice:**
1. The global write lock serializes all write transactions (unchanged).
2. `trg_prevent_negative_beds` (BEFORE INSERT on `bed_reservations`) locks that hospital's capacity row with `SELECT … FOR UPDATE`, recomputes availability and rejects the insert with `SIGNAL SQLSTATE '45000'` when nothing is free. SQLite uses `RAISE(ABORT)`.
3. CHECK constraints keep every declared number non-negative.

**Incident type → bed category** with today's five incident types:

| Incident type (unchanged values) | Bed category |
|---|---|
| Road collision | TRAUMA |
| Fire response | TRAUMA |
| Medical emergency | GENERAL_ER |
| Interfacility transfer | GENERAL_ER |
| Other emergency | GENERAL_ER |

There is no cardiac or paediatric incident type today — see Q1 in section 12.

### 5.5 Users, roles and access — `09_roles_permissions.sql`, `10_users.sql`

| Table | Replaces | Purpose | Writes | Class |
|---|---|---|---|---|
| `roles` | `accounts.role` text | Admin, Dispatcher, Driver, Hospital, Viewer. | Reference data | Essential |
| `permissions` | — | Named permissions (`incident.register`, `dispatch.confirm`, `capacity.update` …). | Reference data | Recommended |
| `role_permissions` | — | **Many-to-many junction** roles ↔ permissions: the documented RBAC matrix. | Reference data | Recommended |
| `users` | `accounts` | `username` (PK, unchanged), `role_code`, `password_hash`, `is_active`, **`linked_ambulance_id` and `linked_hospital_id` as two real foreign keys** (replacing the polymorphic `resource_id`), with a CHECK that only Driver links an ambulance and only Hospital links a hospital. Also `revision`, `created_at`, `updated_at`, `deactivated_at`, `password_changed_at`. | App | Essential |
| `user_profiles` | — | **One-to-one** optional details: full name, phone, email. | Seed | Recommended |
| `login_attempts` | — | Every sign-in attempt, password or QR: username entered, matched account, success, failure reason, time. Covers both login history and failed attempts in one table. | App | Essential |
| `password_changes` | — | Who changed a password and when. **Metadata only — never a hash.** | App | Essential |

Role evaluation:
- **Keep the five login roles.** All authorization stays in C#; the permission tables document the same matrix so it can be explained and queried, and a test checks the two agree.
- **Paramedic** is modelled as a *staff type* (`paramedic_profiles`), not a login role, because no screen needs a paramedic login yet.
- **Hospital Manager and Fleet Manager** → **Future**. They need their own screens and endpoints before a role means anything.
- **Server-side user sessions** → **Future**. The app uses signed cookies, and the account `revision` claim already invalidates old cookies when an account changes, so a session table would add nothing today.

### 5.6 Patients — `13_patients.sql`

| Table | Purpose | Writes | Class |
|---|---|---|---|
| `patients` | `patient_id`, `incident_id` (one incident can have several patients), `is_identified`, `full_name` (nullable), `age_years` + `age_is_estimate`, `gender` (CHECK, nullable), emergency contact name and phone, `pickup_location_id`, `hospital_admission_ref`, short `triage_notes`. | Seed | Recommended |

Unidentified patients are normal rows with `is_identified = 0` and every personal column NULL. All sample patients are synthetic. Data minimization: `vw_patient_summary` exposes only non-identifying columns for reports. An optional script creates MySQL database roles (`saferoute_app`, `saferoute_reporting`) so a reporting login can read views but not patient names.

### 5.7 Emergency incidents — `12_emergency_incidents.sql`

| Table | Replaces | Purpose | Writes | Class |
|---|---|---|---|---|
| `incident_categories` | — | Trauma, medical, fire, transfer, other. | Reference data | Recommended |
| `emergency_types` | `incidents.kind` text | Today's five types (same strings), their category and required bed category. | Reference data | Essential |
| `severity_levels` | — | 1–5 with name and target response minutes (priority management). | Reference data | Essential |
| `incident_statuses` | `incidents.state` text | The lifecycle states with sort order and `is_terminal`. | Reference data | Essential |
| `incidents` | `incidents` | `incident_id` (same IDs), `location_id`, `emergency_type_code`, `severity_level`, `status_code`, `hospital_decision` (CHECK: None / Awaiting / Accepted / Reselect), optional caller name, caller phone and description, `registered_by`, `registered_at`, `assigned_at`, `at_scene_at`, `completed_at`, `cancellation_reason`, `assigned_ambulance_id`, `destination_hospital_id`, `revision`, `route_snapshot` (JSON), `updated_at`, `updated_by`. | App | Essential |
| `incident_status_history` | — | Full timeline: from status, to status, who, when. | Trigger | Essential |

The lifecycle (Registered → Assigned → EnRoute → AtScene → Transporting → HospitalArrived → Closed, plus Cancelled), hospital rejection, hospital reselection and ambulance reassignment all keep their current C# rules unchanged. Each `UPDATE` now also sets `updated_by`, which is how the trigger knows *who* made the change.

### 5.8 Dispatch, journeys and routes — `14`, `16`, `17`

| Table | Replaces | Purpose | Writes | Class |
|---|---|---|---|---|
| `dispatch_assignments` | `dispatch_records` | One row per confirmed assignment, never updated (append-only): `(incident_id, revision)` UNIQUE, ambulance, hospital, dispatcher, **recommended ambulance and hospital**, `assignment_type` (Initial / Reassignment / HospitalReselection), `is_override`, `override_reason`, `confirmed_at`, estimated pickup and hospital minutes, `selection_snapshot` JSON. | App | Essential |
| `request_receipts` | `receipts` | Idempotency keys for register/confirm, now with `created_at`. | App | Essential |
| `journey_legs` | — | The two segments of each journey (`ToPatient`, `ToHospital`) for each assignment: origin, destination, started, completed. Actual travel minutes are derived from these times. | App | Essential |
| `route_plans` | `route_data` history | One row per calculated leg and algorithm: leg, `dijkstra` / `astar`, distance, estimated minutes, nodes expanded, reachable, weight source and time, `calculated_at`, `route_revision`, `reason` (Dispatch / Refresh / RoadClosure / PositionUpdate). A new revision is stored **only when the path or ETA actually changes**, so position updates don't flood the table. | App | Essential |
| `route_plan_steps` | — | The ordered road sequence of each plan (`route_plan_id`, `step_number`, segment). Kept even if the road network changes later (historical snapshot). | App | Essential |

Recommending the ambulance and hospital stays in C# and the dispatcher keeps final authority. To record what was *recommended*, the confirm step computes the unconstrained recommendation alongside the dispatcher's choice; this is one extra route calculation per confirm. Routing algorithms stay entirely in `routing-engine/`; the database only stores their results.

### 5.9 Traffic and machine learning — `18_traffic_management.sql`, `19_ml_predictions.sql`

| Table | Replaces | Purpose | Writes | Class |
|---|---|---|---|---|
| `congestion_levels` | — | Free / Moderate / Heavy / Severe, defined by speed ÷ speed limit. | Reference data | Recommended |
| `traffic_observations` | `observations` | `observation_id`, `origin_location_id` + `destination_location_id` (the split `series`; foreign key when the segment exists), `series_key` (original text, kept for the Liberty area), `sample_number`, `observed_at` (UTC), `vehicle_count`, `average_speed_kph`, `data_source` (CHECK: observed / simulated), generated `local_day_of_week` and `local_hour` for ML. | App (startup load) | Essential |
| `ml_models` | — | `static`, `historical`, `forest`. | Reference data | Essential |
| `ml_model_versions` | — | Trained versions (`lahore-sim-v1`), training window, train/test sizes, artifact file. Registered from `traffic_model.json` at startup. | App | Essential |
| `ml_model_evaluations` | — | MAE, RMSE, R² per version and model (e.g. forest MAE 1.502, R² 0.954). | App | Essential |
| `traffic_predictions` | — | Predicted speed for a segment and time slot, with model version, `data_source = 'predicted'`, optional actual speed and the error (generated column). Written for the segments of each confirmed route, not for the whole map every 5 minutes. | App | Recommended |

Observed, simulated and predicted data are told apart by the `data_source` column. An export script writes the observations back out in the `traffic.csv` format for retraining. Changing `ml/train.py` so it writes holdout predictions straight to the database is **Future**.

### 5.10 AI assistant — `21_ai_assistant.sql`

| Table | Replaces | Purpose | Writes | Class |
|---|---|---|---|---|
| `chat_messages` | `chat_lines` | Messages with `username`, sender, body, kind, `detected_intent`, proposal link. | App | Essential |
| `chat_contexts` | `chat_context` | The current incident draft per user, with `updated_at`. | App | Essential |
| `assistant_proposals` | `chat_proposals` | Proposed action: `action_type` (register / assign), optional incident, payload JSON, `created_at`, `expires_at`. | App | Essential |
| `assistant_proposal_decisions` | `chat_proposal_cancellations` + `result_id` | One row per decided proposal: Confirmed or Cancelled, who, when, resulting incident. A proposal with no row is pending, or expired once past `expires_at`. | App | Essential |
| `assistant_feedback` | — | Thumbs up/down and comment on an assistant message. | Seed | Future UI |

Chat sessions as a separate table → **Future**: today's history is one continuous thread per user, so a session table would have nothing to group. The assistant keeps reading live data through the same views and tables as the rest of the app, inside the caller's transaction, so its answers stay current and respect the caller's role. Confirmation before any action is unchanged.

### 5.11 Notifications and audit — `20_notifications.sql`, `22_audit_logs.sql`

| Table | Replaces | Purpose | Writes | Class |
|---|---|---|---|---|
| `notification_types` | — | The 11 events you listed (incident registered, ambulance assigned, hospital accepted/rejected, road blocked, route recalculated …). | Reference data | Recommended |
| `notifications` | — | One row per event, with related incident, ambulance or hospital and a message. | App | Recommended |
| `notification_recipients` | — | Who should see it (dispatchers and admins, the linked driver, the linked hospital), with `read_at`. | App | Recommended |
| `audit_logs` | `audit_log` | `audit_id` BIGINT, `occurred_at`, `actor_username`, `action`, `entity_type`, `entity_id`, `old_value` / `new_value` JSON (capacity, account role/status, road status, settings), `outcome`, `detail`. **Never** a password, hash or token. | App | Essential |

A notifications screen is **Future**; the API keeps returning the same `events` list it does today.

### 5.12 Legacy → new mapping (all 17 tables)

| Legacy table | New table(s) |
|---|---|
| `app_lock` | `write_lock` |
| `sites` | `locations` (+ `areas`, `cities`) |
| `roads` | `road_segments` (+ `roads`, `road_categories`, `road_status_history`) |
| `units` | `ambulances` (+ types, statuses, stations, history) |
| `hospitals` | `hospitals` + `hospital_bed_capacity` (+ `bed_reservations` for the beds active incidents hold) |
| `accounts` | `users` (+ `roles`, `login_attempts`, `password_changes`) |
| `incidents` | `incidents` (+ `incident_status_history`, `route_plans`, `journey_legs`) |
| `declined` | `hospital_responses` |
| `audit_log` | `audit_logs` |
| `receipts` | `request_receipts` |
| `settings` | `system_settings` |
| `observations` | `traffic_observations` |
| `chat_proposals` | `assistant_proposals` |
| `chat_proposal_cancellations` | `assistant_proposal_decisions` |
| `chat_context` | `chat_contexts` |
| `dispatch_records` | `dispatch_assignments` |
| `chat_lines` | `chat_messages` |

---

## 6. Relationship map

### 6.1 Core ERD (operational heart; the full ERD comes in the documentation phase)

```mermaid
erDiagram
    cities ||--o{ areas : contains
    areas ||--o{ locations : groups
    locations ||--o{ road_segments : "origin of"
    locations ||--o{ road_segments : "destination of"
    roads ||--o{ road_segments : "made of"
    road_categories ||--o{ roads : classifies
    locations ||--o{ ambulance_stations : hosts
    ambulance_stations ||--o{ ambulances : "home of"
    ambulance_types ||--o{ ambulances : types
    ambulance_statuses ||--o{ ambulances : "current status"
    locations ||--o{ ambulances : "current position"
    locations ||--o{ hospitals : "located at"
    hospitals ||--o{ hospital_bed_capacity : declares
    bed_categories ||--o{ hospital_bed_capacity : "per category"
    roles ||--o{ users : assigned
    users ||--o| user_profiles : "has"
    ambulances ||--o{ users : "linked driver accounts"
    hospitals ||--o{ users : "linked hospital accounts"
    locations ||--o{ incidents : "occurs at"
    emergency_types ||--o{ incidents : classifies
    severity_levels ||--o{ incidents : prioritises
    incident_statuses ||--o{ incidents : "current status"
    users ||--o{ incidents : registers
    ambulances |o--o{ incidents : "assigned to"
    hospitals |o--o{ incidents : "destination of"
    incidents ||--o{ incident_status_history : records
    incidents ||--o{ patients : involves
    incidents ||--o{ dispatch_assignments : "revisions"
    dispatch_assignments ||--o{ hospital_responses : "answered by"
    dispatch_assignments ||--o{ bed_reservations : reserves
    hospital_bed_capacity ||--o{ bed_reservations : "drawn from"
    dispatch_assignments ||--o{ journey_legs : "two legs"
    dispatch_assignments ||--o{ route_plans : "planned by"
    route_plans ||--o{ route_plan_steps : "ordered steps"
```

### 6.2 Cardinalities worth explaining in the viva

| Relationship | Type | Implemented by |
|---|---|---|
| user ↔ user profile | one-to-one | `user_profiles.username` is both PK and FK |
| staff member → driver / paramedic profile | specialization (EERD, disjoint) | subtype tables share the parent's PK |
| hospital → bed capacity rows | one-to-many | FK + composite PK `(hospital_id, bed_category_code)` |
| hospitals ↔ specialties | many-to-many | junction `hospital_departments` |
| ambulances ↔ equipment types | many-to-many | junction `ambulance_equipment` |
| roles ↔ permissions | many-to-many | junction `role_permissions` |
| locations ↔ locations | many-to-many, self-referencing | `road_segments` (two FKs to `locations`) — also the SELF JOIN example |
| incident → active ambulance | at most one active incident per ambulance | generated column + UNIQUE (MySQL) / partial unique index (SQLite) |
| incident → active bed reservation | at most one active reservation | same technique |

---

## 7. Folder structure and execution order

```
database/
├── README.md                     how to install, upgrade, back up, test
├── setup.py                      ordered runner (create DB, schema, migrations, seed, verify)
├── storage.py                    the existing worker, now calling setup.py at startup
├── first_start.py                checks for the first admin (also understands a missing database)
├── requirements-mysql.txt
├── schema/
│   ├── mysql/                    primary target, runnable file by file in Workbench
│   │   ├── 01_database.sql             CREATE DATABASE IF NOT EXISTS SafeRouteDB …
│   │   ├── 02_system_core.sql          schema_migrations, write_lock, system_settings
│   │   ├── 03_locations.sql
│   │   ├── 04_road_network.sql
│   │   ├── 05_ambulance_stations.sql
│   │   ├── 06_ambulances.sql
│   │   ├── 07_hospitals.sql
│   │   ├── 08_hospital_capacity.sql
│   │   ├── 09_roles_permissions.sql
│   │   ├── 10_users.sql
│   │   ├── 11_ambulance_staff.sql
│   │   ├── 12_emergency_incidents.sql
│   │   ├── 13_patients.sql
│   │   ├── 14_dispatch_assignments.sql
│   │   ├── 15_hospital_reservations.sql
│   │   ├── 16_journey_tracking.sql
│   │   ├── 17_route_history.sql
│   │   ├── 18_traffic_management.sql
│   │   ├── 19_ml_predictions.sql
│   │   ├── 20_notifications.sql
│   │   ├── 21_ai_assistant.sql
│   │   ├── 22_audit_logs.sql
│   │   ├── 23_indexes.sql
│   │   ├── 24_functions.sql
│   │   ├── 25_views.sql
│   │   ├── 26_stored_procedures.sql
│   │   └── 27_triggers.sql
│   └── sqlite/                   same numbers and table names in SQLite syntax;
│                                 no 01 (a file is the database), 24 (functions) or 26 (procedures)
├── migrations/
│   ├── mysql/01_upgrade_from_legacy_v1.sql
│   └── sqlite/01_upgrade_from_legacy_v1.sql
├── seed/                         OPTIONAL Lahore sample data, portable SQL, safe to re-run
│   ├── 01_areas_locations.sql
│   ├── 02_road_network.sql
│   ├── 03_stations_fleet_staff.sql
│   ├── 04_hospitals_capacity.sql
│   ├── 05_patients_incidents_dispatches.sql
│   └── 06_traffic_ml_history.sql
├── optional/
│   └── 01_database_roles.sql     MySQL roles for app vs reporting (needs admin rights)
├── queries/                      educational SQL, never run by the app (section 10)
├── tests/                        database test suite (section 9)
├── backups/                      README only; backup files are git-ignored
└── documentation/                this proposal + ERD, dictionary, guides, viva Q&A
```

Changes from your starting structure, and why:
- **Two dialect folders.** SQLite and MySQL syntax differ (AUTO_INCREMENT vs AUTOINCREMENT, ENGINE, DATETIME, trigger and generated-column syntax). Two plain folders are easier to read and defend than a script that rewrites SQL on the fly.
- **System settings moved from 23 to 02.** They have no dependencies and the app needs them first.
- **Users moved after ambulances and hospitals** (10 instead of 03), because `users` now has real foreign keys to both.
- **Functions (24) come before views (25)**, because views call functions.
- **Reference data lives in the schema files.** Statuses, roles, bed categories and emergency types are inserted where their table is created (`INSERT IGNORE`), because the app cannot run without them. `seed/` holds only optional sample data.
- **Indexes for keys stay with their tables.** PK, UNIQUE and FK constraints are declared in the table files; `23_indexes.sql` adds only the secondary indexes chosen for specific queries.

**Database name.** `01_database.sql` creates `SafeRouteDB` with `utf8mb4` / `utf8mb4_unicode_ci` and changes nothing if it already exists; every later MySQL file starts with `USE SafeRouteDB;`. For Workbench you run them in order exactly as written. `setup.py` reads `SAFEROUTE_MYSQL_DATABASE` (default `SafeRouteDB`) and runs against that name instead, so an existing `saferoute` database and isolated test databases both work.

**How `setup.py` works:**
1. Connects to the server without choosing a database and runs `01_database.sql`, so the database exists before the app connects to it.
2. Reads every file with a proper statement splitter that understands comments, quoted strings and Workbench's `DELIMITER $$` blocks. This replaces the `split(";")` that breaks on procedures and triggers.
3. Records each file in `schema_migrations` with a SHA-256 checksum. Files already applied are skipped. If an applied file has been edited, setup stops with a clear message: changes must go into a new migration instead of editing history.
4. Every statement is safe to repeat (`IF NOT EXISTS`, `INSERT IGNORE`, `CREATE OR REPLACE VIEW`, `CREATE … IF NOT EXISTS` for functions, procedures and triggers in MySQL 8.4). Running setup twice changes nothing.
5. Commands: `python database/setup.py install | upgrade | seed | verify | status`.

---

## 8. Migration strategy (fresh installs and existing databases)

**Fresh install:** `setup.py` (or the app at first start) runs `schema/<dialect>/` in order. `City.cs`, `Liberty.cs`, `Traffic.cs` and `AccountStore` seed exactly as today, adapted to the new tables. They seed only when the tables are empty, so the optional Lahore seed and the automatic demo seed never both run on the same database.

**Upgrade from the current 17-table schema.** The database is detected as legacy when it has `app_lock` and no `schema_migrations`.

| Step | What happens | Why it is safe |
|---|---|---|
| 1. Check | Count rows in all 17 tables, run a foreign-key integrity check, write a JSON report to `backups/`. | Read-only. |
| 2. Back up | SQLite: an online copy of the `.db` file using SQLite's backup API, next to the database. MySQL: `mysqldump` if it is installed; otherwise setup stops and asks you to export from Workbench first (`--backup-done` flag). | Nothing changes until a backup exists. |
| 3. Archive | `RENAME TABLE` the 17 tables to `legacy_v1_*`. | Renaming only changes names. Nothing is deleted, and it can be undone. |
| 4. Create | Run the new schema files. | `IF NOT EXISTS`, so it can repeat. |
| 5. Copy | `INSERT … SELECT` from `legacy_v1_*` into the new tables in **one transaction**: convert text dates to UTC dates, split `series`, turn each hospital's `beds` into a `GENERAL_ER` capacity row, create `bed_reservations` for beds held by active incidents, turn `declined` into rejected `hospital_responses`, turn `dispatch_records` into `dispatch_assignments`, and build the current route plans from `route_data`. | All-or-nothing. Every insert has a `NOT EXISTS` guard, so a rerun never duplicates rows. |
| 6. Verify | Row counts per mapping, foreign-key check, and business checks: every hospital's available beds equal its old `beds`, every ambulance's availability matches, every active incident is still active. Report saved to `backups/`. | Migration is marked complete only if every check passes. |
| 7. Record | Row in `schema_migrations` with status `completed`. | |

- **No `DROP DATABASE`, `DROP TABLE` or `TRUNCATE`** anywhere in the migration. The `legacy_v1_*` tables stay until you decide to remove them yourself.
- **Recovery after a crash.**
  - SQLite: the whole migration, including table creation, runs in a single transaction (SQLite DDL is transactional), so it either fully happens or not at all.
  - MySQL: DDL commits automatically, so a crash can leave the new tables created but empty. The copy is one transaction, so data is never half-copied. Running `setup.py upgrade` again resumes from the first unfinished step.
  - Full rollback: rename `legacy_v1_*` back, or restore the backup. Both procedures are written down in `database/README.md`.
- **Automatic vs manual.**
  - SQLite (the default launcher): the app upgrades automatically at startup after making its backup, so `Start-SafeRoute.ps1` keeps working with no extra step.
  - MySQL: the app **refuses to start on a legacy schema** and tells you to run `python database/setup.py upgrade`. A server database is never changed without you asking.
- **`tools/copy_to_mysql.py`** becomes "copy a SQLite workspace into MySQL". If the SQLite file is still legacy, it upgrades a *temporary copy* first (never the original), then copies table by table in dependency order and checks row counts.

---

## 9. Backend integration plan

| File | Change |
|---|---|
| `database/storage.py` | Calls `setup.py` before serving: creates the MySQL database if missing, applies pending schema, upgrades legacy SQLite. Converts MySQL `datetime`, `Decimal` and JSON values into the exact strings and numbers C# expects, and converts ISO-`Z` arguments into UTC datetimes. Locks `write_lock` instead of `app_lock`. |
| `database/first_start.py` | Reads `users` (or legacy `accounts`); treats a missing MySQL database as "new". |
| `backend/SafeRoute.Api.csproj` | Copies `database/schema/**`, `migrations/**`, `seed/**` and `setup.py` into `services/database/` on build and publish. |
| `backend/Database.cs` | Small: same protocol. `Now()` keeps its format. |
| `backend/City.cs`, `Liberty.cs`, `MapEdits.cs` | New table and column names; seeding fills areas, a default station, ambulance types and statuses, bed capacity rows. Same IDs and the same generated grid. |
| `backend/Dispatch.cs`, `DispatchModels.cs` | New names. Bed reserve and release become `bed_reservations` rows. Ambulance status changes follow the incident lifecycle. Writes `dispatch_assignments` (with the recommendation), `hospital_responses`, `journey_legs`, `route_plans`, notifications and richer audit rows. Sets `updated_by` so triggers know the actor. All business rules unchanged. |
| `backend/Accounts.cs`, `QuickLogin.cs`, `Program.cs` | `users` table; the polymorphic `resource_id` becomes the two linked IDs, and `AccountView.ResourceId` returns whichever is set (API unchanged). Login attempts and password-change metadata recorded; authentication becomes a write transaction for that reason. |
| `backend/Traffic.cs` | Loads `traffic.csv` into `traffic_observations`, registers the model version and metrics from `traffic_model.json`, reads `system_settings`. |
| `backend/Assistant.cs`, `ml/assistant_intent.py` | New chat and proposal tables; stores the detected intent; the intent model's SELECTs use the new names. |
| `backend/Endpoints.cs` | Dispatch history reads `dispatch_assignments`; resource creation fills the new columns. |
| `tools/copy_to_mysql.py`, `Start-SafeRoute.ps1`, `compose.yaml` | New table list; the launcher passes the database name through; compose defaults `MYSQL_DATABASE` to `SafeRouteDB`. |
| `tests/workflow.py`, `tests/assistant_lookup.py` | Their direct SQL uses the new names. Nothing else in the tests changes, because the API does not change. |
| `docs/openapi.yaml` | No change expected (same API). |

---

## 10. Views, functions, procedures and triggers

**Views (`25_views.sql`).** Every view below is built in MySQL; the SQLite versions use SQLite date functions and are created wherever the SQL allows.

| View | Purpose / where it's used |
|---|---|
| `vw_hospital_bed_availability` | **The authoritative bed numbers per hospital and category.** Read by the API and the assistant. |
| `vw_available_hospitals` | Hospitals with the ER open and at least one free bed, per category. Dispatch reporting and the assistant. |
| `vw_available_ambulances` | Ambulances whose status can be dispatched, with location and station. |
| `vw_ambulance_status` | Fleet board: status, position, last seen, current incident, last maintenance. |
| `vw_active_incidents` / `vw_completed_incidents` | Open cases with ambulance, hospital and ETA; closed and cancelled cases with response and journey times. |
| `vw_active_dispatches` / `vw_dispatch_history` | The current assignment per active incident; every assignment revision with overrides and the hospital's response. |
| `vw_incident_timeline` | Status changes, assignments, hospital responses and reservations merged with `UNION ALL` and sorted by time. |
| `vw_daily_incident_summary` | Per day: count by severity and type, cancelled, closed. |
| `vw_average_response_time` | Average registration→assignment and registration→scene minutes by severity, against the target. |
| `vw_ambulance_performance` / `vw_hospital_performance` | Jobs, average response, acceptance vs rejection rate. |
| `vw_traffic_summary` | Average speed and congestion per segment by hour, with one-way/two-way and estimated travel time. |
| `vw_ml_prediction_accuracy` | MAE/RMSE per model version from predictions that have actual speeds, next to the training metrics. |
| `vw_dashboard_statistics` | One-row summary for a dashboard: active incidents, free ambulances, free beds, today's average response. |
| `vw_patient_summary` | Patient data without names or contacts, for reports. |

**Functions (`24_functions.sql`, MySQL only).**

| Function | Built? | Reason |
|---|---|---|
| `fn_calculate_response_time(registered, arrived)` | Yes | Used by several views; one definition of "response time". |
| `fn_calculate_travel_time(distance_km, speed_kph)` | Yes | Estimated minutes for traffic views and Workbench demos. |
| `fn_get_available_beds(hospital, category)` | Yes | Used by the bed trigger and the demo procedures. |
| `fn_congestion_level(speed, limit)` | Yes | Maps a speed ratio onto `congestion_levels`. |
| `fn_get_ambulance_status` | **No** | A plain one-column lookup; a function adds nothing over a join. |
| `fn_calculate_prediction_error` | **No** | A generated column on `traffic_predictions` does this more simply. |

**Stored procedures (`26_stored_procedures.sql`, MySQL only).**

| Procedure | Built? | Reason |
|---|---|---|
| `sp_get_dispatch_history(incident_id)` | Yes | Report. |
| `sp_generate_daily_report(date)` | Yes | Report; returns several result sets. |
| `sp_get_incident_timeline(incident_id)` | Yes | Report. |
| `sp_reserve_hospital_bed` / `sp_release_hospital_bed` | Yes, **demonstration only** | Show `START TRANSACTION`, `SELECT … FOR UPDATE`, `SAVEPOINT`, `SIGNAL` and `ROLLBACK` in Workbench, and are used by the concurrency tests. Clearly marked: the app does the same work in C#. |
| `sp_register_incident`, `sp_assign_ambulance`, `sp_update_incident_status`, `sp_reassign_ambulance`, `sp_cancel_incident`, `sp_complete_incident` | **No** | They would copy the C# state machine, authorization and routing, and the two copies would drift apart (your decision 6). The documentation explains this choice and shows the equivalent SQL as a transaction in `queries/`. |

**Triggers (`27_triggers.sql`; SQLite versions in `sqlite/27_triggers.sql`).**

| Trigger | Fires on | Writes |
|---|---|---|
| `trg_incident_status_history` (insert + update) | `incidents` status change | `incident_status_history` |
| `trg_ambulance_status_history` | `ambulances` status change | `ambulance_status_history` |
| `trg_ambulance_location_history` | `ambulances` position change | `ambulance_location_history` |
| `trg_hospital_capacity_history` | `hospital_bed_capacity` change | `hospital_capacity_history` |
| `trg_road_status_history` | `road_segments` status or speed change | `road_status_history` |
| `trg_prevent_negative_beds` | before insert/update of an active `bed_reservations` row, and before a capacity decrease | blocks the change when it would leave fewer than zero free beds |

No trigger changes a table that C# also writes, so nothing can be updated twice.

**Indexes (`23_indexes.sql`)**, each tied to a real query:

| Index | Serves |
|---|---|
| `ambulances (status_code, current_location_id)` | available ambulances |
| `incidents (status_code, registered_at)` | active incidents, dispatch queue |
| `incidents (registered_at, severity_level)` | search by date and severity, daily report |
| `incidents (destination_hospital_id, registered_at)` | hospital board |
| unique generated `incidents.active_ambulance_id` | driver's active incident + one-active-incident rule |
| `bed_reservations (hospital_id, bed_category_code, status)` | availability view |
| `ambulance_location_history (ambulance_id, recorded_at)` | location history |
| `road_segments (destination_location_id)` | reverse lookups (origin is already the PK prefix) |
| `traffic_observations (origin_location_id, destination_location_id, observed_at)` | traffic by road and time |
| `dispatch_assignments (confirmed_at)`, `(ambulance_id, confirmed_at)` | dispatch history |
| `audit_logs (occurred_at)`, `(entity_type, entity_id, occurred_at)` | console event list, record history |
| `chat_messages (username, created_at)`, `assistant_proposals (username, created_at)` | assistant history |

`queries/` will include `EXPLAIN` / `EXPLAIN ANALYZE` before-and-after scripts for the important ones. The documentation will show real plan output once MySQL is available (see Q4).

**Educational queries (`database/queries/`)** — separate from the app, one file per topic, all on SafeRoute tables:
- `01` SELECT, WHERE, ORDER BY
- `02` INSERT, UPDATE, DELETE (on a scratch copy)
- `03` GROUP BY, HAVING, aggregates
- `04` INNER, LEFT, RIGHT, CROSS and SELF JOIN (`road_segments` with itself for two-hop routes)
- `05` UNION, EXISTS, subqueries
- `06` views
- `07` indexes and EXPLAIN
- `08` transactions with COMMIT, ROLLBACK and SAVEPOINT
- `09` procedures, functions and triggers in action

---

## 11. Testing plan

**Database tests (`database/tests/`, Python `unittest`).** They run against **SQLite always** and against **MySQL when test connection settings are present**. Every test creates its own throwaway database (a temporary file, or `saferoute_test_<random>` on MySQL) and never touches your real data.

| Scenario | How |
|---|---|
| Fresh database; setup run twice | install, then install again → no changes, checksums stable |
| Migrating the existing database | build a real legacy 17-table database with the old `001_schema.sql`, fill it through the old shape, upgrade, verify counts and business checks |
| Register, assign, reassign, cancel, complete a journey | through the real API (`tests/workflow.py` style) and checked in SQL |
| Duplicate ambulance assignment | a direct `UPDATE` that breaks the rule must fail on the unique index |
| Last bed, negative beds | reserve the last bed → succeeds; the next one → trigger rejects; capacity CHECKs reject negatives |
| Hospital rejection and reselection | reservation released, `hospital_responses` row, reselect works |
| Traffic observations and ML predictions | insert and read back; the prediction error column is correct |
| Foreign keys | orphan inserts rejected in both databases |
| Role-based access | `role_permissions` matches the C# policy; Driver/Hospital links obey their CHECK |
| Rollback | an error mid-transaction leaves no partial rows |
| Simultaneous dispatches | parallel API confirms for the last bed and the same ambulance → exactly one wins (`tests/dispatch_load.py` style) |
| Restart | stop and start the API → records and state persist |

**Existing project checks to run and report:** `dotnet build`, `tests/SafeRoute.Checks`, `tests/routing_coverage.py`, `tests/workflow.py`, `tests/dispatch_load.py`, `tests/assistant_api.py`, `tests/assistant_lookup.py`, `tests/browser.py`. I will report each as passed, failed or not run, with the reason.

---

## 12. Open questions

**Q1 — Cardiac and paediatric beds.** Today's five incident types have no cardiac or paediatric case, so those bed categories would never be chosen.
- **Recommended:** add two incident types, *Cardiac emergency* and *Paediatric emergency*. The API already sends the list of types to the frontend, so the dropdown picks them up with no frontend code change. The assistant's draft parser gets matching keywords.
- **Alternative:** keep five types; cardiac and paediatric beds exist only in capacity data.

**Q2 — When a hospital has no bed in the required category.** For example, a road collision where a hospital has general ER beds but no trauma bed.
- **Recommended:** the hospital stays eligible and a `GENERAL_ER` bed is reserved as a fallback. The reservation records which category was actually used, and the dispatcher sees it in the plan. This mirrors real ERs and avoids "no hospital" results on the demo map, where migrated hospitals only have general beds.
- **Alternative:** strict — only hospitals with a bed in the required category are eligible.

**Q3 — Ambulance location history vs the existing privacy rule.** The code intentionally does not keep past positions.
- **Recommended:** keep history only for positions reported during an active incident (journey evidence), and document a 90-day retention period.
- **Alternatives:** record every position, or keep the current rule and drop `ambulance_location_history`.

**Q4 — MySQL for testing.** This machine has no MySQL server and no Docker. Python's MySQL connector is installed, as are the .NET SDK and Python 3.14.
- **Recommended:** install **MySQL 8.4 Community Server** (with Workbench), which you need for the viva anyway, and create a test login that can create `saferoute_test_*` databases. You set the password yourself in environment variables; I never see it.
- Until MySQL is installed, I can build everything and fully test SQLite, but the MySQL path stays unverified, and I'll say so clearly.

**Q5 — Cleaning up test databases.** You asked for no `DROP DATABASE`. The MySQL tests create throwaway `saferoute_test_<random>` databases.
- **Recommended:** the tests drop **only** the databases they created in that run, matched by exact name, never `SafeRouteDB` or anything else.
- **Alternative:** never drop anything and print a manual cleanup command instead.

---

## 13. Implementation phases and checkpoints

| Checkpoint | Phases | What you get | I stop and report? |
|---|---|---|---|
| A | 5–9 | All `schema/`, `seed/`, `migrations/`, `optional/` files and `setup.py`; SQLite verified end to end; MySQL verified if Q4 is done | Yes |
| B | 10 | Backend, Python adapter, tools and build config updated; the app runs on the new schema; existing tests pass | Yes |
| C | 11 | `database/tests/` plus a full run of every project check, with a pass / fail / not-run report | Yes |
| D | 12 | Full ERD and EERD, relational schema, data dictionary, normalization write-up, procedures and triggers guide, indexing and transaction guide, backup and recovery, sample queries with outputs, viva Q&A | Done |

At each checkpoint I explain the phase in simple English, list the files changed, and leave everything uncommitted for you to review and push.

## 14. How this improves SafeRoute

- **Integrity moves into the database.** Bad states, negative beds, double-booked ambulances and dangling account links are rejected by constraints, not only by C#.
- **One true bed count.** Availability is calculated from declared capacity and real reservations, so it can be explained and checked at any time.
- **Full history.** Every status, capacity, road and route change is recorded with who and when. Response times, timelines and performance reports become simple SQL.
- **Safe evolution.** Versioned, checksummed migrations replace "split one file on `;`". Upgrades are backed up, verified and resumable.
- **Realistic domain coverage.** Fleet, staff, patients, hospital departments, ML model tracking and notifications all have a home, while today's app and API keep working unchanged.
- **A strong viva story.** Every normal form, key type, relationship kind, constraint, index, view, transaction, lock, procedure, function and trigger maps to a concrete SafeRoute feature you can demonstrate in Workbench.

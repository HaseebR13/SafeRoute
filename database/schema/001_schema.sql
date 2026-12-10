CREATE TABLE IF NOT EXISTS app_lock (id INTEGER PRIMARY KEY);
CREATE TABLE IF NOT EXISTS sites (
    id VARCHAR(48) PRIMARY KEY, label VARCHAR(120) NOT NULL,
    latitude DOUBLE NOT NULL, longitude DOUBLE NOT NULL
);
CREATE TABLE IF NOT EXISTS roads (
    origin VARCHAR(48) NOT NULL, destination VARCHAR(48) NOT NULL, km DOUBLE NOT NULL,
    kph DOUBLE NOT NULL, blocked INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (origin, destination),
    FOREIGN KEY (origin) REFERENCES sites(id), FOREIGN KEY (destination) REFERENCES sites(id)
);
CREATE TABLE IF NOT EXISTS units (
    id VARCHAR(48) PRIMARY KEY, label VARCHAR(100) NOT NULL, node VARCHAR(48) NOT NULL,
    available INTEGER NOT NULL, seen VARCHAR(32) NOT NULL, FOREIGN KEY (node) REFERENCES sites(id)
);
CREATE TABLE IF NOT EXISTS hospitals (
    id VARCHAR(48) PRIMARY KEY, label VARCHAR(100) NOT NULL, node VARCHAR(48) NOT NULL,
    beds INTEGER NOT NULL, er INTEGER NOT NULL, updated VARCHAR(32) NOT NULL,
    FOREIGN KEY (node) REFERENCES sites(id)
);
CREATE TABLE IF NOT EXISTS accounts (
    username VARCHAR(40) PRIMARY KEY, role VARCHAR(16) NOT NULL, hash_value VARCHAR(512) NOT NULL,
    active INTEGER NOT NULL DEFAULT 1, resource_id VARCHAR(48), revision INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS incidents (
    id VARCHAR(32) PRIMARY KEY, node VARCHAR(48) NOT NULL, kind VARCHAR(64) NOT NULL, severity INTEGER NOT NULL,
    state VARCHAR(24) NOT NULL, unit_id VARCHAR(48), hospital_id VARCHAR(48), decision VARCHAR(24) NOT NULL,
    created VARCHAR(32) NOT NULL, updated VARCHAR(32) NOT NULL, assigned VARCHAR(32), at_scene VARCHAR(32),
    rev INTEGER NOT NULL, route_data TEXT, FOREIGN KEY (node) REFERENCES sites(id),
    FOREIGN KEY (unit_id) REFERENCES units(id), FOREIGN KEY (hospital_id) REFERENCES hospitals(id)
);
CREATE TABLE IF NOT EXISTS declined (
    incident_id VARCHAR(32) NOT NULL, hospital_id VARCHAR(48) NOT NULL, PRIMARY KEY(incident_id,hospital_id),
    FOREIGN KEY (incident_id) REFERENCES incidents(id), FOREIGN KEY (hospital_id) REFERENCES hospitals(id)
);
CREATE TABLE IF NOT EXISTS audit_log (
    id VARCHAR(36) PRIMARY KEY, stamp VARCHAR(32) NOT NULL, actor VARCHAR(40) NOT NULL,
    topic VARCHAR(48) NOT NULL, ref_id VARCHAR(64) NOT NULL, detail VARCHAR(500) NOT NULL
);
CREATE TABLE IF NOT EXISTS receipts (
    actor VARCHAR(40) NOT NULL, action_key VARCHAR(64) NOT NULL, operation VARCHAR(128) NOT NULL,
    result_id VARCHAR(32) NOT NULL, PRIMARY KEY(actor,action_key)
);
CREATE TABLE IF NOT EXISTS settings (id VARCHAR(48) PRIMARY KEY, val VARCHAR(160) NOT NULL);
CREATE TABLE IF NOT EXISTS observations (
    series VARCHAR(48) NOT NULL, sample INTEGER NOT NULL, stamp VARCHAR(32) NOT NULL,
    vehicle_count INTEGER NOT NULL, speed DOUBLE NOT NULL, source_type VARCHAR(24) NOT NULL,
    PRIMARY KEY(series,sample)
);
CREATE TABLE IF NOT EXISTS chat_proposals (
    id VARCHAR(40) PRIMARY KEY, owner VARCHAR(40) NOT NULL, payload TEXT NOT NULL,
    created VARCHAR(32) NOT NULL, result_id VARCHAR(32)
);
CREATE TABLE IF NOT EXISTS chat_proposal_cancellations (
    proposal_id VARCHAR(40) PRIMARY KEY, cancelled_at VARCHAR(32) NOT NULL,
    FOREIGN KEY (proposal_id) REFERENCES chat_proposals(id)
);
CREATE TABLE IF NOT EXISTS chat_context (owner VARCHAR(40) PRIMARY KEY, val TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS dispatch_records (
    incident_id VARCHAR(32) NOT NULL, revision INTEGER NOT NULL, confirmed VARCHAR(32) NOT NULL,
    actor VARCHAR(40) NOT NULL, unit_id VARCHAR(48) NOT NULL, hospital_id VARCHAR(48) NOT NULL,
    reason VARCHAR(200) NOT NULL, selection_data TEXT NOT NULL, PRIMARY KEY(incident_id,revision),
    FOREIGN KEY (incident_id) REFERENCES incidents(id), FOREIGN KEY (unit_id) REFERENCES units(id),
    FOREIGN KEY (hospital_id) REFERENCES hospitals(id)
);
CREATE TABLE IF NOT EXISTS chat_lines (
    id VARCHAR(40) PRIMARY KEY, owner VARCHAR(40) NOT NULL, stamp VARCHAR(32) NOT NULL,
    sender VARCHAR(16) NOT NULL, body TEXT NOT NULL, kind VARCHAR(24) NOT NULL, proposal_id VARCHAR(40)
);

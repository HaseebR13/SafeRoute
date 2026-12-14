-- ==================================================
-- SafeRoute Database (SQLite version)
-- File: migrations/sqlite/01_archive_legacy_v1.sql
-- Purpose: Upgrade step 1 of 2 from the original 17-table
--          schema: keep the old tables under new names
-- Runs: only on a database that still has the old schema,
--       after setup.py has made a backup, before the
--       schema files
-- ==================================================
-- Renaming deletes nothing. SQLite also updates the foreign keys of
-- the renamed tables, so the archive stays consistent. To undo, rename
-- the tables back (see database/README.md).

-- Workspaces created before assistant cancellations existed lack this
-- table; an empty one keeps the archive and the copy step uniform.
CREATE TABLE IF NOT EXISTS chat_proposal_cancellations (
    proposal_id VARCHAR(40) PRIMARY KEY, cancelled_at VARCHAR(32) NOT NULL,
    FOREIGN KEY (proposal_id) REFERENCES chat_proposals(id)
);

ALTER TABLE app_lock RENAME TO legacy_v1_app_lock;
ALTER TABLE sites RENAME TO legacy_v1_sites;
ALTER TABLE roads RENAME TO legacy_v1_roads;
ALTER TABLE units RENAME TO legacy_v1_units;
ALTER TABLE hospitals RENAME TO legacy_v1_hospitals;
ALTER TABLE accounts RENAME TO legacy_v1_accounts;
ALTER TABLE incidents RENAME TO legacy_v1_incidents;
ALTER TABLE declined RENAME TO legacy_v1_declined;
ALTER TABLE audit_log RENAME TO legacy_v1_audit_log;
ALTER TABLE receipts RENAME TO legacy_v1_receipts;
ALTER TABLE settings RENAME TO legacy_v1_settings;
ALTER TABLE observations RENAME TO legacy_v1_observations;
ALTER TABLE chat_proposals RENAME TO legacy_v1_chat_proposals;
ALTER TABLE chat_proposal_cancellations RENAME TO legacy_v1_chat_proposal_cancellations;
ALTER TABLE chat_context RENAME TO legacy_v1_chat_context;
ALTER TABLE dispatch_records RENAME TO legacy_v1_dispatch_records;
ALTER TABLE chat_lines RENAME TO legacy_v1_chat_lines;

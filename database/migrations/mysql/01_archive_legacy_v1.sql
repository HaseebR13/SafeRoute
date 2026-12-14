-- ==================================================
-- SafeRoute Database (MySQL version)
-- File: migrations/mysql/01_archive_legacy_v1.sql
-- Purpose: Upgrade step 1 of 2 from the original 17-table
--          schema: keep the old tables under new names
-- Runs: only on a database that still has the old schema,
--       after setup.py has made a backup, before the
--       schema files
-- ==================================================
-- Renaming deletes nothing. One RENAME TABLE statement is atomic: all
-- seventeen tables are renamed or none is. To undo, rename them back
-- (see database/README.md).

-- Workspaces created before assistant cancellations existed lack this
-- table; an empty one keeps the archive and the copy step uniform.
CREATE TABLE IF NOT EXISTS chat_proposal_cancellations (
    proposal_id VARCHAR(40) PRIMARY KEY, cancelled_at VARCHAR(32) NOT NULL,
    FOREIGN KEY (proposal_id) REFERENCES chat_proposals(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

RENAME TABLE
    app_lock TO legacy_v1_app_lock,
    sites TO legacy_v1_sites,
    roads TO legacy_v1_roads,
    units TO legacy_v1_units,
    hospitals TO legacy_v1_hospitals,
    accounts TO legacy_v1_accounts,
    incidents TO legacy_v1_incidents,
    declined TO legacy_v1_declined,
    audit_log TO legacy_v1_audit_log,
    receipts TO legacy_v1_receipts,
    settings TO legacy_v1_settings,
    observations TO legacy_v1_observations,
    chat_proposals TO legacy_v1_chat_proposals,
    chat_proposal_cancellations TO legacy_v1_chat_proposal_cancellations,
    chat_context TO legacy_v1_chat_context,
    dispatch_records TO legacy_v1_dispatch_records,
    chat_lines TO legacy_v1_chat_lines;

-- The old tables used the server's default collation; the new tables use
-- utf8mb4_unicode_ci. Comparing columns with two collations fails, so the
-- archive is converted. Values do not change (both are utf8mb4). Foreign
-- key checks are paused only so related columns can be converted one
-- table at a time.
SET SESSION FOREIGN_KEY_CHECKS = 0;
ALTER TABLE legacy_v1_sites CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE legacy_v1_roads CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE legacy_v1_units CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE legacy_v1_hospitals CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE legacy_v1_accounts CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE legacy_v1_incidents CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE legacy_v1_declined CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE legacy_v1_audit_log CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE legacy_v1_receipts CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE legacy_v1_settings CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE legacy_v1_observations CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE legacy_v1_chat_proposals CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE legacy_v1_chat_proposal_cancellations CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE legacy_v1_chat_context CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE legacy_v1_dispatch_records CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE legacy_v1_chat_lines CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
SET SESSION FOREIGN_KEY_CHECKS = 1;

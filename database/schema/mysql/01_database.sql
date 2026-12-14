-- ==================================================
-- SafeRoute Database
-- File: 01_database.sql
-- Purpose: Create the SafeRouteDB database if it does not exist
-- Dependencies: none (run first, connected to the server)
-- ==================================================
-- An existing SafeRouteDB is left unchanged.
-- setup.py runs this file with the configured name
-- (SAFEROUTE_MYSQL_DATABASE) in place of SafeRouteDB.

CREATE DATABASE IF NOT EXISTS SafeRouteDB
CHARACTER SET utf8mb4
COLLATE utf8mb4_unicode_ci;

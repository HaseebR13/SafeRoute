# Database

SafeRouteDB runs on MySQL 8.4 (primary) or SQLite (the default for local runs). Both engines get the same
65 tables, 19 views and 10 triggers; MySQL also has 4 functions and 6 stored procedures.

| Folder | Contents |
| --- | --- |
| `schema/mysql/` | `01_database.sql` to `27_triggers.sql`, run in order |
| `schema/sqlite/` | The same tables, indexes, views and triggers in SQLite syntax |
| `migrations/` | One-time upgrade from the original 17-table schema, per engine |
| `seed/` | Optional Lahore demonstration data and the script that generates it |
| `optional/` | MySQL roles for least-privilege access (run by hand) |
| `backups/` | Upgrade backups (kept out of Git) |
| `documentation/` | Architecture proposal, ERDs and data dictionary |

`schema/001_schema.sql` is the original schema. It stays until the application switches to the new one.

## Setup

Run from the repository root. Add `--engine mysql` for MySQL; it reads `SAFEROUTE_MYSQL_HOST`, `SAFEROUTE_MYSQL_PORT`,
`SAFEROUTE_MYSQL_USER`, `SAFEROUTE_MYSQL_PASSWORD` and `SAFEROUTE_MYSQL_DATABASE` (default `SafeRouteDB`).

```powershell
python database/setup.py status
```

```powershell
python database/setup.py install
```

```powershell
python database/setup.py verify
```

`install` creates the database if needed and runs each schema file once. Every file is recorded in
`schema_migrations` with a SHA-256 checksum, so running it again changes nothing. A file edited after it was
applied is refused: put the change in a new numbered migration instead.

## Upgrading an existing workspace

```powershell
python database/setup.py upgrade
```

1. Checks the old data against the new rules and stops, changing nothing, if a row would be rejected.
2. Backs up the database (SQLite: `App_Data/backups/`; MySQL: `mysqldump` into `database/backups/`, or pass
   `--backup-done` after exporting it yourself).
3. Renames the 17 old tables to `legacy_v1_*`. Nothing is deleted.
4. Creates the new tables and copies every row across.
5. Compares row counts, free beds per hospital, available ambulances and open incidents with the old tables.

On SQLite all five steps are one transaction, so a failure leaves the database exactly as it was. MySQL cannot
roll back table changes; after a failure, fix the reported problem and run `upgrade` again, which continues where
it stopped.

To undo an upgrade, restore the backup, or rename the archive back after removing the new tables in a copy of
the database: `ALTER TABLE legacy_v1_sites RENAME TO sites;` and so on for each table.

## Demonstration data

```powershell
python database/setup.py install --engine mysql --database SafeRouteDemo
```

```powershell
python database/setup.py seed --engine mysql --database SafeRouteDemo
```

Loads 14 Lahore areas, 35 locations, 82 road segments, 4 stations, 10 ambulances with crews, 7 hospitals,
24 synthetic incidents and a week of simulated traffic. It is meant for an empty database used in MySQL Workbench;
it refuses a database that already has a map unless you pass `--force`. `seed/generate_seed.py` rebuilds the files.

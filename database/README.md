# Database

The local demo uses SQLite by default and offers a MySQL profile. `schema/001_schema.sql` defines the shared tables. `storage.py` is the database worker and `first_start.py` checks for the initial administrator. The API initializes simulated resources in `backend/City.cs`. See [setup](../docs/SETUP.md).

# Backups

`python database/setup.py upgrade --engine mysql` writes a `mysqldump` file here before it changes anything.
SQLite upgrades write their copy next to the database, in `App_Data/backups/`.

Backup files hold real workspace data, including password hashes. `.gitignore` keeps them out of Git;
do not commit or share them.

Restore a MySQL backup into an empty database:

```powershell
mysql --user=<admin user> -p SafeRouteDB < database/backups/<file>.sql
```

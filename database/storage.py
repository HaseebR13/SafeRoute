"""Line-delimited SQL adapter for the C# application. One connection per API process."""
import json
import os
from pathlib import Path
import sqlite3
import sys

sys.stdin.reconfigure(encoding="utf-8")
sys.stdout.reconfigure(encoding="utf-8")
provider = os.environ.get("SAFEROUTE_DB", "sqlite").lower()


def connect():
    if provider == "sqlite":
        db = sqlite3.connect(Path(sys.argv[1]) / "saferoute.db", timeout=15, isolation_level=None)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("PRAGMA journal_mode=WAL")
        return db
    if provider != "mysql":
        raise ValueError("SAFEROUTE_DB must be sqlite or mysql")
    import mysql.connector
    return mysql.connector.connect(
        host=os.environ.get("SAFEROUTE_MYSQL_HOST", "127.0.0.1"),
        port=int(os.environ.get("SAFEROUTE_MYSQL_PORT", "3306")),
        database=os.environ.get("SAFEROUTE_MYSQL_DATABASE", "saferoute"),
        user=os.environ["SAFEROUTE_MYSQL_USER"], password=os.environ["SAFEROUTE_MYSQL_PASSWORD"],
        charset="utf8mb4", autocommit=True, connection_timeout=8,
    )


def execute(message, db):
    operation = message["op"]
    cursor = db.cursor(dictionary=True) if provider == "mysql" else db.cursor()
    try:
        if operation == "begin":
            if provider == "sqlite":
                cursor.execute("BEGIN IMMEDIATE" if message["write"] else "BEGIN")
            else:
                db.start_transaction(isolation_level="REPEATABLE READ")
                if message["write"]:
                    cursor.execute("SELECT id FROM app_lock WHERE id=1 FOR UPDATE")
                    cursor.fetchall()
        elif operation == "commit":
            db.commit()
        elif operation == "rollback":
            db.rollback()
        else:
            sql = message["sql"]
            if provider == "mysql":
                sql = sql.replace("?", "%s")
            if operation == "many":
                if message["args"]:
                    cursor.executemany(sql, message["args"])
            else:
                cursor.execute(sql, message.get("args", []))
            if operation == "query":
                return [dict(row) for row in cursor.fetchall()]
        return []
    finally:
        cursor.close()


def main():
    db = connect()
    # DDL commits implicitly in MySQL. Each first-version statement is restartable.
    schema = Path(__file__).with_name("001_schema.sql").read_text(encoding="utf-8")
    cursor = db.cursor()
    for statement in schema.split(";"):
        if statement.strip():
            cursor.execute(statement)
    ignore = "INSERT IGNORE" if provider == "mysql" else "INSERT OR IGNORE"
    cursor.execute(ignore + " INTO app_lock(id) VALUES(1)")
    cursor.close()
    print(json.dumps({"ready": provider}), flush=True)
    for line in sys.stdin:
        try:
            rows = execute(json.loads(line), db)
            print(json.dumps({"rows": rows}, ensure_ascii=True), flush=True)
        except Exception as error:
            print(json.dumps({"error": str(error)}), flush=True)
    db.close()


if __name__ == "__main__":
    main()

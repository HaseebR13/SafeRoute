"""One-time transactional copy from a local SQLite workspace to an empty MySQL database."""
import argparse
import contextlib
import os
from pathlib import Path
import sqlite3
import sys

DATABASE_DIR=Path(__file__).resolve().parents[1]/"database"
TABLES=("sites","roads","units","hospitals","accounts","incidents","declined","dispatch_records","audit_log","receipts","settings","observations","chat_context","chat_proposals","chat_proposal_cancellations","chat_lines")
sys.path.insert(0,str(DATABASE_DIR))


def copy(source):
    if not source.is_file(): raise SystemExit("Choose the existing saferoute.db file.")
    os.environ["SAFEROUTE_DB"]="mysql"
    import storage
    with contextlib.closing(sqlite3.connect(source.resolve().as_uri()+"?mode=ro",uri=True)) as local,contextlib.closing(storage.connect()) as remote:
        local.execute("BEGIN")
        if not local.execute("SELECT 1 FROM accounts LIMIT 1").fetchone(): raise SystemExit("The source contains no accounts.")
        cursor=remote.cursor()
        for statement in (DATABASE_DIR/"schema"/"001_schema.sql").read_text(encoding="utf8").split(";"):
            if statement.strip():cursor.execute(statement)
        cursor.execute("INSERT IGNORE INTO app_lock(id) VALUES(1)")
        remote.start_transaction()
        try:
            cursor.execute("SELECT id FROM app_lock WHERE id=1 FOR UPDATE");cursor.fetchall()
            for name in TABLES:
                cursor.execute("SELECT 1 FROM "+name+" LIMIT 1")
                if cursor.fetchone() is not None: raise ValueError("Destination already contains data. Choose a fresh SafeRoute database.")
            for name in TABLES:
                # Older SQLite workspaces predate proposal cancellation.
                if name == "chat_proposal_cancellations" and not local.execute(
                    "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (name,)
                ).fetchone():
                    continue
                rows=local.execute("SELECT * FROM "+name)
                columns=[d[0] for d in rows.description]
                formatted=",".join("`"+c+"`" for c in columns)
                insert="INSERT INTO "+name+"("+formatted+") VALUES("+",".join(["%s"]*len(columns))+")"
                count=0
                while batch:=rows.fetchmany(400):
                    cursor.executemany(insert,batch);count+=len(batch)
                cursor.execute("SELECT COUNT(*) FROM "+name)
                if cursor.fetchone()[0]!=count:raise ValueError("Count mismatch in "+name)
                print(f"{name}: {count} rows")
            remote.commit()
        except BaseException:
            remote.rollback();raise
        finally:cursor.close()


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source",type=Path)
    copy(parser.parse_args().source)
    print("Copy completed. Start SafeRoute with the MySQL profile.")

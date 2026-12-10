"""Inspect the chosen store so the launcher only prompts for a password on first use."""
import contextlib
import json
import os
from pathlib import Path
import sqlite3
import sys


def has_accounts(directory):
    if os.getenv("SAFEROUTE_DB","sqlite")=="mysql":
        from storage import connect
        with contextlib.closing(connect()) as db,contextlib.closing(db.cursor()) as cursor:
            cursor.execute("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='accounts'")
            if cursor.fetchone()[0]:
                cursor.execute("SELECT COUNT(*) FROM accounts")
                if cursor.fetchone()[0]: return True
    elif (directory/"saferoute.db").is_file():
        with contextlib.closing(sqlite3.connect((directory/"saferoute.db").as_uri()+"?mode=ro",uri=True)) as db:
            if db.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='accounts'").fetchone()[0]:
                if db.execute("SELECT COUNT(*) FROM accounts").fetchone()[0]:return True
    legacy=directory/"accounts.json"
    return legacy.is_file() and bool(json.loads(legacy.read_text(encoding="utf-8-sig")))


if __name__=="__main__":
    print("ready" if has_accounts(Path(sys.argv[1]).resolve()) else "new")

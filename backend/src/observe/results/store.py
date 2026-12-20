"""resultId store: rows live here (sqlite), never in the LangGraph checkpoint or the model's context."""
from __future__ import annotations

import json
import secrets
import sqlite3
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any



@dataclass
class StoredResult:
    result_id: str
    thread_id: str
    dataset_id: str
    columns: list[str]
    column_types: list[str]
    rows: list[list[Any]]
    total: int | str | None
    source: dict[str, Any]

    def page(self, offset: int = 0, limit: int = 200) -> list[list[Any]]:
        return self.rows[offset: offset + limit]


class ResultStore:
    def __init__(self, path: Path | str):
        self._lock = threading.Lock()
        self._db = sqlite3.connect(str(path), check_same_thread=False)
        self._db.execute(
            "create table if not exists results(result_id text primary key, thread_id text, dataset_id text,"
            " created_at real, columns_json text, types_json text, rows_json text, total_json text, source_json text)"
        )
        self._db.commit()

    def put(self, thread_id: str, dataset_id: str, columns: list[str], column_types: list[str],
            rows: list[list[Any]], total: int | str | None, source: dict[str, Any]) -> str:
        rid = "r_" + secrets.token_hex(5)
        with self._lock:
            self._db.execute(
                "insert into results values (?,?,?,?,?,?,?,?,?)",
                (rid, thread_id, dataset_id, time.time(), json.dumps(columns), json.dumps(column_types),
                 json.dumps(rows, default=str), json.dumps(total), json.dumps(source, default=str)),
            )
            self._db.commit()
        return rid

    def get(self, thread_id: str, result_id: str) -> StoredResult | None:
        with self._lock:
            row = self._db.execute(
                "select result_id, thread_id, dataset_id, columns_json, types_json, rows_json, total_json, source_json "
                "from results where result_id = ? and thread_id = ?", (result_id, thread_id)).fetchone()
        if not row:
            return None
        return StoredResult(row[0], row[1], row[2], json.loads(row[3]), json.loads(row[4]), json.loads(row[5]),
                            json.loads(row[6]), json.loads(row[7]))

    def purge(self, older_than_s: float) -> int:
        """Manual cleanup only: results are kept as long as their conversation (nothing purges at startup)."""
        with self._lock:
            cur = self._db.execute("delete from results where created_at < ?", (time.time() - older_than_s,))
            self._db.commit()
            return cur.rowcount

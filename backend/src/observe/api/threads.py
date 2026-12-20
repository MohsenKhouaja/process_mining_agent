"""Thread + UI-message store (sqlite). History is kept as the parts streamed to the browser, so reloads render identically."""
from __future__ import annotations

import json
import secrets
import sqlite3
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


class ThreadStore:
    def __init__(self, path: Path | str):
        self._lock = threading.Lock()
        self._db = sqlite3.connect(str(path), check_same_thread=False)
        self._db.executescript(
            "create table if not exists threads(thread_id text primary key, dataset_id text, created_at text);"
            "create table if not exists messages(id integer primary key autoincrement, thread_id text, message_id text,"
            " role text, parts_json text, metadata_json text, created_at text);")
        self._db.commit()

    def create(self, dataset_id: str) -> dict[str, str]:
        tid = "th_" + secrets.token_hex(6)
        now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        with self._lock:
            self._db.execute("insert into threads values (?,?,?)", (tid, dataset_id, now))
            self._db.commit()
        return {"threadId": tid, "datasetId": dataset_id, "createdAt": now}

    def get(self, thread_id: str) -> dict[str, str] | None:
        with self._lock:
            r = self._db.execute("select thread_id, dataset_id, created_at from threads where thread_id = ?", (thread_id,)).fetchone()
        return {"threadId": r[0], "datasetId": r[1], "createdAt": r[2]} if r else None

    def append(self, thread_id: str, message_id: str, role: str, parts: list[dict[str, Any]], metadata: dict[str, Any] | None = None) -> None:
        with self._lock:
            self._db.execute("insert into messages(thread_id, message_id, role, parts_json, metadata_json, created_at) values (?,?,?,?,?,?)",
                             (thread_id, message_id, role, json.dumps(parts), json.dumps(metadata or {}), str(time.time())))
            self._db.commit()

    def rewind_to_last_user(self, thread_id: str, text: str) -> bool:
        """For a retry: if the last user message has this text, drop what came after it (the failed answer) and keep
        the question, so the retry reads as one exchange. False when there is nothing to rewind."""
        with self._lock:
            r = self._db.execute("select id, parts_json from messages where thread_id = ? and role = 'user' order by id desc limit 1",
                                 (thread_id,)).fetchone()
            if not r:
                return False
            said = "".join(p.get("text", "") for p in json.loads(r[1]) if p.get("type") == "text")
            if said.strip() != text.strip():
                return False
            self._db.execute("delete from messages where thread_id = ? and id > ?", (thread_id, r[0]))
            self._db.commit()
        return True

    def patch_tool_output(self, thread_id: str, tool_call_id: str, output: dict[str, Any]) -> bool:
        """Replace one stored tool part's output (the what-if card), so a reload shows the user's numbers."""
        with self._lock:
            rows = self._db.execute("select id, parts_json from messages where thread_id = ? and role = 'assistant' order by id desc",
                                    (thread_id,)).fetchall()
            for mid, pj in rows:
                parts = json.loads(pj)
                hit = [p for p in parts if p.get("type") == "tool" and p.get("toolCallId") == tool_call_id]
                if hit:
                    hit[0]["output"] = output
                    self._db.execute("update messages set parts_json = ? where id = ?", (json.dumps(parts), mid))
                    self._db.commit()
                    return True
        return False

    def messages(self, thread_id: str) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._db.execute("select message_id, role, parts_json, metadata_json from messages where thread_id = ? order by id", (thread_id,)).fetchall()
        return [{"id": r[0], "role": r[1], "parts": json.loads(r[2]), "metadata": json.loads(r[3])} for r in rows]

    def summaries(self, ids: list[str]) -> list[dict[str, Any]]:
        """Title (first user message), size and last activity for the given threads only; unknown ids are skipped."""
        out: list[dict[str, Any]] = []
        for tid in dict.fromkeys(ids):
            t = self.get(tid)
            if not t:
                continue
            with self._lock:
                n, last = self._db.execute("select count(*), max(created_at) from messages where thread_id = ?", (tid,)).fetchone()
                first = self._db.execute("select parts_json from messages where thread_id = ? and role = 'user' order by id limit 1", (tid,)).fetchone()
            text = ""
            if first:
                text = " ".join("".join(p.get("text", "") for p in json.loads(first[0]) if p.get("type") == "text").split())
            title = text if len(text) <= 80 else text[:79].rstrip() + "…"
            updated = datetime.fromtimestamp(float(last), timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ") if last else t["createdAt"]
            out.append({**t, "title": title or "New conversation", "messageCount": n, "updatedAt": max(updated, t["createdAt"])})
        return out

"""SQLite 历史存储 —— 单文件 DB，所有操作同步。"""
from __future__ import annotations

import json
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path

from ..schemas import HistoryRecord


_SCHEMA = """
CREATE TABLE IF NOT EXISTS history (
    record_id TEXT PRIMARY KEY,
    features TEXT NOT NULL,
    predicted_price REAL NOT NULL,
    warnings TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_history_created_at ON history(created_at DESC);
"""


class SQLiteHistoryStore:
    def __init__(self, db_path):
        db_path = Path(db_path)
        db_path.parent.mkdir(parents=True, exist_ok=True)
        self._db_path = str(db_path)
        self._init()

    def _connect(self):
        return sqlite3.connect(self._db_path)

    def _init(self):
        with self._connect() as conn:
            conn.executescript(_SCHEMA)
            conn.commit()

    def write(self, features, predicted_price, warnings):
        rid = str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                "INSERT INTO history (record_id, features, predicted_price, warnings, created_at) "
                "VALUES (?, ?, ?, ?, ?)",
                (rid, json.dumps(features, default=str), predicted_price,
                 json.dumps(warnings or [], default=str), now),
            )
            conn.commit()
        return rid

    def list(self, limit=50):
        with self._connect() as conn:
            conn.row_factory = sqlite3.Row
            rows = conn.execute(
                "SELECT * FROM history ORDER BY created_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
        return [self._row_to_record(r) for r in rows]

    def get(self, record_id):
        with self._connect() as conn:
            conn.row_factory = sqlite3.Row
            row = conn.execute(
                "SELECT * FROM history WHERE record_id = ?",
                (str(record_id),),
            ).fetchone()
        if row is None:
            return None
        return self._row_to_record(row)

    def delete(self, record_id):
        with self._connect() as conn:
            cur = conn.execute(
                "DELETE FROM history WHERE record_id = ?",
                (str(record_id),),
            )
            conn.commit()
            return cur.rowcount

    def _row_to_record(self, row):
        from ..schemas import HouseFeatures
        features_obj = HouseFeatures(**json.loads(row["features"]))
        return HistoryRecord(
            record_id=row["record_id"],
            features=features_obj,
            predicted_price=row["predicted_price"],
            warnings=json.loads(row["warnings"]),
            created_at=datetime.fromisoformat(row["created_at"]),
        )

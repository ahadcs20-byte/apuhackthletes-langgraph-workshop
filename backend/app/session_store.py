"""
SQLite-backed session registry.

This keeps the app lightweight while making sessions, uploads, resources, and
chat history survive backend restarts.
"""
from app.utils.config import DB_PATH
import os
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator, Literal


@contextmanager
def connect() -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        init_db(conn)
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS sessions (
            session_id TEXT PRIMARY KEY,
            label TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            has_doc INTEGER NOT NULL DEFAULT 0,
            has_pptx INTEGER NOT NULL DEFAULT 0,
            outline TEXT NOT NULL DEFAULT '',
            review TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS uploads (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id TEXT NOT NULL,
            filename TEXT NOT NULL,
            path TEXT NOT NULL,
            text TEXT NOT NULL,
            summary TEXT NOT NULL,
            created_at TEXT NOT NULL,
            FOREIGN KEY(session_id) REFERENCES sessions(session_id)
        );

        CREATE TABLE IF NOT EXISTS messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id TEXT NOT NULL,
            role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
            content TEXT NOT NULL,
            created_at TEXT NOT NULL,
            FOREIGN KEY(session_id) REFERENCES sessions(session_id)
        );
        """
    )


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def row_to_session(conn: sqlite3.Connection, row: sqlite3.Row) -> dict[str, Any]:
    session_id = row["session_id"]
    upload_rows = conn.execute(
        """
        SELECT filename, path, text, summary, created_at
        FROM uploads
        WHERE session_id = ?
        ORDER BY id ASC
        """,
        (session_id,),
    ).fetchall()
    message_rows = conn.execute(
        """
        SELECT id, role, content, created_at
        FROM messages
        WHERE session_id = ?
        ORDER BY id ASC
        """,
        (session_id,),
    ).fetchall()
    return {
        "session_id": session_id,
        "label": row["label"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
        "has_doc": bool(row["has_doc"]),
        "has_pptx": bool(row["has_pptx"]),
        "outline": row["outline"],
        "review": row["review"],
        "uploads": [dict(upload) for upload in upload_rows],
        "messages": [dict(message) for message in message_rows],
    }


def create_session(label: str = "New Session") -> dict[str, Any]:
    session_id = str(uuid.uuid4())
    timestamp = now_iso()
    with connect() as conn:
        conn.execute(
            """
            INSERT INTO sessions (session_id, label, created_at, updated_at)
            VALUES (?, ?, ?, ?)
            """,
            (session_id, label, timestamp, timestamp),
        )
        return ensure_session(session_id, conn=conn)


def ensure_session(
    session_id: str,
    label: str = "New Session",
    conn: sqlite3.Connection | None = None,
) -> dict[str, Any]:
    if conn is None:
        with connect() as owned_conn:
            return ensure_session(session_id, label=label, conn=owned_conn)

    row = conn.execute(
        "SELECT * FROM sessions WHERE session_id = ?",
        (session_id,),
    ).fetchone()
    if row is None:
        timestamp = now_iso()
        conn.execute(
            """
            INSERT INTO sessions (session_id, label, created_at, updated_at)
            VALUES (?, ?, ?, ?)
            """,
            (session_id, label, timestamp, timestamp),
        )
        row = conn.execute(
            "SELECT * FROM sessions WHERE session_id = ?",
            (session_id,),
        ).fetchone()
    return row_to_session(conn, row)


def list_sessions() -> list[dict[str, Any]]:
    with connect() as conn:
        rows = conn.execute(
            "SELECT * FROM sessions ORDER BY updated_at DESC, created_at DESC",
        ).fetchall()
        return [row_to_session(conn, row) for row in rows]


def update_session(session_id: str, **updates: Any) -> dict[str, Any]:
    allowed = {"label", "has_doc", "has_pptx", "outline", "review"}
    fields = {key: value for key, value in updates.items() if key in allowed and value is not None}

    with connect() as conn:
        ensure_session(session_id, conn=conn)
        if fields:
            fields["updated_at"] = now_iso()
            assignments = ", ".join(f"{key} = ?" for key in fields)
            values = [int(value) if key in {"has_doc", "has_pptx"} else value for key, value in fields.items()]
            conn.execute(
                f"UPDATE sessions SET {assignments} WHERE session_id = ?",
                (*values, session_id),
            )
        return ensure_session(session_id, conn=conn)


def add_upload(session_id: str, filename: str, path: str, text: str) -> dict[str, Any]:
    summary = text[:500] + "..." if len(text) > 500 else text
    timestamp = now_iso()
    with connect() as conn:
        ensure_session(session_id, conn=conn)
        conn.execute(
            """
            INSERT INTO uploads (session_id, filename, path, text, summary, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (session_id, filename, path, text, summary, timestamp),
        )
        conn.execute(
            "UPDATE sessions SET updated_at = ? WHERE session_id = ?",
            (timestamp, session_id),
        )
    return {
        "filename": filename,
        "path": path,
        "text": text,
        "summary": summary,
        "created_at": timestamp,
    }


def add_message(
    session_id: str,
    role: Literal["user", "assistant"],
    content: str,
) -> dict[str, Any]:
    timestamp = now_iso()
    with connect() as conn:
        ensure_session(session_id, conn=conn)
        cursor = conn.execute(
            """
            INSERT INTO messages (session_id, role, content, created_at)
            VALUES (?, ?, ?, ?)
            """,
            (session_id, role, content, timestamp),
        )
        conn.execute(
            "UPDATE sessions SET updated_at = ? WHERE session_id = ?",
            (timestamp, session_id),
        )
        return {
            "id": cursor.lastrowid,
            "role": role,
            "content": content,
            "created_at": timestamp,
        }

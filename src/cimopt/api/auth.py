from __future__ import annotations

import hashlib
import hmac
import secrets
import sqlite3
from datetime import datetime
from pathlib import Path
from typing import Any


class AuthStore:
    """Lightweight SQLite user & session store using stdlib PBKDF2-SHA256."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def _conn(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._conn() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    email TEXT UNIQUE NOT NULL,
                    name TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT '建筑师',
                    password_hash TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS sessions (
                    token TEXT PRIMARY KEY,
                    user_id INTEGER NOT NULL,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY(user_id) REFERENCES users(id)
                )
                """
            )
            # Ensure a built-in demo account exists for instant preview
            row = conn.execute("SELECT id FROM users WHERE email = ?", ("demo@omnicim.studio",)).fetchone()
            if not row:
                conn.execute(
                    "INSERT INTO users (email, name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
                    (
                        "demo@omnicim.studio",
                        "访客建筑师",
                        "演示体验账号",
                        self._hash_password("omnicim2026"),
                        datetime.now().isoformat(timespec="seconds"),
                    ),
                )

    @staticmethod
    def _hash_password(password: str, salt: str | None = None) -> str:
        salt_hex = salt or secrets.token_hex(16)
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), 120_000)
        return f"{salt_hex}${dk.hex()}"

    @classmethod
    def _verify_password(cls, password: str, stored_hash: str) -> bool:
        try:
            salt_hex, _ = stored_hash.split("$", 1)
            candidate = cls._hash_password(password, salt=salt_hex)
            return hmac.compare_digest(candidate, stored_hash)
        except Exception:
            return False

    def _create_session(self, conn: sqlite3.Connection, user_row: sqlite3.Row) -> dict[str, Any]:
        token = secrets.token_urlsafe(32)
        conn.execute(
            "INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)",
            (token, user_row["id"], datetime.now().isoformat(timespec="seconds")),
        )
        return {
            "token": token,
            "user": {
                "id": user_row["id"],
                "email": user_row["email"],
                "name": user_row["name"],
                "role": user_row["role"],
            },
        }

    def register(self, email: str, password: str, name: str) -> dict[str, Any]:
        email_norm = email.strip().lower()
        name_clean = name.strip() or email_norm.split("@")[0]
        if "@" not in email_norm or len(password) < 6:
            raise ValueError("请输入有效邮箱，且密码不少于 6 位。")
        with self._conn() as conn:
            exists = conn.execute("SELECT id FROM users WHERE email = ?", (email_norm,)).fetchone()
            if exists:
                raise ValueError("该邮箱已注册，请直接登录。")
            cur = conn.execute(
                "INSERT INTO users (email, name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
                (
                    email_norm,
                    name_clean,
                    "建筑设计师",
                    self._hash_password(password),
                    datetime.now().isoformat(timespec="seconds"),
                ),
            )
            user_row = conn.execute("SELECT * FROM users WHERE id = ?", (cur.lastrowid,)).fetchone()
            return self._create_session(conn, user_row)

    def login(self, email: str, password: str) -> dict[str, Any]:
        email_norm = email.strip().lower()
        with self._conn() as conn:
            user_row = conn.execute("SELECT * FROM users WHERE email = ?", (email_norm,)).fetchone()
            if not user_row or not self._verify_password(password, user_row["password_hash"]):
                raise ValueError("邮箱或密码不正确。")
            return self._create_session(conn, user_row)

    def login_demo(self) -> dict[str, Any]:
        with self._conn() as conn:
            user_row = conn.execute("SELECT * FROM users WHERE email = ?", ("demo@omnicim.studio",)).fetchone()
            return self._create_session(conn, user_row)

    def get_user_by_token(self, token: str) -> dict[str, Any] | None:
        if not token:
            return None
        with self._conn() as conn:
            row = conn.execute(
                """
                SELECT u.id, u.email, u.name, u.role
                FROM sessions s JOIN users u ON s.user_id = u.id
                WHERE s.token = ?
                """,
                (token,),
            ).fetchone()
            return dict(row) if row else None

    def logout(self, token: str) -> None:
        if not token:
            return
        with self._conn() as conn:
            conn.execute("DELETE FROM sessions WHERE token = ?", (token,))

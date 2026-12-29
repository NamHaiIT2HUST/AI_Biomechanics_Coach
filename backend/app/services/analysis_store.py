"""SQLite-backed storage for users, sessions, and squat analysis jobs."""
from contextlib import contextmanager, closing
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import shutil
import sqlite3
from uuid import uuid4

from app.services.auth import generate_session_token, hash_session_token

_UNSET = object()


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _future_iso(days: int = 30) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()


class AnalysisStore:
    def __init__(self, root: Path):
        self.root = root
        self.root.mkdir(parents=True, exist_ok=True)
        self.video_dir = self.root / 'videos'
        self.video_dir.mkdir(exist_ok=True)
        self.evidence_dir = self.root / 'evidence'
        self.evidence_dir.mkdir(exist_ok=True)
        self.db_path = self.root / 'analyses.sqlite3'
        with self.connect() as conn:
            conn.execute('''CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                full_name TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                height_cm REAL,
                weight_kg REAL,
                fitness_level TEXT NOT NULL DEFAULT 'beginner',
                training_goal TEXT NOT NULL DEFAULT 'technique',
                injury_notes TEXT,
                profile_completed INTEGER NOT NULL DEFAULT 0,
                role TEXT NOT NULL DEFAULT 'user',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )''')
            conn.execute('''CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                created_at TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )''')
            conn.execute('''CREATE TABLE IF NOT EXISTS analyses (
                id TEXT PRIMARY KEY,
                status TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                video_name TEXT NOT NULL,
                camera_view TEXT NOT NULL,
                result TEXT,
                error TEXT,
                user_id TEXT,
                original_filename TEXT
            )''')
            # Additive migration for existing databases created before auth/role support.
            user_cols = {
                row['name'] for row in conn.execute('PRAGMA table_info(users)').fetchall()
            }
            if 'role' not in user_cols:
                conn.execute("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'")
            if 'weight_kg' not in user_cols:
                conn.execute('ALTER TABLE users ADD COLUMN weight_kg REAL')
            if 'training_goal' not in user_cols:
                conn.execute("ALTER TABLE users ADD COLUMN training_goal TEXT NOT NULL DEFAULT 'technique'")
            if 'injury_notes' not in user_cols:
                conn.execute('ALTER TABLE users ADD COLUMN injury_notes TEXT')
            if 'profile_completed' not in user_cols:
                conn.execute('ALTER TABLE users ADD COLUMN profile_completed INTEGER NOT NULL DEFAULT 1')
            existing_cols = {
                row['name'] for row in conn.execute('PRAGMA table_info(analyses)').fetchall()
            }
            if 'user_id' not in existing_cols:
                conn.execute('ALTER TABLE analyses ADD COLUMN user_id TEXT')
            if 'original_filename' not in existing_cols:
                conn.execute('ALTER TABLE analyses ADD COLUMN original_filename TEXT')
            conn.execute('CREATE INDEX IF NOT EXISTS idx_analyses_user_created ON analyses(user_id, created_at DESC)')
            conn.execute('CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)')
            conn.execute('''CREATE TABLE IF NOT EXISTS chat_messages (
                id TEXT PRIMARY KEY,
                analysis_id TEXT NOT NULL,
                user_id TEXT,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                provider TEXT NOT NULL DEFAULT 'offline',
                created_at TEXT NOT NULL,
                tool_trace TEXT,
                FOREIGN KEY (analysis_id) REFERENCES analyses(id) ON DELETE CASCADE
            )''')
            chat_cols = {
                row['name'] for row in conn.execute('PRAGMA table_info(chat_messages)').fetchall()
            }
            if 'tool_trace' not in chat_cols:
                conn.execute('ALTER TABLE chat_messages ADD COLUMN tool_trace TEXT')
            conn.execute('CREATE INDEX IF NOT EXISTS idx_chat_analysis_created ON chat_messages(analysis_id, created_at ASC)')

    @contextmanager
    def connect(self):
        with closing(sqlite3.connect(self.db_path, timeout=30)) as conn:
            conn.row_factory = sqlite3.Row
            conn.execute('PRAGMA foreign_keys = ON')
            with conn:
                yield conn

    # ── Users & Sessions ────────────────────────────────────────────────────
    def create_user(
        self,
        *,
        email: str,
        full_name: str,
        password_hash: str,
        height_cm: float | None = None,
        weight_kg: float | None = None,
        fitness_level: str = 'beginner',
        training_goal: str = 'technique',
        injury_notes: str | None = None,
        profile_completed: bool = False,
        role: str = 'user',
    ) -> dict:
        user_id = str(uuid4())
        ts = now()
        completed_int = 1 if (profile_completed or role == 'admin') else 0
        with self.connect() as conn:
            conn.execute(
                '''INSERT INTO users
                   (id, email, full_name, password_hash, height_cm, weight_kg, fitness_level,
                    training_goal, injury_notes, profile_completed, role, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)''',
                (
                    user_id,
                    email,
                    full_name,
                    password_hash,
                    height_cm,
                    weight_kg,
                    fitness_level,
                    training_goal,
                    injury_notes,
                    completed_int,
                    role,
                    ts,
                    ts,
                ),
            )
            row = conn.execute('SELECT * FROM users WHERE id=?', (user_id,)).fetchone()
        return dict(row)

    def list_users(self, *, role: str | None = None) -> list[dict]:
        with self.connect() as conn:
            if role:
                rows = conn.execute('SELECT * FROM users WHERE role=? ORDER BY created_at DESC', (role,)).fetchall()
            else:
                rows = conn.execute('SELECT * FROM users ORDER BY created_at DESC').fetchall()
        return [dict(row) for row in rows]

    def get_user_by_email(self, email: str) -> dict | None:
        with self.connect() as conn:
            row = conn.execute('SELECT * FROM users WHERE email=?', (email,)).fetchone()
        return dict(row) if row is not None else None

    def get_user_by_id(self, user_id: str) -> dict | None:
        with self.connect() as conn:
            row = conn.execute('SELECT * FROM users WHERE id=?', (user_id,)).fetchone()
        return dict(row) if row is not None else None

    def update_user_profile(
        self,
        user_id: str,
        *,
        full_name: str | None = None,
        height_cm: float | None | object = _UNSET,
        weight_kg: float | None | object = _UNSET,
        fitness_level: str | None = None,
        training_goal: str | None = None,
        injury_notes: str | None | object = _UNSET,
        profile_completed: bool | None = None,
    ) -> dict | None:
        current = self.get_user_by_id(user_id)
        if current is None:
            return None
        new_name = full_name if full_name is not None else current['full_name']
        new_height = current['height_cm'] if height_cm is _UNSET else height_cm
        new_weight = current.get('weight_kg') if weight_kg is _UNSET else weight_kg
        new_level = fitness_level if fitness_level is not None else current['fitness_level']
        new_goal = training_goal if training_goal is not None else (current.get('training_goal') or 'technique')
        new_notes = current.get('injury_notes') if injury_notes is _UNSET else injury_notes
        if profile_completed is not None:
            new_completed = 1 if profile_completed else 0
        elif new_height is not None and new_weight is not None:
            new_completed = 1
        else:
            new_completed = int(current.get('profile_completed') or 0)
        with self.connect() as conn:
            conn.execute(
                '''UPDATE users
                   SET full_name=?, height_cm=?, weight_kg=?, fitness_level=?,
                       training_goal=?, injury_notes=?, profile_completed=?, updated_at=?
                   WHERE id=?''',
                (new_name, new_height, new_weight, new_level, new_goal, new_notes, new_completed, now(), user_id),
            )
            row = conn.execute('SELECT * FROM users WHERE id=?', (user_id,)).fetchone()
        return dict(row) if row is not None else None

    def update_user_password(self, user_id: str, password_hash: str) -> None:
        with self.connect() as conn:
            conn.execute(
                'UPDATE users SET password_hash=?, updated_at=? WHERE id=?',
                (password_hash, now(), user_id),
            )

    def purge_expired_sessions(self) -> int:
        with self.connect() as conn:
            cur = conn.execute('DELETE FROM sessions WHERE expires_at <= ?', (now(),))
            return cur.rowcount

    def create_session(self, user_id: str, ttl_days: int = 30) -> str:
        raw_token, token_hash = generate_session_token()
        ts = now()
        exp = _future_iso(ttl_days)
        with self.connect() as conn:
            conn.execute(
                'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
                (token_hash, user_id, ts, exp),
            )
        return raw_token

    def get_user_by_session_token(self, raw_token: str) -> dict | None:
        if not raw_token:
            return None
        token_hash = hash_session_token(raw_token)
        current_time = now()
        with self.connect() as conn:
            row = conn.execute(
                '''SELECT u.*
                   FROM sessions s
                   JOIN users u ON u.id = s.user_id
                   WHERE s.token_hash = ? AND s.expires_at > ?''',
                (token_hash, current_time),
            ).fetchone()
        return dict(row) if row is not None else None

    def delete_session(self, raw_token: str) -> None:
        if not raw_token:
            return
        token_hash = hash_session_token(raw_token)
        with self.connect() as conn:
            conn.execute('DELETE FROM sessions WHERE token_hash=?', (token_hash,))

    def delete_other_sessions(self, user_id: str, keep_raw_token: str | None = None) -> int:
        with self.connect() as conn:
            if keep_raw_token:
                keep_hash = hash_session_token(keep_raw_token)
                cur = conn.execute(
                    'DELETE FROM sessions WHERE user_id=? AND token_hash!=?',
                    (user_id, keep_hash),
                )
            else:
                cur = conn.execute('DELETE FROM sessions WHERE user_id=?', (user_id,))
            return cur.rowcount

    # ── Analyses ────────────────────────────────────────────────────────────
    def mark_interrupted(self):
        with self.connect() as conn:
            conn.execute(
                "UPDATE analyses SET status='failed', updated_at=?, error=? WHERE status IN ('queued','processing')",
                (now(), 'interrupted'),
            )

    def create(
        self,
        analysis_id: str,
        video_name: str,
        camera_view: str,
        *,
        user_id: str | None = None,
        original_filename: str | None = None,
    ):
        timestamp = now()
        with self.connect() as conn:
            conn.execute(
                '''INSERT INTO analyses
                   (id, status, created_at, updated_at, video_name, camera_view, result, error, user_id, original_filename)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)''',
                (analysis_id, 'queued', timestamp, timestamp, video_name, camera_view, None, None, user_id, original_filename),
            )

    def _hydrate(self, row) -> dict:
        data = dict(row)
        if data['result'] is not None:
            data['result'] = json.loads(data['result'])
        return data

    def get(self, analysis_id: str) -> dict | None:
        with self.connect() as conn:
            row = conn.execute('SELECT * FROM analyses WHERE id=?', (analysis_id,)).fetchone()
        if row is None:
            return None
        return self._hydrate(row)

    def list_by_user(self, user_id: str, *, limit: int = 50) -> list[dict]:
        safe_limit = max(1, min(int(limit), 200))
        with self.connect() as conn:
            rows = conn.execute(
                'SELECT * FROM analyses WHERE user_id=? ORDER BY created_at DESC LIMIT ?',
                (user_id, safe_limit),
            ).fetchall()
        return [self._hydrate(row) for row in rows]

    def list_all_by_user(self, user_id: str) -> list[dict]:
        with self.connect() as conn:
            rows = conn.execute(
                'SELECT * FROM analyses WHERE user_id=? ORDER BY created_at DESC',
                (user_id,),
            ).fetchall()
        return [self._hydrate(row) for row in rows]

    def list_all_grouped_by_user(self) -> dict[str, list[dict]]:
        grouped: dict[str, list[dict]] = {}
        with self.connect() as conn:
            rows = conn.execute(
                'SELECT * FROM analyses WHERE user_id IS NOT NULL ORDER BY created_at DESC'
            ).fetchall()
        for row in rows:
            hydrated = self._hydrate(row)
            uid = hydrated['user_id']
            grouped.setdefault(uid, []).append(hydrated)
        return grouped

    def count_pending_jobs(self) -> int:
        with self.connect() as conn:
            row = conn.execute(
                "SELECT COUNT(*) AS cnt FROM analyses WHERE status IN ('queued', 'processing')"
            ).fetchone()
        return int(row['cnt']) if row is not None else 0

    def start(self, analysis_id: str) -> bool:
        with self.connect() as conn:
            updated = conn.execute(
                "UPDATE analyses SET status='processing', updated_at=? WHERE id=? AND status='queued'",
                (now(), analysis_id),
            )
            return updated.rowcount == 1

    def finish(self, analysis_id: str, result):
        payload = json.dumps(result, ensure_ascii=False, allow_nan=False)
        with self.connect() as conn:
            conn.execute(
                "UPDATE analyses SET status='completed', updated_at=?, result=?, error=NULL WHERE id=? AND status='processing'",
                (now(), payload, analysis_id),
            )

    def fail(self, analysis_id: str, error: str):
        with self.connect() as conn:
            conn.execute(
                "UPDATE analyses SET status='failed', updated_at=?, result=NULL, error=? WHERE id=? AND status IN ('queued','processing')",
                (now(), error, analysis_id),
            )

    def create_completed(
        self,
        analysis_id: str,
        *,
        video_name: str,
        camera_view: str,
        result: dict,
        user_id: str | None = None,
        original_filename: str | None = None,
    ) -> dict:
        timestamp = now()
        payload = json.dumps(result, ensure_ascii=False, allow_nan=False)
        with self.connect() as conn:
            conn.execute(
                '''INSERT INTO analyses
                   (id, status, created_at, updated_at, video_name, camera_view, result, error, user_id, original_filename)
                   VALUES (?, 'completed', ?, ?, ?, ?, ?, NULL, ?, ?)''',
                (analysis_id, timestamp, timestamp, video_name, camera_view, payload, user_id, original_filename),
            )
            row = conn.execute('SELECT * FROM analyses WHERE id=?', (analysis_id,)).fetchone()
        return self._hydrate(row)

    def delete_chat_messages(self, analysis_id: str) -> int:
        with self.connect() as conn:
            cur = conn.execute('DELETE FROM chat_messages WHERE analysis_id=?', (analysis_id,))
            return cur.rowcount

    def delete_terminal(self, analysis_id: str) -> str:
        """Remove a terminal job and its video; serialize with job transitions."""
        with self.connect() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row = conn.execute('SELECT status, video_name FROM analyses WHERE id=?', (analysis_id,)).fetchone()
            if row is None:
                return 'not_found'
            if row['status'] not in ('completed', 'failed'):
                return 'busy'
            # Only names generated by this API may be removed, even if the DB is corrupted.
            if row['video_name'] not in (analysis_id + '.mp4', analysis_id + '.mov'):
                raise ValueError('Invalid stored video name')
            (self.video_dir / row['video_name']).unlink(missing_ok=True)
            rep_evidence = self.evidence_dir / analysis_id
            if rep_evidence.is_dir():
                shutil.rmtree(rep_evidence)
            conn.execute('DELETE FROM chat_messages WHERE analysis_id=?', (analysis_id,))
            conn.execute('DELETE FROM analyses WHERE id=?', (analysis_id,))
            return 'deleted'

    # ── AI Coach Chat Messages ──────────────────────────────────────────────
    def _hydrate_chat(self, row) -> dict:
        data = dict(row)
        raw_trace = data.get('tool_trace')
        if isinstance(raw_trace, str) and raw_trace:
            try:
                data['tool_trace'] = json.loads(raw_trace)
            except ValueError:
                data['tool_trace'] = []
        else:
            data['tool_trace'] = []
        return data

    def add_chat_message(
        self,
        *,
        analysis_id: str,
        role: str,
        content: str,
        provider: str = 'offline',
        user_id: str | None = None,
        tool_trace: list[dict] | None = None,
    ) -> dict:
        msg_id = str(uuid4())
        ts = now()
        trace_json = json.dumps(tool_trace or [], ensure_ascii=False)
        with self.connect() as conn:
            conn.execute(
                '''INSERT INTO chat_messages (id, analysis_id, user_id, role, content, provider, created_at, tool_trace)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?)''',
                (msg_id, analysis_id, user_id, role, content, provider, ts, trace_json),
            )
            row = conn.execute('SELECT * FROM chat_messages WHERE id=?', (msg_id,)).fetchone()
        return self._hydrate_chat(row)

    def list_chat_messages(self, analysis_id: str, *, limit: int = 100) -> list[dict]:
        safe_limit = max(1, min(int(limit), 200))
        with self.connect() as conn:
            rows = conn.execute(
                'SELECT * FROM chat_messages WHERE analysis_id=? ORDER BY created_at ASC LIMIT ?',
                (analysis_id, safe_limit),
            ).fetchall()
        return [self._hydrate_chat(row) for row in rows]

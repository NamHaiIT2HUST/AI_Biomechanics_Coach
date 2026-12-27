"""Privacy-preserving Admin monitoring & threshold configuration endpoints (zero PII)."""
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel

from app.api.analyses import _summarize_row
from app.api.auth import require_admin
from app.config import settings
from app.core.pipeline import load_squat_config
from app.core.scoring import compute_average_form_score

router = APIRouter(prefix='/api/v1/admin', tags=['admin'])


def _anonymize_code(user_id: str) -> str:
    clean = (user_id or '').replace('-', '').upper()
    return f'HV-{clean[:6]}'


def _member_month(iso_str: str) -> str:
    return (iso_str or '')[:7] or 'N/A'


def _compute_status_tag(avg_knee: float | None, avg_trunk: float | None, fatigue_sessions: int, completed: int) -> str:
    if completed == 0:
        return 'no_activity'
    if (avg_knee is not None and avg_knee > 102) or (avg_trunk is not None and avg_trunk > 46) or fatigue_sessions >= 2:
        return 'needs_attention'
    return 'on_track'


class AnonymizedUserOverview(BaseModel):
    user_id: str
    user_code: str
    fitness_level: str
    member_since: str
    total_sessions: int
    completed_sessions: int
    total_reps: int
    avg_form_score: int | None = None
    avg_knee_depth_deg: float | None = None
    avg_trunk_lean_deg: float | None = None
    avg_smoothness_score: float | None = None
    fatigue_sessions: int = 0
    progress_status: str
    last_active_at: str | None = None


class AdminOverviewResponse(BaseModel):
    privacy_notice: str
    total_users: int
    total_sessions: int
    completed_sessions: int
    total_reps: int
    users_needing_attention: int
    users: list[AnonymizedUserOverview]


class AnonymizedSessionRow(BaseModel):
    session_label: str
    created_at: str
    camera_view: str
    status: str
    detected_rep_count: int
    form_score: int | None = None
    mean_knee_depth_deg: float | None = None
    mean_trunk_lean_deg: float | None = None
    smoothness_avg: float | None = None
    fatigue_indicator: bool = False
    findings_count: int = 0


class AdminUserDetailResponse(BaseModel):
    privacy_notice: str
    user_id: str
    user_code: str
    fitness_level: str
    member_since: str
    total_sessions: int
    completed_sessions: int
    total_reps: int
    avg_form_score: int | None = None
    avg_knee_depth_deg: float | None = None
    avg_trunk_lean_deg: float | None = None
    avg_smoothness_score: float | None = None
    fatigue_sessions: int = 0
    progress_status: str
    recent_sessions: list[AnonymizedSessionRow]


class AdminConfigResponse(BaseModel):
    exercise_id: str
    exercise_name: str
    camera: dict[str, Any]
    rep_counter: dict[str, Any]
    rules: list[dict[str, Any]]
    ai_coach: dict[str, Any]


PRIVACY_NOTICE = (
    'Chế độ bảo vệ danh tính: Họ tên thật, email, chiều cao, tên tệp video và video gốc của học viên đã được ẩn hoàn toàn.'
)


def _aggregate_user(store, user_row: dict, rows: list[dict] | None = None):
    if rows is None:
        rows = store.list_all_by_user(user_row['id'])
    summaries = [_summarize_row(r) for r in rows]
    completed = [s for s in summaries if s.status == 'completed']
    total_reps = sum(s.detected_rep_count for s in completed)
    knees = [s.mean_knee_depth_deg for s in completed if s.mean_knee_depth_deg is not None]
    trunks = [s.mean_trunk_lean_deg for s in completed if s.mean_trunk_lean_deg is not None]
    smooths = [s.smoothness_avg for s in completed if s.smoothness_avg is not None]
    fatigue_sessions = sum(1 for s in completed if s.fatigue_indicator)

    avg_score = compute_average_form_score(s.form_score for s in completed)
    avg_knee = round(sum(knees) / len(knees), 1) if knees else None
    avg_trunk = round(sum(trunks) / len(trunks), 1) if trunks else None
    avg_smooth = round(sum(smooths) / len(smooths), 1) if smooths else None
    status_tag = _compute_status_tag(avg_knee, avg_trunk, fatigue_sessions, len(completed))
    last_active = summaries[0].created_at if summaries else None
    return summaries, completed, total_reps, avg_score, avg_knee, avg_trunk, avg_smooth, fatigue_sessions, status_tag, last_active


@router.get('/overview', response_model=AdminOverviewResponse)
def get_admin_overview(
    request: Request,
    status_filter: Literal['all', 'on_track', 'needs_attention', 'no_activity'] = Query(default='all', alias='status'),
    q: str | None = Query(default=None, max_length=32),
):
    require_admin(request)
    store = request.app.state.analysis_store
    users = store.list_users(role='user')
    grouped_rows = store.list_all_grouped_by_user()

    all_items: list[AnonymizedUserOverview] = []
    sys_sessions = 0
    sys_completed = 0
    sys_reps = 0
    attention_count = 0

    for u in users:
        (
            summaries,
            completed,
            total_reps,
            avg_score,
            avg_knee,
            avg_trunk,
            avg_smooth,
            fatigue_sessions,
            status_tag,
            last_active,
        ) = _aggregate_user(store, u, rows=grouped_rows.get(u['id'], []))
        sys_sessions += len(summaries)
        sys_completed += len(completed)
        sys_reps += total_reps
        if status_tag == 'needs_attention':
            attention_count += 1
        all_items.append(
            AnonymizedUserOverview(
                user_id=u['id'],
                user_code=_anonymize_code(u['id']),
                fitness_level=u.get('fitness_level') or 'beginner',
                member_since=_member_month(u['created_at']),
                total_sessions=len(summaries),
                completed_sessions=len(completed),
                total_reps=total_reps,
                avg_form_score=avg_score,
                avg_knee_depth_deg=avg_knee,
                avg_trunk_lean_deg=avg_trunk,
                avg_smoothness_score=avg_smooth,
                fatigue_sessions=fatigue_sessions,
                progress_status=status_tag,
                last_active_at=last_active,
            )
        )

    filtered = all_items
    if status_filter != 'all':
        filtered = [item for item in filtered if item.progress_status == status_filter]
    if q and q.strip():
        needle = q.strip().upper()
        filtered = [item for item in filtered if needle in item.user_code.upper()]

    return AdminOverviewResponse(
        privacy_notice=PRIVACY_NOTICE,
        total_users=len(all_items),
        total_sessions=sys_sessions,
        completed_sessions=sys_completed,
        total_reps=sys_reps,
        users_needing_attention=attention_count,
        users=filtered,
    )


@router.get('/users/{user_id}/detail', response_model=AdminUserDetailResponse)
def get_admin_user_detail(user_id: str, request: Request):
    require_admin(request)
    store = request.app.state.analysis_store
    u = store.get_user_by_id(user_id)
    if u is None or (u.get('role') or 'user') != 'user':
        raise HTTPException(status_code=404, detail='Không tìm thấy học viên.')

    (
        summaries,
        completed,
        total_reps,
        avg_score,
        avg_knee,
        avg_trunk,
        avg_smooth,
        fatigue_sessions,
        status_tag,
        _,
    ) = _aggregate_user(store, u)
    total_count = len(summaries)
    anon_sessions = [
        AnonymizedSessionRow(
            session_label=f'Buổi tập #{total_count - idx}',
            created_at=s.created_at,
            camera_view=s.camera_view,
            status=s.status,
            detected_rep_count=s.detected_rep_count,
            form_score=s.form_score,
            mean_knee_depth_deg=s.mean_knee_depth_deg,
            mean_trunk_lean_deg=s.mean_trunk_lean_deg,
            smoothness_avg=s.smoothness_avg,
            fatigue_indicator=s.fatigue_indicator,
            findings_count=s.findings_count,
        )
        for idx, s in enumerate(summaries[:20])
    ]

    return AdminUserDetailResponse(
        privacy_notice=PRIVACY_NOTICE,
        user_id=u['id'],
        user_code=_anonymize_code(u['id']),
        fitness_level=u.get('fitness_level') or 'beginner',
        member_since=_member_month(u['created_at']),
        total_sessions=len(summaries),
        completed_sessions=len(completed),
        total_reps=total_reps,
        avg_form_score=avg_score,
        avg_knee_depth_deg=avg_knee,
        avg_trunk_lean_deg=avg_trunk,
        avg_smoothness_score=avg_smooth,
        fatigue_sessions=fatigue_sessions,
        progress_status=status_tag,
        recent_sessions=anon_sessions,
    )


@router.get('/config', response_model=AdminConfigResponse)
def get_admin_config(request: Request):
    """Return active biomechanics thresholds and non-secret AI Coach provider status."""
    require_admin(request)
    cfg = load_squat_config()
    return AdminConfigResponse(
        exercise_id=cfg['id'],
        exercise_name=cfg['name'],
        camera=cfg.get('camera', {}),
        rep_counter=cfg.get('rep_counter', {}),
        rules=cfg.get('rules', []),
        ai_coach={
            'provider_mode': settings.AI_COACH_PROVIDER,
            'gemini_configured': bool((settings.GEMINI_API_KEY or '').strip()),
            'gemini_model': settings.GEMINI_MODEL,
            'openai_configured': bool((settings.OPENAI_API_KEY or '').strip()),
            'openai_model': settings.OPENAI_MODEL,
        },
    )

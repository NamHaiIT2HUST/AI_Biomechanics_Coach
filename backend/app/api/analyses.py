"""Squat video analysis, user history, and dashboard summary endpoints."""
import inspect
import logging
import math
from pathlib import Path
from typing import Any, Literal
from uuid import UUID, uuid4

import cv2
from fastapi import APIRouter, File, Form, HTTPException, Query, Request, Response, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from app.api.auth import get_optional_user, require_user
from app.config import settings
from app.core.pipeline import load_squat_config
from app.core.scoring import compute_average_form_score, compute_session_form_score
from app.services.auth import create_media_ticket, verify_media_ticket

logger = logging.getLogger(__name__)
router = APIRouter(prefix='/api/v1', tags=['analyses'])
CameraView = Literal['side_90deg', 'front_0deg', 'unknown']
JobStatus = Literal['queued', 'processing', 'completed', 'failed']


class AnalysisResponse(BaseModel):
    id: UUID
    status: JobStatus
    created_at: str
    updated_at: str
    original_filename: str | None = None
    camera_view: str | None = None
    has_video: bool = True
    form_score: int | None = None
    media_token: str | None = None
    result: dict[str, Any] | None = None
    error: str | None = None


class AnalysisSummaryItem(BaseModel):
    id: UUID
    status: JobStatus
    created_at: str
    updated_at: str
    camera_view: str
    exercise_id: str = 'squat'
    source_type: Literal['video', 'live'] = 'video'
    original_filename: str | None = None
    outcome: str | None = None
    detected_rep_count: int = 0
    duration_s: float | None = None
    mean_knee_depth_deg: float | None = None
    mean_trunk_lean_deg: float | None = None
    knee_depth_cv_pct: float | None = None
    smoothness_avg: float | None = None
    fatigue_indicator: bool = False
    findings_count: int = 0
    form_score: int | None = None
    error: str | None = None


class AnalysisListResponse(BaseModel):
    items: list[AnalysisSummaryItem]
    total: int


class TrendPoint(BaseModel):
    id: UUID
    created_at: str
    label: str
    rep_count: int
    mean_knee_depth_deg: float | None = None
    mean_trunk_lean_deg: float | None = None
    smoothness_avg: float | None = None
    form_score: int | None = None
    fatigue_indicator: bool = False


class DashboardSummaryResponse(BaseModel):
    total_sessions: int
    completed_sessions: int
    total_reps: int
    avg_form_score: int | None = None
    avg_knee_depth_deg: float | None = None
    avg_trunk_lean_deg: float | None = None
    avg_smoothness_score: float | None = None
    fatigue_sessions: int = 0
    recent_trend: list[TrendPoint]


class LiveRepInput(BaseModel):
    min_knee_angle: float = Field(ge=0.0, le=180.0, allow_inf_nan=False)
    trunk_lean_at_bottom: float = Field(ge=0.0, le=120.0, allow_inf_nan=False)


class LiveSessionRequest(BaseModel):
    duration_s: float = Field(default=0.0, ge=0.0, le=7200.0, allow_inf_nan=False)
    reps: list[LiveRepInput] = Field(min_length=1, max_length=200)


def response(row, store=None, request: Request | None = None):
    payload = dict(row)
    if store is not None:
        payload['has_video'] = (store.video_dir / row['video_name']).is_file()
    payload['form_score'] = compute_session_form_score(payload.get('result'))
    if request is not None:
        secret = getattr(request.app.state, 'media_secret', None)
        if secret:
            payload['media_token'] = create_media_ticket(
                str(row['id']), secret, ttl_seconds=settings.MEDIA_TICKET_TTL_S
            )
    return AnalysisResponse(**payload)


def _check_access(
    row: dict,
    request: Request,
    *,
    allow_query_token: bool = False,
    allow_media_ticket: bool = False,
):
    """Enforce ownership if the analysis belongs to a registered user."""
    owner_id = row.get('user_id')
    if owner_id is None:
        return
    if allow_media_ticket:
        ticket = (request.query_params.get('ticket') or '').strip()
        secret = getattr(request.app.state, 'media_secret', None)
        if ticket and secret and verify_media_ticket(ticket, str(row['id']), secret):
            return
    user = get_optional_user(request, allow_query=allow_query_token)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail='Vui lòng đăng nhập để xem phiên phân tích này.',
            headers={'WWW-Authenticate': 'Bearer'},
        )
    if user['id'] != owner_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail='Bạn không có quyền truy cập phiên phân tích này.')


def _summarize_row(row: dict) -> AnalysisSummaryItem:
    res = row.get('result') or {}
    reps = res.get('reps') or []
    session_summary = res.get('session_summary') or {}
    video_info = res.get('video') or {}

    knee_vals = [r['min_knee_angle'] for r in reps if r.get('min_knee_angle') is not None]
    trunk_vals = [r['trunk_lean_at_bottom'] for r in reps if r.get('trunk_lean_at_bottom') is not None]
    smooth_vals = [
        (r.get('advanced_metrics') or {}).get('smoothness_score')
        for r in reps
        if (r.get('advanced_metrics') or {}).get('smoothness_score') is not None
    ]

    mean_knee = session_summary.get('mean_knee_depth_deg')
    if mean_knee is None and knee_vals:
        mean_knee = round(sum(knee_vals) / len(knee_vals), 1)
    mean_trunk = round(sum(trunk_vals) / len(trunk_vals), 1) if trunk_vals else None
    smooth_avg = round(sum(smooth_vals) / len(smooth_vals), 1) if smooth_vals else None

    findings_count = sum(
        1
        for rep in reps
        for rule in (rep.get('assessment') or [])
        if rule.get('status') == 'finding'
    )

    orig_name = row.get('original_filename') or video_info.get('filename')
    is_live = res.get('source') == 'live_webcam' or str(orig_name or '').lower().startswith('guong_live_')
    source_type: Literal['video', 'live'] = 'live' if is_live else 'video'
    exercise_id = str(res.get('exercise_id') or 'squat')

    return AnalysisSummaryItem(
        id=row['id'],
        status=row['status'],
        created_at=row['created_at'],
        updated_at=row['updated_at'],
        camera_view=row['camera_view'],
        exercise_id=exercise_id,
        source_type=source_type,
        original_filename=orig_name,
        outcome=res.get('outcome'),
        detected_rep_count=int(res.get('detected_rep_count') or 0),
        duration_s=video_info.get('duration_s'),
        mean_knee_depth_deg=mean_knee,
        mean_trunk_lean_deg=mean_trunk,
        knee_depth_cv_pct=session_summary.get('knee_depth_cv_pct'),
        smoothness_avg=smooth_avg,
        fatigue_indicator=bool(session_summary.get('fatigue_indicator', False)),
        findings_count=findings_count,
        form_score=compute_session_form_score(row.get('result')),
        error=row.get('error'),
    )


def check_video(path: Path, *, allow_fallback_fps: bool = False):
    capture = cv2.VideoCapture(str(path))
    try:
        if not capture.isOpened():
            raise ValueError('Video could not be opened')
        fps = capture.get(cv2.CAP_PROP_FPS)
        width = capture.get(cv2.CAP_PROP_FRAME_WIDTH)
        height = capture.get(cv2.CAP_PROP_FRAME_HEIGHT)
        if not all(math.isfinite(value) and value > 0 for value in (width, height)):
            raise ValueError('Video metadata is invalid')
        if not allow_fallback_fps and (not math.isfinite(fps) or fps <= 0):
            raise ValueError('Video metadata is invalid')
        ok, _ = capture.read()
        if not ok:
            raise ValueError('Video has no decodable frames')
    finally:
        capture.release()


def process_job(store, analysis_id: str, runner, count_mode: str = 'standard', bilateral_supplement: bool = False):
    if not store.start(analysis_id):
        return
    row = store.get(analysis_id)
    if row is None:
        return
    try:
        kwargs = {'camera_view': row['camera_view']}
        if count_mode == 'fast' or bilateral_supplement:
            config = load_squat_config()
            if count_mode == 'fast':
                config['rep_counter']['min_duration_s'] = 0.8
                config['rep_counter']['mode'] = 'fast'
            if bilateral_supplement:
                config['rep_counter']['bilateral_supplement'] = True
            kwargs['config'] = config
        if 'evidence_dir' in inspect.signature(runner).parameters:
            kwargs['evidence_dir'] = store.evidence_dir / analysis_id
        result = runner(store.video_dir / row['video_name'], **kwargs)
        store.finish(analysis_id, result)
    except Exception:
        logger.exception('Analysis %s failed', analysis_id)
        store.fail(analysis_id, 'analysis_failed')


@router.get('/exercises')
def get_exercises():
    config = load_squat_config()
    return {'exercises': [{'id': config['id'], 'name': config['name'], 'camera': config['camera']}]}


@router.get('/analyses', response_model=AnalysisListResponse)
def list_analyses(request: Request, limit: int = Query(default=50, ge=1, le=200)):
    user = require_user(request)
    rows = request.app.state.analysis_store.list_by_user(user['id'], limit=limit)
    items = [_summarize_row(row) for row in rows]
    return AnalysisListResponse(items=items, total=len(items))


@router.get('/dashboard/summary', response_model=DashboardSummaryResponse)
def get_dashboard_summary(request: Request):
    user = require_user(request)
    rows = request.app.state.analysis_store.list_all_by_user(user['id'])
    summaries = [_summarize_row(row) for row in rows]
    completed = [item for item in summaries if item.status == 'completed']

    total_reps = sum(item.detected_rep_count for item in completed)
    knee_vals = [item.mean_knee_depth_deg for item in completed if item.mean_knee_depth_deg is not None]
    trunk_vals = [item.mean_trunk_lean_deg for item in completed if item.mean_trunk_lean_deg is not None]
    smooth_vals = [item.smoothness_avg for item in completed if item.smoothness_avg is not None]
    fatigue_sessions = sum(1 for item in completed if item.fatigue_indicator)

    # Chronological order for progress chart (up to 12 most recent completed sessions)
    recent_completed = list(reversed(completed[:12]))
    trend = [
        TrendPoint(
            id=item.id,
            created_at=item.created_at,
            label=item.original_filename or f'Buổi #{idx + 1}',
            rep_count=item.detected_rep_count,
            mean_knee_depth_deg=item.mean_knee_depth_deg,
            mean_trunk_lean_deg=item.mean_trunk_lean_deg,
            smoothness_avg=item.smoothness_avg,
            form_score=item.form_score,
            fatigue_indicator=item.fatigue_indicator,
        )
        for idx, item in enumerate(recent_completed)
    ]

    return DashboardSummaryResponse(
        total_sessions=len(summaries),
        completed_sessions=len(completed),
        total_reps=total_reps,
        avg_form_score=compute_average_form_score(item.form_score for item in completed),
        avg_knee_depth_deg=round(sum(knee_vals) / len(knee_vals), 1) if knee_vals else None,
        avg_trunk_lean_deg=round(sum(trunk_vals) / len(trunk_vals), 1) if trunk_vals else None,
        avg_smoothness_score=round(sum(smooth_vals) / len(smooth_vals), 1) if smooth_vals else None,
        fatigue_sessions=fatigue_sessions,
        recent_trend=trend,
    )


@router.post('/analyses/live-session', response_model=AnalysisResponse, status_code=status.HTTP_201_CREATED)
def save_live_session(payload: LiveSessionRequest, request: Request):
    """Persist a completed browser Live Webcam workout summary (angles/reps only, no video stored)."""
    user = require_user(request)
    if not payload.reps:
        raise HTTPException(status_code=422, detail='Buổi tập cần có ít nhất 1 rep để lưu.')
    if len(payload.reps) > 200:
        raise HTTPException(status_code=422, detail='Số rep vượt quá giới hạn cho một phiên lưu.')

    reps_out = []
    for idx, rep in enumerate(payload.reps, start=1):
        knee = round(float(rep.min_knee_angle), 1)
        trunk = round(float(rep.trunk_lean_at_bottom), 1)
        reps_out.append(
            {
                'rep_id': idx,
                'start_time_s': round((idx - 1) * 3.0, 2),
                'bottom_time_s': round((idx - 1) * 3.0 + 1.5, 2),
                'end_time_s': round(idx * 3.0, 2),
                'min_knee_angle': knee,
                'trunk_lean_at_bottom': trunk,
                'quality_status': 'no_low_visibility_detected',
                'assessment': [
                    {
                        'rule_id': 'insufficient_depth',
                        'name': 'Góc gối tại đáy',
                        'status': 'finding' if knee > 100.0 else 'within_threshold',
                        'measured_value': knee,
                        'benchmark_value': 100.0,
                        'operator': '>',
                        'reason': None,
                        'evidence_frame': 0,
                    },
                    {
                        'rule_id': 'excessive_trunk_lean',
                        'name': 'Độ ngả thân tại đáy',
                        'status': 'finding' if trunk > 45.0 else 'within_threshold',
                        'measured_value': trunk,
                        'benchmark_value': 45.0,
                        'operator': '>',
                        'reason': None,
                        'evidence_frame': 0,
                    },
                ],
            }
        )

    knees = [r['min_knee_angle'] for r in reps_out]
    trunks = [r['trunk_lean_at_bottom'] for r in reps_out]
    mean_knee = round(sum(knees) / len(knees), 1)
    mean_trunk = sum(trunks) / len(trunks)
    knee_cv = None
    trunk_std = None
    trunk_drift = None
    fatigue_flag = False
    if len(reps_out) >= 2:
        knee_std = math.sqrt(sum((k - mean_knee) ** 2 for k in knees) / len(knees))
        if mean_knee > 1e-6:
            knee_cv = round((knee_std / mean_knee) * 100.0, 1)
        trunk_std = round(math.sqrt(sum((t - mean_trunk) ** 2 for t in trunks) / len(trunks)), 1)
        trunk_drift = round(trunks[-1] - trunks[0], 1)
        if len(reps_out) >= 4 and (trunk_drift >= 8.0 or (knees[-1] - knees[0]) >= 10.0):
            fatigue_flag = True

    duration_s = round(max(float(payload.duration_s or 0.0), len(reps_out) * 2.5), 1)
    result = {
        'schema_version': '1.0',
        'exercise_id': 'squat',
        'source': 'live_webcam',
        'outcome': 'reps_detected',
        'video': {
            'filename': 'Gương Live Webcam',
            'fps': 30.0,
            'duration_s': duration_s,
            'camera_view': 'side_90deg',
        },
        'pose': {'detection_rate': 1.0, 'dominant_side': 'left'},
        'coverage': {'status': 'complete', 'missing_frames': 0},
        'detected_rep_count': len(reps_out),
        'reps': reps_out,
        'session_summary': {
            'rep_count': len(reps_out),
            'available': True,
            'mean_knee_depth_deg': mean_knee,
            'knee_depth_cv_pct': knee_cv,
            'trunk_lean_std_deg': trunk_std,
            'trunk_drift_first_to_last_deg': trunk_drift,
            'fatigue_indicator': fatigue_flag,
        },
        'warnings': [],
    }

    store = request.app.state.analysis_store
    analysis_id = str(uuid4())
    row = store.create_completed(
        analysis_id,
        video_name=analysis_id + '.mp4',
        camera_view='side_90deg',
        result=result,
        user_id=user['id'],
        original_filename='Gương Live Webcam',
    )
    return response(row, store, request)


@router.post('/analyses', response_model=AnalysisResponse, status_code=status.HTTP_202_ACCEPTED)
async def create_analysis(
    request: Request,
    file: UploadFile = File(...),
    exercise_id: Literal['squat'] = Form('squat'),
    camera_view: CameraView = Form(...),
    count_mode: Literal['standard', 'fast'] = Form('standard'),
    bilateral_supplement: bool = Form(False),
):
    raw_name = Path(file.filename or '').name
    original_name = raw_name[:180] if raw_name else None
    extension = Path(file.filename or '').suffix.lower()
    if extension not in ('.mp4', '.mov', '.webm'):
        await file.close()
        raise HTTPException(status_code=415, detail='Only MP4, MOV, or WEBM videos are supported.')
    user = get_optional_user(request)
    store = request.app.state.analysis_store
    max_pending = int(getattr(request.app.state, 'max_pending_jobs', settings.MAX_PENDING_JOBS))
    if max_pending > 0 and store.count_pending_jobs() >= max_pending:
        await file.close()
        raise HTTPException(status_code=503, detail='Bộ xử lý phân tích đang đầy hàng đợi. Vui lòng thử lại sau ít phút.')
    analysis_id = str(uuid4())
    video_name = analysis_id + extension
    target = store.video_dir / video_name
    temporary = store.video_dir / (analysis_id + '.upload')
    stored = False
    owns_temporary = False
    owns_target = False
    try:
        size = 0
        with temporary.open('xb') as out:
            owns_temporary = True
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > request.app.state.max_upload_bytes:
                    raise HTTPException(status_code=413, detail='Video exceeds the upload size limit.')
                out.write(chunk)
        if size == 0:
            raise HTTPException(status_code=422, detail='Video file is empty.')
        try:
            await run_in_threadpool(check_video, temporary, allow_fallback_fps=(extension == '.webm'))
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        # Reserve our destination exclusively; never overwrite an existing video.
        with target.open('xb'):
            owns_target = True
        temporary.replace(target)
        owns_temporary = False
        store.create(
            analysis_id,
            video_name,
            camera_view,
            user_id=user['id'] if user else None,
            original_filename=original_name,
        )
        stored = True
        try:
            request.app.state.analysis_executor.submit(
                process_job, store, analysis_id, request.app.state.analysis_runner, count_mode, bilateral_supplement
            )
        except RuntimeError as exc:
            store.fail(analysis_id, 'worker_unavailable')
            raise HTTPException(status_code=503, detail='Analysis worker is unavailable.') from exc
        return response(store.get(analysis_id), store, request)
    finally:
        await file.close()
        if not stored:
            if owns_temporary:
                temporary.unlink(missing_ok=True)
            if owns_target:
                target.unlink(missing_ok=True)


@router.get('/analyses/{analysis_id}', response_model=AnalysisResponse)
def get_analysis(analysis_id: UUID, request: Request):
    store = request.app.state.analysis_store
    row = store.get(str(analysis_id))
    if row is None:
        raise HTTPException(status_code=404, detail='Analysis not found.')
    _check_access(row, request)
    return response(row, store, request)


@router.delete('/analyses/{analysis_id}', status_code=status.HTTP_204_NO_CONTENT)
def delete_analysis(analysis_id: UUID, request: Request):
    store = request.app.state.analysis_store
    row = store.get(str(analysis_id))
    if row is None:
        raise HTTPException(status_code=404, detail='Analysis not found.')
    _check_access(row, request)
    try:
        outcome = store.delete_terminal(str(analysis_id))
    except (OSError, ValueError) as exc:
        logger.exception('Could not delete analysis %s', analysis_id)
        raise HTTPException(status_code=503, detail='Could not remove analysis video; try again after closing it.') from exc
    if outcome == 'not_found':
        raise HTTPException(status_code=404, detail='Analysis not found.')
    if outcome == 'busy':
        raise HTTPException(status_code=409, detail='Analysis is still processing.')
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get('/analyses/{analysis_id}/video', response_class=FileResponse)
def get_video(analysis_id: UUID, request: Request):
    store = request.app.state.analysis_store
    row = store.get(str(analysis_id))
    if row is None:
        raise HTTPException(status_code=404, detail='Analysis not found.')
    _check_access(row, request, allow_query_token=True, allow_media_ticket=True)
    path = store.video_dir / row['video_name']
    if not path.is_file():
        raise HTTPException(status_code=404, detail='Video not found.')
    media_type = (
        'video/quicktime'
        if path.suffix == '.mov'
        else 'video/webm'
        if path.suffix == '.webm'
        else 'video/mp4'
    )
    return FileResponse(path, media_type=media_type, filename='video' + path.suffix, content_disposition_type='inline')


@router.get('/analyses/{analysis_id}/reps/{rep_id}/snapshot', response_class=FileResponse)
def get_rep_snapshot(analysis_id: UUID, rep_id: int, request: Request):
    if rep_id < 1:
        raise HTTPException(status_code=422, detail='rep_id must be positive.')
    store = request.app.state.analysis_store
    row = store.get(str(analysis_id))
    if row is None:
        raise HTTPException(status_code=404, detail='Analysis not found.')
    _check_access(row, request, allow_query_token=True, allow_media_ticket=True)
    path = store.evidence_dir / str(analysis_id) / f'rep_{rep_id:02d}.jpg'
    if not path.is_file():
        raise HTTPException(status_code=404, detail='Snapshot not found.')
    return FileResponse(path, media_type='image/jpeg', filename=f'rep_{rep_id:02d}.jpg', content_disposition_type='inline')

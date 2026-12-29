"""User authentication and profile endpoints."""
import sqlite3
import time
from typing import Literal

from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import BaseModel, Field

from app.config import settings
from app.services.analysis_store import _UNSET
from app.services.auth import hash_password, normalize_email, verify_password

router = APIRouter(prefix='/api/v1/auth', tags=['auth'])
FitnessLevel = Literal['beginner', 'intermediate', 'advanced']
TrainingGoal = Literal['technique', 'strength', 'mobility', 'hypertrophy']
UserRole = Literal['user', 'admin']


class UserPublic(BaseModel):
    id: str
    email: str
    full_name: str
    height_cm: float | None = None
    weight_kg: float | None = None
    fitness_level: FitnessLevel = 'beginner'
    training_goal: TrainingGoal = 'technique'
    injury_notes: str | None = None
    profile_completed: bool = False
    role: UserRole = 'user'
    created_at: str


class AuthResponse(BaseModel):
    access_token: str
    token_type: Literal['bearer'] = 'bearer'
    user: UserPublic


class RegisterRequest(BaseModel):
    email: str
    password: str
    full_name: str = Field(min_length=1, max_length=100)
    height_cm: float | None = Field(default=None, ge=100.0, le=250.0, allow_inf_nan=False)
    weight_kg: float | None = Field(default=None, ge=25.0, le=300.0, allow_inf_nan=False)
    fitness_level: FitnessLevel = 'beginner'
    training_goal: TrainingGoal = 'technique'
    injury_notes: str | None = Field(default=None, max_length=200)


class LoginRequest(BaseModel):
    email: str
    password: str


class UpdateProfileRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=100)
    height_cm: float | None = Field(default=None, ge=100.0, le=250.0, allow_inf_nan=False)
    weight_kg: float | None = Field(default=None, ge=25.0, le=300.0, allow_inf_nan=False)
    fitness_level: FitnessLevel | None = None
    training_goal: TrainingGoal | None = None
    injury_notes: str | None = Field(default=None, max_length=200)
    profile_completed: bool | None = None


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


def to_user_public(row: dict) -> UserPublic:
    goal = row.get('training_goal') or 'technique'
    if goal not in ('technique', 'strength', 'mobility', 'hypertrophy'):
        goal = 'technique'
    return UserPublic(
        id=row['id'],
        email=row['email'],
        full_name=row['full_name'],
        height_cm=row.get('height_cm'),
        weight_kg=row.get('weight_kg'),
        fitness_level=row.get('fitness_level') or 'beginner',
        training_goal=goal,
        injury_notes=row.get('injury_notes'),
        profile_completed=bool(row.get('profile_completed', 0)) or (row.get('role') == 'admin'),
        role=row.get('role') or 'user',
        created_at=row['created_at'],
    )


def extract_token(request: Request, *, allow_query: bool = False) -> str | None:
    auth_header = request.headers.get('authorization') or ''
    if auth_header.lower().startswith('bearer '):
        token = auth_header[7:].strip()
        if token:
            return token
    if allow_query:
        query_token = (request.query_params.get('token') or '').strip()
        if query_token:
            return query_token
    return None


def get_optional_user(request: Request, *, allow_query: bool = False) -> dict | None:
    token = extract_token(request, allow_query=allow_query)
    if not token:
        return None
    return request.app.state.analysis_store.get_user_by_session_token(token)


def require_user(request: Request) -> dict:
    user = get_optional_user(request)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail='Vui lòng đăng nhập để tiếp tục.',
            headers={'WWW-Authenticate': 'Bearer'},
        )
    return user


def require_admin(request: Request) -> dict:
    user = require_user(request)
    if (user.get('role') or 'user') != 'admin':
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail='Chỉ tài khoản quản trị viên (Admin) mới có quyền truy cập mục này.',
        )
    return user


@router.post('/register', response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, request: Request):
    try:
        email = normalize_email(payload.email)
        pw_hash = hash_password(payload.password)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    full_name = payload.full_name.strip()
    if not full_name:
        raise HTTPException(status_code=422, detail='Họ và tên không được để trống.')

    store = request.app.state.analysis_store
    if store.get_user_by_email(email) is not None:
        raise HTTPException(status_code=409, detail='Email này đã được đăng ký.')

    cleaned_notes = (payload.injury_notes or '').strip() or None
    completed = bool(payload.height_cm is not None and payload.weight_kg is not None)
    try:
        user = store.create_user(
            email=email,
            full_name=full_name,
            password_hash=pw_hash,
            height_cm=payload.height_cm,
            weight_kg=payload.weight_kg,
            fitness_level=payload.fitness_level,
            training_goal=payload.training_goal,
            injury_notes=cleaned_notes,
            profile_completed=completed,
        )
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail='Email này đã được đăng ký.') from exc

    token = store.create_session(user['id'])
    return AuthResponse(access_token=token, user=to_user_public(user))


def _check_login_rate_limit(request: Request, email: str) -> tuple[dict, str, float]:
    buckets: dict[str, list[float]] = getattr(request.app.state, 'login_failures', {})
    if len(buckets) > 1024:
        cutoff_cleanup = time.monotonic() - 60.0
        for k, timestamps in list(buckets.items()):
            fresh = [t for t in timestamps if t > cutoff_cleanup]
            if fresh:
                buckets[k] = fresh
            else:
                buckets.pop(k, None)
    client_ip = (request.client.host if request.client else None) or 'local'
    key = f'{client_ip}:{email}'
    now_mono = time.monotonic()
    recent = [t for t in buckets.get(key, []) if t > now_mono - 60.0]
    buckets[key] = recent
    if len(recent) >= int(settings.LOGIN_MAX_FAILURES_PER_MIN):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail='Quá nhiều lần đăng nhập sai. Vui lòng thử lại sau 1 phút.',
        )
    return buckets, key, now_mono


@router.post('/login', response_model=AuthResponse)
def login(payload: LoginRequest, request: Request):
    try:
        email = normalize_email(payload.email)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail='Email hoặc mật khẩu không đúng.') from exc

    buckets, rl_key, now_mono = _check_login_rate_limit(request, email)
    store = request.app.state.analysis_store
    user = store.get_user_by_email(email)
    if user is None or not verify_password(payload.password, user['password_hash']):
        buckets.setdefault(rl_key, []).append(now_mono)
        raise HTTPException(status_code=401, detail='Email hoặc mật khẩu không đúng.')

    buckets.pop(rl_key, None)
    token = store.create_session(user['id'])
    return AuthResponse(access_token=token, user=to_user_public(user))


@router.post('/logout', status_code=status.HTTP_204_NO_CONTENT)
def logout(request: Request):
    token = extract_token(request)
    if token:
        request.app.state.analysis_store.delete_session(token)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get('/me', response_model=UserPublic)
def get_me(request: Request):
    return to_user_public(require_user(request))


@router.patch('/me', response_model=UserPublic)
def update_me(payload: UpdateProfileRequest, request: Request):
    user = require_user(request)
    cleaned_name = payload.full_name.strip() if payload.full_name is not None else None
    if cleaned_name is not None and not cleaned_name:
        raise HTTPException(status_code=422, detail='Họ và tên không được để trống.')
    height_arg = payload.height_cm if 'height_cm' in payload.model_fields_set else _UNSET
    weight_arg = payload.weight_kg if 'weight_kg' in payload.model_fields_set else _UNSET
    if 'injury_notes' in payload.model_fields_set:
        notes_arg = (payload.injury_notes or '').strip() or None
    else:
        notes_arg = _UNSET
    updated = request.app.state.analysis_store.update_user_profile(
        user['id'],
        full_name=cleaned_name,
        height_cm=height_arg,
        weight_kg=weight_arg,
        fitness_level=payload.fitness_level,
        training_goal=payload.training_goal,
        injury_notes=notes_arg,
        profile_completed=payload.profile_completed,
    )
    return to_user_public(updated)


@router.post('/change-password', status_code=status.HTTP_204_NO_CONTENT)
def change_password(payload: ChangePasswordRequest, request: Request):
    user = require_user(request)
    if not verify_password(payload.current_password, user['password_hash']):
        raise HTTPException(status_code=400, detail='Mật khẩu hiện tại không đúng.')
    if payload.new_password == payload.current_password:
        raise HTTPException(status_code=400, detail='Mật khẩu mới phải khác mật khẩu hiện tại.')
    try:
        new_hash = hash_password(payload.new_password)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    store = request.app.state.analysis_store
    store.update_user_password(user['id'], new_hash)
    store.delete_other_sessions(user['id'], keep_raw_token=extract_token(request))
    return Response(status_code=status.HTTP_204_NO_CONTENT)

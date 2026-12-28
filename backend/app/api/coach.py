"""AI Biomechanics Coach Agent endpoints (summary + grounded chat per analysis)."""
import asyncio
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, Request, status
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from app.api.analyses import _check_access
from app.api.auth import get_optional_user
from app.core.coach_kb import build_context_quick_prompts
from app.services.coach_agent import build_structured_brief, generate_coach_reply

router = APIRouter(prefix='/api/v1/analyses', tags=['coach'])
_summary_locks: dict[str, asyncio.Lock] = {}


def _lock_for(analysis_id: str) -> asyncio.Lock:
    if len(_summary_locks) > 512:
        for key, existing_lock in list(_summary_locks.items()):
            if key != analysis_id and not existing_lock.locked():
                _summary_locks.pop(key, None)
    lock = _summary_locks.get(analysis_id)
    if lock is None:
        lock = asyncio.Lock()
        _summary_locks[analysis_id] = lock
    return lock


class ToolTraceItem(BaseModel):
    tool: str
    args: dict[str, Any] = {}
    summary: str


class ChatMessageResponse(BaseModel):
    id: str
    analysis_id: str
    role: Literal['user', 'assistant']
    content: str
    provider: str
    created_at: str
    tool_trace: list[ToolTraceItem] = []


class CitedRep(BaseModel):
    rep_id: int
    bottom_time_s: float
    label: str


class PriorityFix(BaseModel):
    title: str
    detail: str
    cited_reps: list[CitedRep] = []


class RecommendedDrill(BaseModel):
    id: str
    name: str
    prescription: str
    how_to: str
    rationale: str
    citation: str


class CoachBrief(BaseModel):
    verdict_tone: Literal['positive', 'caution', 'neutral']
    headline: str
    good_points: list[str]
    priority_fix: PriorityFix
    recommended_drill: RecommendedDrill
    confidence_note: str | None = None


class CoachMessagesResponse(BaseModel):
    messages: list[ChatMessageResponse]
    quick_prompts: list[str]
    brief: CoachBrief


class CoachChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=1200)


class CoachReplyResponse(BaseModel):
    user_message: ChatMessageResponse | None = None
    assistant_message: ChatMessageResponse
    quick_prompts: list[str]
    brief: CoachBrief


def _get_completed_row(analysis_id: UUID, request: Request) -> tuple[dict, dict | None]:
    store = request.app.state.analysis_store
    row = store.get(str(analysis_id))
    if row is None:
        raise HTTPException(status_code=404, detail='Analysis not found.')
    _check_access(row, request)
    if row['status'] != 'completed' or not row.get('result'):
        raise HTTPException(status_code=409, detail='Phiên phân tích chưa hoàn tất để trò chuyện với HLV AI.')
    user = get_optional_user(request)
    return row, user


@router.get('/{analysis_id}/coach/messages', response_model=CoachMessagesResponse)
def get_coach_messages(analysis_id: UUID, request: Request):
    row, _ = _get_completed_row(analysis_id, request)
    msgs = request.app.state.analysis_store.list_chat_messages(row['id'])
    return CoachMessagesResponse(
        messages=[ChatMessageResponse(**m) for m in msgs],
        quick_prompts=build_context_quick_prompts(row['result']),
        brief=CoachBrief(**build_structured_brief(row['result'])),
    )


@router.post('/{analysis_id}/coach/summary', response_model=CoachReplyResponse)
async def create_coach_summary(
    analysis_id: UUID,
    request: Request,
    force: bool = Query(default=False),
):
    row, user = _get_completed_row(analysis_id, request)
    store = request.app.state.analysis_store
    prompts = build_context_quick_prompts(row['result'])
    brief = CoachBrief(**build_structured_brief(row['result']))

    async with _lock_for(row['id']):
        existing = store.list_chat_messages(row['id'])
        if not force and existing and existing[0]['role'] == 'assistant':
            return CoachReplyResponse(
                user_message=None,
                assistant_message=ChatMessageResponse(**existing[0]),
                quick_prompts=prompts,
                brief=brief,
            )

        prompt = (
            "Hãy gọi công cụ kiểm tra tổng quan buổi tập và truy xuất kho tri thức sinh cơ học (search_biomechanics_kb) "
            "nếu có lỗi kỹ thuật, sau đó tóm tắt buổi tập Squat này thật dễ hiểu theo cấu trúc 3 phần: "
            "Điểm làm tốt, 1 điểm ưu tiên sửa nhất, và Gợi ý buổi tới."
        )
        trace_items: list[dict[str, Any]] = []
        reply_text, provider = await run_in_threadpool(
            generate_coach_reply,
            result=row['result'],
            user=user,
            history=[],
            user_message=prompt,
            store=store,
            current_analysis_id=row['id'],
            tool_trace_out=trace_items,
        )
        if force:
            store.delete_chat_messages(row['id'])
        saved = store.add_chat_message(
            analysis_id=row['id'],
            role='assistant',
            content=reply_text,
            provider=provider,
            user_id=user['id'] if user else None,
            tool_trace=trace_items,
        )
        return CoachReplyResponse(
            user_message=None,
            assistant_message=ChatMessageResponse(**saved),
            quick_prompts=prompts,
            brief=brief,
        )


@router.post('/{analysis_id}/coach/chat', response_model=CoachReplyResponse, status_code=status.HTTP_201_CREATED)
async def chat_with_coach(analysis_id: UUID, payload: CoachChatRequest, request: Request):
    row, user = _get_completed_row(analysis_id, request)
    text = payload.message.strip()
    if not text:
        raise HTTPException(status_code=422, detail='Nội dung câu hỏi không được để trống.')

    store = request.app.state.analysis_store
    history = store.list_chat_messages(row['id'])
    trace_items: list[dict[str, Any]] = []
    reply_text, provider = await run_in_threadpool(
        generate_coach_reply,
        result=row['result'],
        user=user,
        history=history,
        user_message=text,
        store=store,
        current_analysis_id=row['id'],
        tool_trace_out=trace_items,
    )
    user_msg = store.add_chat_message(
        analysis_id=row['id'],
        role='user',
        content=text,
        provider='user',
        user_id=user['id'] if user else None,
    )
    assistant_msg = store.add_chat_message(
        analysis_id=row['id'],
        role='assistant',
        content=reply_text,
        provider=provider,
        user_id=user['id'] if user else None,
        tool_trace=trace_items,
    )
    return CoachReplyResponse(
        user_message=ChatMessageResponse(**user_msg),
        assistant_message=ChatMessageResponse(**assistant_msg),
        quick_prompts=build_context_quick_prompts(row['result']),
        brief=CoachBrief(**build_structured_brief(row['result'])),
    )

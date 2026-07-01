"""
chat.py — POST /api/chat

Dynamic conversational agent pipeline.
All actual pipeline streaming handlers are extracted to chat_handlers.py.
"""

import os
from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from app.models.schemas import ChatRequest
from app.session_store import ensure_session, add_message
from app.utils.logger import get_logger
from app.routes.chat_handlers import (
    CHOICE_PREFIX,
    _handle_choice,
    _handle_slash_search,
    _handle_slash_code,
    _handle_slash_summarize,
    _handle_slash_draft,
    _handle_assignment_start,
    _handle_qa,
    _detect_export_format,
    _is_quick_qa,
)

logger = get_logger(__name__)

router = APIRouter(tags=["chat"])
_MODEL = os.getenv("GROQ_MODEL", "qwen/qwen3-32b")


@router.post("/chat")
async def chat(req: ChatRequest):
    logger.info(f"POST /api/chat received query: '{req.message[:100]}...' for session: {req.session_id}")
    session = ensure_session(req.session_id)
    uploads = session.get("uploads", [])

    # Resolve settings
    model_name = req.model or _MODEL
    mem_limit = req.memory_limit or 8
    mem_trunc = req.memory_truncate or 900
    search_lim = req.search_limit or 4
    search_on = req.search_enabled if req.search_enabled is not None else True

    # ── Choice continuation ────────────────────────────────────────────────
    if req.message.startswith(CHOICE_PREFIX):
        logger.info(f"Handling choice prefix route call for session: {req.session_id}")
        return StreamingResponse(
            _handle_choice(req, session, uploads, model_name, search_lim, search_on),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    # ── Slash Commands ──────────────────────────────────────────────────────
    if req.message.startswith("/"):
        parts = req.message.split(maxsplit=1)
        command = parts[0].lower()
        args = parts[1] if len(parts) > 1 else ""

        add_message(req.session_id, "user", req.message)
        logger.info(f"Received slash command: {command} in session: {req.session_id}")
        
        if command == "/web-search":
            return StreamingResponse(
                _handle_slash_search(req, session, uploads, model_name, search_lim, args),
                media_type="text/event-stream",
                headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
            )
        elif command == "/draft":
            return StreamingResponse(
                _handle_slash_draft(req, session, uploads, model_name, search_lim, search_on, args),
                media_type="text/event-stream",
                headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
            )
        elif command == "/code":
            return StreamingResponse(
                _handle_slash_code(req, session, uploads, model_name, mem_limit, mem_trunc, search_lim, search_on, args),
                media_type="text/event-stream",
                headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
            )
        elif command == "/summarize":
            return StreamingResponse(
                _handle_slash_summarize(req, session, uploads, model_name, args),
                media_type="text/event-stream",
                headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
            )

    # ── New conversation turn ──────────────────────────────────────────────
    add_message(req.session_id, "user", req.message)

    # Quick conversational Q&A (no deliverable requested)
    if _is_quick_qa(req.message):
        logger.info(f"Routing to QA handler for session: {req.session_id}")
        return StreamingResponse(
            _handle_qa(req, session, uploads, model_name, mem_limit, mem_trunc, search_lim, search_on),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    # Pre-detect format if requested
    detected_format = _detect_export_format(req.message)

    # Start the interactive assignment pipeline
    logger.info(f"Routing to interactive assignment pipeline for session: {req.session_id}")
    return StreamingResponse(
        _handle_assignment_start(req, session, uploads, model_name, search_lim, search_on, detected_format),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )

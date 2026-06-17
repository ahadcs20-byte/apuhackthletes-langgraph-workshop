"""
sessions.py - session registry endpoints.
"""
from fastapi import APIRouter
from pydantic import BaseModel

from app.session_store import (
    create_session as store_create_session,
    ensure_session,
    list_sessions as store_list_sessions,
    update_session as store_update_session,
)

router = APIRouter(tags=["sessions"])


def public_session(session: dict) -> dict:
    return {
        **session,
        "uploads": [
            {
                "filename": upload.get("filename", ""),
                "path": upload.get("path", ""),
                "summary": upload.get("summary", ""),
            }
            for upload in session.get("uploads", [])
        ],
    }


class SessionOut(BaseModel):
    session_id: str
    label: str
    created_at: str
    updated_at: str = ""
    has_doc: bool = False
    has_pptx: bool = False
    uploads: list[dict] = []
    messages: list[dict] = []
    outline: str = ""
    review: str = ""


@router.post("/sessions", response_model=SessionOut)
async def create_session(label: str = "New Session"):
    return public_session(store_create_session(label=label))


@router.get("/sessions", response_model=list[SessionOut])
async def list_sessions():
    return [public_session(session) for session in store_list_sessions()]


@router.get("/sessions/{session_id}", response_model=SessionOut)
async def get_session(session_id: str):
    return public_session(ensure_session(session_id))


@router.patch("/sessions/{session_id}", response_model=SessionOut)
async def update_session(
    session_id: str,
    label: str | None = None,
    has_doc: bool | None = None,
    has_pptx: bool | None = None,
):
    session = store_update_session(
        session_id,
        label=label,
        has_doc=has_doc,
        has_pptx=has_pptx,
    )
    return public_session(session)

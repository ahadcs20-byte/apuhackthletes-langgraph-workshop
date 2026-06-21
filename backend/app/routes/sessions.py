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
                "text": upload.get("text", ""),
                "summary": upload.get("summary", ""),
                "created_at": upload.get("created_at", ""),
            }
            for upload in session.get("uploads", [])
        ],
        "memories": session.get("memories", []),
    }


class SessionOut(BaseModel):
    session_id: str
    label: str
    created_at: str
    updated_at: str = ""
    has_doc: bool = False
    has_pptx: bool = False
    parent_session_id: str | None = None
    uploads: list[dict] = []
    messages: list[dict] = []
    memories: list[dict] = []
    outline: str = ""
    review: str = ""

class MemoryCreate(BaseModel):
    content: str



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


@router.delete("/sessions/{session_id}")
async def delete_session(session_id: str):
    from app.session_store import delete_session as store_delete_session
    store_delete_session(session_id)
    return {"status": "success"}

@router.post("/sessions/{session_id}/branch", response_model=SessionOut)
async def branch_session(session_id: str, label: str = "Branched Session"):
    from app.session_store import branch_session as store_branch_session
    return public_session(store_branch_session(session_id, label))

@router.post("/sessions/{session_id}/memories")
async def add_memory(session_id: str, data: MemoryCreate):
    from app.session_store import add_memory as store_add_memory
    return store_add_memory(session_id, data.content)

@router.delete("/sessions/{session_id}/memories/{memory_id}")
async def delete_memory(session_id: str, memory_id: int):
    from app.session_store import delete_memory as store_delete_memory
    store_delete_memory(session_id, memory_id)
    return {"status": "success"}

import os
import json
import re
from groq import Groq
from fastapi import HTTPException

_client = Groq(api_key=os.getenv("GROQ_API_KEY", ""))

def clean_json_response(text: str) -> str:
    cleaned = re.sub(r"<think>.*?</think>", "", text, flags=re.IGNORECASE | re.DOTALL).strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE).strip()
    cleaned = re.sub(r"\s*```$", "", cleaned).strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start >= 0 and end >= start:
        return cleaned[start:end + 1]
    return cleaned

@router.get("/sessions/{session_id}/mindmap")
async def get_mindmap(session_id: str, refresh: bool = False):
    session = ensure_session(session_id)
    
    cached = session.get("mindmap_json", "{}")
    if not refresh and cached and cached != "{}" and cached != '{"nodes": [], "edges": []}':
        try:
            return json.loads(cached)
        except Exception:
            pass

    outline = session.get("outline", "")
    memories = "\n".join([m.get("content", "") for m in session.get("memories", [])])
    
    if not outline and not memories:
        return {"nodes": [], "edges": []}
        
    prompt = f"""You are a data visualization assistant.
Generate a mind map from the following Outline and Memories.
Extract key concepts as nodes, and relationships as edges.
Outline:
{outline}

Memories:
{memories}

Return ONLY valid JSON in this exact format:
{{
  "nodes": [
    {{"id": "node_id", "label": "Concept Name"}}
  ],
  "edges": [
    {{"source": "node_id_1", "target": "node_id_2"}}
  ]
}}
Do NOT use markdown code blocks, just raw JSON."""

    try:
        resp = _client.chat.completions.create(
            model=os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile"),
            messages=[{"role": "user", "content": prompt}],
            response_format={"type": "json_object"},
            temperature=0.2,
            max_tokens=1200,
        )
        data = json.loads(clean_json_response(resp.choices[0].message.content or "{}"))
        from app.session_store import update_session
        update_session(session_id, mindmap_json=json.dumps(data))
        return data
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


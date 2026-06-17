"""
chat.py — POST /api/chat
Accepts a user message, runs each LangGraph node individually, and streams
stage events + node messages back to the client via Server-Sent Events (SSE).

SSE protocol used by the frontend:
  data: [STAGE:<name>]          — a new pipeline stage has started
  data: <text>                  — a message chunk from the current node
  data: [DONE] <json>           — pipeline complete; JSON has has_doc/has_pptx/outline/review
"""
import asyncio
import json
import os
import re
from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from groq import Groq
from app.models.schemas import ChatRequest
from app.agent.state import AgentState
from app.session_store import add_message, ensure_session, update_session
from app.services.web_search import search_web

# Import each node's run function directly for per-node streaming
from app.agent.nodes import intake, research, structure, draft, review
from app.agent.nodes import export as export_node

router = APIRouter(tags=["chat"])
_client = Groq(api_key=os.getenv("GROQ_API_KEY", ""))
_MODEL = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")

# Pipeline: ordered list of (stage_name, node_run_fn)
PIPELINE = [
    ("intake",    intake.run),
    ("research",  research.run),
    ("structure", structure.run),
    ("draft",     draft.run),
    ("review",    review.run),
    ("export",    export_node.run),
]


def _is_provider_error(text: str) -> bool:
    lowered = text.lower()
    return (
        "groq error:" in lowered
        or "connection error" in lowered
        or "model_decommissioned" in lowered
        or "generation error:" in lowered
        or "could not complete:" in lowered
    )


def _sse_data(text: str) -> str:
    lines = str(text).splitlines() or [""]
    return "".join(f"data: {line}\n" for line in lines) + "\n"


def _wants_deliverable(message: str) -> bool:
    lowered = message.lower()
    deliverable_terms = [
        "generate", "create", "draft", "write the report", "make a report",
        "make slides", "slide deck", "powerpoint", "ppt", "docx", "export",
        "produce deliverable", "full assignment", "final answer",
    ]
    question_terms = ["what", "why", "how", "explain", "tell me", "can you tell", "?"]
    if any(term in lowered for term in deliverable_terms):
        return True
    if any(term in lowered for term in question_terms):
        return False
    return len(lowered.split()) > 80


def _keywords(text: str) -> set[str]:
    words = re.findall(r"[a-zA-Z][a-zA-Z0-9_-]{2,}", text.lower())
    stop = {
        "the", "and", "for", "you", "that", "this", "with", "from", "what",
        "need", "tell", "about", "can", "how", "why", "assignment", "part",
    }
    return {word for word in words if word not in stop}


def _chunks(text: str, size: int = 1200, overlap: int = 150) -> list[str]:
    clean = "\n".join(line.strip() for line in text.splitlines() if line.strip())
    if not clean:
        return []
    result = []
    start = 0
    while start < len(clean):
        result.append(clean[start:start + size])
        start += size - overlap
    return result


def _relevant_upload_context(message: str, uploads: list[dict], max_chunks: int = 5) -> str:
    keys = _keywords(message)
    scored: list[tuple[int, str, str]] = []
    for upload in uploads:
        filename = upload.get("filename", "uploaded file")
        text = upload.get("text", upload.get("summary", ""))
        for chunk in _chunks(text):
            chunk_words = _keywords(chunk)
            score = len(keys & chunk_words)
            if score or not scored:
                scored.append((score, filename, chunk))
    scored.sort(key=lambda item: item[0], reverse=True)
    selected = scored[:max_chunks]
    return "\n\n".join(
        f"[{filename}]\n{chunk}"
        for _, filename, chunk in selected
    )


def _recent_memory(messages: list[dict], limit: int = 8) -> str:
    recent = messages[-limit:]
    return "\n".join(
        f"{message.get('role', 'user')}: {message.get('content', '')[:900]}"
        for message in recent
    )


def _should_search_web(message: str) -> bool:
    lowered = message.lower()
    triggers = [
        "what is", "what are", "explain", "example", "definition", "best practice",
        "how to", "why", "empathize", "design thinking", "ux principle",
    ]
    return any(trigger in lowered for trigger in triggers)


def _answer_question(req: ChatRequest, session: dict) -> str:
    upload_context = _relevant_upload_context(req.message, session.get("uploads", []))
    memory = _recent_memory(session.get("messages", []))
    web_results = search_web(f"{req.message} UX design thinking academic", limit=4) if _should_search_web(req.message) else []
    web_context = "\n".join(
        f"- {result['title']}: {result['url']}"
        for result in web_results
    )

    system = """You are a reactive assignment helper.
Answer the user's question directly. Do not generate a full report, outline,
DOCX, or slides unless the user explicitly asks for a deliverable.
Use the uploaded assignment context first, then recent memory, then web links.
If web links are provided, include a short Sources section with markdown links.
Relate concepts back to the uploaded assignment and give concrete next actions."""
    user = (
        f"User question:\n{req.message}\n\n"
        f"Relevant uploaded assignment snippets:\n{upload_context or 'No uploaded text available.'}\n\n"
        f"Recent session memory:\n{memory or 'No previous memory.'}\n\n"
        f"Web results:\n{web_context or 'No live web results available.'}"
    )
    response = _client.chat.completions.create(
        model=_MODEL,
        messages=[
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        temperature=0.35,
        max_tokens=1100,
    )
    return response.choices[0].message.content or ""


@router.post("/chat")
async def chat(req: ChatRequest):
    """
    Stream agent responses as SSE.
    Each node emits [STAGE:<name>] before running, then its messages after.
    """
    session = ensure_session(req.session_id)
    uploads = session.get("uploads", [])
    add_message(req.session_id, "user", req.message)

    if not _wants_deliverable(req.message):
        async def answer_stream():
            yield "data: [STAGE:answer]\n\n"
            try:
                answer = _answer_question(req, session)
            except Exception as e:
                answer = f"AI provider call failed while answering: {e}"
            add_message(req.session_id, "assistant", answer)
            yield _sse_data(answer)
            done = {
                "has_doc": session.get("has_doc", False),
                "has_pptx": session.get("has_pptx", False),
                "outline": "",
                "review": "",
                "mode": "answer",
            }
            yield f"data: [DONE] {json.dumps(done)}\n\n"

        return StreamingResponse(
            answer_stream(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "X-Accel-Buffering": "no",
            },
        )

    state: AgentState = {
        "session_id":     req.session_id,
        "user_message":   req.message,
        "uploaded_files": [upload.get("path", "") for upload in uploads],
        "file_texts":     [upload.get("text", upload.get("summary", "")) for upload in uploads],
        "brief":          "",
        "rubric":         "",
        "themes":         [],
        "outline":        "",
        "draft_text":     "",
        "review_notes":   "",
        "docx_path":      "",
        "pptx_path":      "",
        "next_node":      "intake",
        "messages":       [],
    }

    async def event_stream():
        nonlocal state
        loop = asyncio.get_event_loop()
        assistant_parts: list[str] = []

        for stage_name, node_fn in PIPELINE:
            # Announce the stage starting
            yield f"data: [STAGE:{stage_name}]\n\n"
            await asyncio.sleep(0.02)

            try:
                # Run the (synchronous) node in a thread pool so we don't block the event loop
                updates = await loop.run_in_executor(None, node_fn, state)
            except Exception as e:
                yield f"data: ⚠️ {stage_name} failed: {e}\n\n"
                updates = {}

            # Merge updates into running state
            state = {**state, **updates}

            # Stream node messages one by one
            for msg in updates.get("messages", []):
                if _is_provider_error(msg):
                    error_msg = (
                        "AI provider call failed. Please check GROQ_API_KEY, "
                        "GROQ_MODEL, and backend network access before trusting this run."
                    )
                    add_message(req.session_id, "assistant", error_msg)
                    yield _sse_data(error_msg)
                    return
                assistant_parts.append(msg)
                yield _sse_data(msg)
                await asyncio.sleep(0.05)

            # Handle routing decision after review
            if stage_name == "review":
                next_node = state.get("next_node", "export")
                if next_node != "export":
                    # For now always continue to export — revision loop is future work
                    pass

        # Send final DONE event with metadata
        summary = {
            "has_doc":  bool(state.get("docx_path")),
            "has_pptx": bool(state.get("pptx_path")),
            "outline":  state.get("outline", ""),
            "review":   state.get("review_notes", ""),
        }
        update_session(
            req.session_id,
            has_doc=summary["has_doc"],
            has_pptx=summary["has_pptx"],
            outline=summary["outline"],
            review=summary["review"],
        )
        final_parts = assistant_parts + [
            part
            for part in [
                f"Outline:\n{summary['outline']}" if summary["outline"] else "",
                f"Review:\n{summary['review']}" if summary["review"] else "",
            ]
            if part
        ]
        if final_parts:
            add_message(req.session_id, "assistant", "\n\n".join(final_parts))
        yield f"data: [DONE] {json.dumps(summary)}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )

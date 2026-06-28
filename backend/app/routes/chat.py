"""
chat.py — POST /api/chat

Dynamic conversational agent pipeline.

SSE events emitted:
  data: [STAGE:<name>]            — pipeline stage starting
  data: <text>                    — streamed content chunk
  data: [CHOICE] <json>           — agent presents dynamic choice buttons to the user
  data: [DONE] <json>             — pipeline complete / awaiting choice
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
from app.session_store import (
    add_message,
    add_memory,
    ensure_session,
    update_session,
    save_workflow_state,
    load_workflow_state,
    clear_workflow_state,
)
from app.services.web_search import search_web
from app.agent.nodes import intake, research, structure, draft, review
from app.agent.nodes import export as export_node

router = APIRouter(tags=["chat"])
_client = Groq(api_key=os.getenv("GROQ_API_KEY", ""))
_MODEL = os.getenv("GROQ_MODEL", "qwen/qwen3-32b")

# ── Prefix the frontend sends when user clicks a choice button ──
CHOICE_PREFIX = "__choice__:"


def _sse(text: str) -> str:
    # Safely JSON encode the chunk so the frontend can receive newlines natively
    return f"data: {json.dumps(text)}\n\n"


def _sse_choice(choice: dict) -> str:
    return f"data: [CHOICE] {json.dumps(choice)}\n\n"


def _sse_done(payload: dict) -> str:
    return f"data: [DONE] {json.dumps(payload)}\n\n"


def _sse_action(action_id: str, name: str, status: str, detail: str) -> str:
    return f"data: [ACTION] {json.dumps({'id': action_id, 'name': name, 'status': status, 'detail': detail})}\n\n"


def _is_provider_error(text: str) -> bool:
    lowered = text.lower()
    return any(
        term in lowered
        for term in ("groq error:", "connection error", "model_decommissioned", "generation error:", "could not complete:")
    )


def _clean_json_response(text: str) -> str:
    cleaned = re.sub(r"<think>.*?</think>", "", text, flags=re.IGNORECASE | re.DOTALL).strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE).strip()
    cleaned = re.sub(r"\s*```$", "", cleaned).strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start >= 0 and end >= start:
        return cleaned[start:end + 1]
    return cleaned


def _consume_visible_delta(delta: str, state: dict) -> tuple[str, list[tuple[str, str]]]:
    """Strip provider <think> blocks and emit safe reasoning status events."""
    state["buffer"] = state.get("buffer", "") + delta
    visible: list[str] = []
    events: list[tuple[str, str]] = []

    while state.get("buffer"):
        buffer = state["buffer"]
        if state.get("in_think"):
            end = buffer.lower().find("</think>")
            if end == -1:
                state["buffer"] = ""
                return "".join(visible), events
            state["in_think"] = False
            state["buffer"] = buffer[end + len("</think>"):]
            events.append(("complete", "Reasoning complete."))
            continue

        start = buffer.lower().find("<think>")
        if start == -1:
            visible.append(buffer)
            state["buffer"] = ""
            return "".join(visible), events

        visible.append(buffer[:start])
        state["in_think"] = True
        state["buffer"] = buffer[start + len("<think>"):]
        events.append(("running", "Model is reasoning..."))

    return "".join(visible), events


# ── Utility: retrieve relevant upload context ────────────────────────────────

def _keywords(text: str) -> set[str]:
    words = re.findall(r"[a-zA-Z][a-zA-Z0-9_-]{2,}", text.lower())
    stop = {"the", "and", "for", "you", "that", "this", "with", "from", "what", "need",
            "tell", "about", "can", "how", "why", "assignment", "part"}
    return {w for w in words if w not in stop}


def _chunks(text: str, size: int = 1200, overlap: int = 150) -> list[str]:
    clean = "\n".join(line.strip() for line in text.splitlines() if line.strip())
    if not clean:
        return []
    result, start = [], 0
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
        for idx, chunk in enumerate(_chunks(text)):
            chunk_words = _keywords(chunk)
            score = len(keys & chunk_words)
            if score or idx == 0:
                scored.append((score, filename, chunk))
    scored.sort(key=lambda x: x[0], reverse=True)
    return "\n\n".join(f"[{fn}]\n{chunk}" for _, fn, chunk in scored[:max_chunks])


def _recent_memory(messages: list[dict], limit: int = 8, truncate: int = 900) -> str:
    return "\n".join(
        f"{m.get('role', 'user')}: {m.get('content', '')[:truncate]}"
        for m in messages[-limit:]
    )


async def _extract_and_save_memories(
    session_id: str,
    user_message: str,
    assistant_text: str,
    model: str,
) -> None:
    """Extract durable user facts/preferences from a completed turn."""
    if not assistant_text.strip() or _is_provider_error(assistant_text):
        return

    session = ensure_session(session_id)
    existing = [m.get("content", "").strip().lower() for m in session.get("memories", [])]
    prompt = (
        "Extract only durable memories worth saving for future academic-assistant chats.\n"
        "Good memories: user preferences, stable assignment/project facts, constraints, recurring goals.\n"
        "Bad memories: transient requests, one-off draft text, generic facts, citations, or anything uncertain.\n"
        "Return ONLY JSON in this format: {\"memories\":[\"memory 1\",\"memory 2\"]}.\n"
        "Use at most 3 memories. Return an empty list if there is nothing durable.\n\n"
        f"User message:\n{user_message[:1200]}\n\n"
        f"Assistant response:\n{assistant_text[:1600]}\n\n"
        f"Existing memories:\n" + "\n".join(f"- {m}" for m in existing[:20])
    )
    try:
        resp = await _groq_complete_async(
            [{"role": "user", "content": prompt}],
            model=model,
            max_tokens=450,
            temperature=0.1,
        )
        raw = _clean_json_response(resp.choices[0].message.content or "{}")
        data = json.loads(raw)
        memories = data.get("memories", [])
    except Exception:
        return

    for memory in memories:
        content = str(memory).strip()
        if not content or len(content) < 12 or len(content) > 240:
            continue
        normalized = content.lower()
        if any(normalized == item or normalized in item or item in normalized for item in existing):
            continue
        try:
            add_memory(session_id, content)
            existing.append(normalized)
        except Exception:
            continue


def _schedule_memory_extraction(
    session_id: str,
    user_message: str,
    assistant_text: str,
    model: str,
) -> None:
    try:
        asyncio.create_task(_extract_and_save_memories(session_id, user_message, assistant_text, model))
    except RuntimeError:
        pass


# ── LLM helpers ──────────────────────────────────────────────────────────────

def _groq_complete(messages: list[dict], model: str, max_tokens: int = 1000,
                   temperature: float = 0.35, stream: bool = False):
    return _client.chat.completions.create(
        model=model,
        messages=messages,
        temperature=temperature,
        max_tokens=max_tokens,
        stream=stream,
    )


async def _groq_complete_async(messages, model, max_tokens=1000, temperature=0.35, stream=False):
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(
        None,
        lambda: _groq_complete(messages, model, max_tokens=max_tokens,
                               temperature=temperature, stream=stream),
    )


# ── Dynamic choice generation ────────────────────────────────────────────────

_CHOICE_GEN_SYSTEM = """You are an intelligent academic assignment assistant workflow orchestrator.
Given a quick draft of the user's assignment, decide what the SINGLE MOST VALUABLE next step to offer the user is.
Analyse the brief, draft quality, and context to make your decision dynamically.

Return ONLY valid JSON (no markdown, no code blocks) with this structure:
{
  "id": "<choice_id>",
  "question": "<friendly natural question to ask the user>",
  "options": [
    {"value": "<val1>", "label": "<emoji + short label>"},
    {"value": "<val2>", "label": "<emoji + short label>"}
  ]
}

Possible choice IDs — pick the MOST relevant one given the context:
- "search_web": user needs more factual/research depth (good for essays, research reports, analytical tasks)
- "output_depth": user needs to decide how comprehensive the output should be (good for long assignments)
- "export_format": the draft looks good and the next obvious step is to pick export format
- "add_citations": assignment mentions referencing/citations but none are included yet

If the draft already looks thorough and research-backed, jump straight to "export_format".
If the assignment is clearly research-heavy and no uploads were provided, ask "search_web".
If the assignment is long/complex, ask "output_depth" first.
Keep questions concise, friendly, and contextual to the specific assignment."""


async def _generate_dynamic_choice(brief: str, draft_preview: str, has_uploads: bool,
                                   has_search_results: bool, model: str) -> dict:
    """Ask the LLM to dynamically decide the best next question for the user."""
    user_content = (
        f"Assignment brief:\n{brief[:800]}\n\n"
        f"Quick draft generated (first 600 chars):\n{draft_preview[:600]}\n\n"
        f"Has uploaded files: {has_uploads}\n"
        f"Has web search results: {has_search_results}"
    )
    try:
        resp = await _groq_complete_async(
            [
                {"role": "system", "content": _CHOICE_GEN_SYSTEM},
                {"role": "user", "content": user_content},
            ],
            model=model,
            max_tokens=300,
            temperature=0.3,
        )
        raw = resp.choices[0].message.content or ""
        return json.loads(raw)
    except Exception:
        # Fallback to a sensible default
        return {
            "id": "export_format",
            "question": "The draft is ready! Which format would you like for your deliverable?",
            "options": [
                {"value": "doc", "label": "📄 Word Document"},
                {"value": "slides", "label": "📊 Slides"},
                {"value": "both", "label": "📦 Both"},
            ],
        }


async def _generate_post_search_choice(brief: str, search_summary: str, model: str) -> dict:
    """After search, decide what to ask next."""
    user_content = (
        f"Assignment brief:\n{brief[:600]}\n\n"
        f"Web research summary:\n{search_summary[:400]}\n\n"
        "The web search is done. Decide the most valuable next question to ask."
    )
    try:
        resp = await _groq_complete_async(
            [
                {"role": "system", "content": _CHOICE_GEN_SYSTEM},
                {"role": "user", "content": user_content},
            ],
            model=model,
            max_tokens=300,
            temperature=0.3,
        )
        return json.loads(resp.choices[0].message.content or "{}")
    except Exception:
        return {
            "id": "output_depth",
            "question": "Research gathered! How comprehensive should the final output be?",
            "options": [
                {"value": "draft", "label": "📝 Quick Draft"},
                {"value": "full", "label": "📄 Full Script"},
                {"value": "complete", "label": "🚀 Complete Assignment"},
            ],
        }


# ── Main endpoint ────────────────────────────────────────────────────────────

@router.post("/chat")
async def chat(req: ChatRequest):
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
        return StreamingResponse(
            _handle_qa(req, session, uploads, model_name, mem_limit, mem_trunc, search_lim, search_on),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    # Start the interactive assignment pipeline
    return StreamingResponse(
        _handle_assignment_start(req, session, uploads, model_name, search_lim, search_on),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


# ── Pipeline handlers ─────────────────────────────────────────────────────────

def _is_deliverable_request(message: str) -> bool:
    """Returns True if the message is clearly asking to generate a document/deliverable."""
    lowered = message.lower().strip()
    deliverable_keywords = {
        "gen doc", "generate doc", "make doc", "create doc", "write doc",
        "gen slide", "generate slide", "make slide", "create slide",
        "gen ppt", "generate ppt", "make ppt", "create ppt",
        "gen report", "generate report", "make report", "create report",
        "gen assignment", "generate assignment", "write assignment",
        "gen essay", "generate essay", "write essay",
        "gen deliverable", "make deliverable", "create deliverable",
        "export doc", "export slide", "export ppt", "export report",
        "gen document", "generate document", "make document", "create document",
        "write document", "produce document", "draft document",
        "produce report", "draft report", "produce assignment",
    }
    if any(lowered == kw or lowered.startswith(kw) for kw in deliverable_keywords):
        return True
    # Also catch patterns like "generate a doc for me", "can you make a document"
    doc_nouns = {"doc", "document", "report", "assignment", "essay", "paper",
                 "slide", "slides", "ppt", "pptx", "presentation", "deliverable"}
    action_verbs = {"gen", "generate", "make", "create", "write", "produce",
                    "draft", "build", "export", "output"}
    words = set(lowered.split())
    if words & action_verbs and words & doc_nouns:
        return True
    return False


def _is_quick_qa(message: str) -> bool:
    lowered = message.lower().strip()
    # Never misclassify deliverable requests as Q&A
    if _is_deliverable_request(message):
        return False
    if len(lowered.split()) < 4:
        return True
    if lowered in {"hello", "hi", "hey", "help", "thanks", "thank you"}:
        return True
    question_starters = {"what", "why", "how", "who", "where", "when", "which", "explain",
                         "tell me", "can you", "could you", "is it", "are there"}
    if any(lowered.startswith(qs) for qs in question_starters) or "?" in lowered:
        if len(lowered.split()) < 40:  # short question → Q&A
            return True
    return False


async def _handle_qa(req, session, uploads, model_name, mem_limit, mem_trunc, search_lim, search_on):
    yield "data: [STAGE:answer]\n\n"
    yield _sse_action("qa_think", "thinking", "running", "Analyzing question and context...")
    try:
        upload_context = _relevant_upload_context(req.message, uploads)
        memory = _recent_memory(session.get("messages", []), limit=mem_limit, truncate=mem_trunc)
        vault_memories = "\n".join([f"- {m['content']}" for m in session.get("memories", [])])

        web_results = []
        if search_on and len(req.message.split()) > 4:
            web_results = search_web(req.message, limit=search_lim)
        web_context = "\n".join(
            f"- {r['title']}: {r['url']}\nSnippet: {r.get('snippet', '')}"
            for r in web_results
        )

        system = (
            "You are a reactive assignment helper. Answer the user's question directly.\n"
            "IMPORTANT: If the user's input consists of random gibberish (e.g., 'jaafndfnn'), keyboard mashing, or lacks any clear instruction or question, do NOT attempt to answer or guess. Instead, politely ask them to clarify or provide a clearer instruction.\n"
            "Use uploaded assignment context first, then memory, then web results.\n"
            "If web results are provided, add a short Sources section with markdown links in the format [Title](URL)."
        )
        user = (
            f"User question:\n{req.message}\n\n"
            f"Relevant uploaded snippets:\n{upload_context or 'None.'}\n\n"
            f"Persistent Memories:\n{vault_memories or 'None.'}\n\n"
            f"Recent memory:\n{memory or 'None.'}\n\n"
            f"Web results:\n{web_context or 'None.'}"
        )
        response = await _groq_complete_async(
            [{"role": "system", "content": system}, {"role": "user", "content": user}],
            model=model_name, max_tokens=1800, stream=True,
        )
        yield _sse_action("qa_think", "thinking", "complete", "Analysis complete.")
        full = []
        for chunk in response:
            delta = chunk.choices[0].delta.content or ""
            if delta:
                full.append(delta)
                yield _sse(delta)
        assistant_text = "".join(full)
        add_message(req.session_id, "assistant", assistant_text)
        _schedule_memory_extraction(req.session_id, req.message, assistant_text, model_name)
    except Exception as e:
        msg = f"Error during answer: {e}"
        add_message(req.session_id, "assistant", msg)
        yield _sse(msg)

    yield _sse_done({
        "has_doc": session.get("has_doc", False),
        "has_pptx": session.get("has_pptx", False),
        "outline": "", "review": "", "mode": "answer",
    })

# ── Slash Command Handlers ────────────────────────────────────────────────────

async def _handle_slash_search(req, session, uploads, model_name, search_lim, args):
    yield "data: [STAGE:research]\n\n"
    yield _sse_action("search", "tool:search", "running", f"Searching web for: {args}")
    try:
        results = search_web(args, limit=search_lim)
        yield _sse(f"🔍 Found {len(results)} sources for '{args}'.\n\n")
        for r in results:
            yield _sse(f"- [{r['title']}]({r['url']})\n  {r.get('snippet', '')}\n\n")
            await asyncio.sleep(0.02)
        yield _sse_action("search", "tool:search", "complete", f"Found {len(results)} search results.")
        
        content = f"🔍 **Web Search Results for '{args}':**\n\n"
        for r in results:
            content += f"- [{r['title']}]({r['url']})\n  {r.get('snippet', '')}\n\n"
        add_message(req.session_id, "assistant", content)
    except Exception as e:
        yield _sse_action("search", "tool:search", "error", f"Search failed: {e}")
        yield _sse(f"⚠️ Search failed: {e}\n")
        add_message(req.session_id, "assistant", f"⚠️ Search failed: {e}")

    yield _sse_done({
        "has_doc": session.get("has_doc", False),
        "has_pptx": session.get("has_pptx", False),
        "outline": "", "review": "", "mode": "answer",
    })

async def _handle_slash_code(req, session, uploads, model_name, mem_limit, mem_trunc, search_lim, search_on, args):
    yield "data: [STAGE:answer]\n\n"
    yield _sse_action("qa_think", "thinking", "running", "Analyzing code question...")
    try:
        upload_context = _relevant_upload_context(args, uploads)
        memory = _recent_memory(session.get("messages", []), limit=mem_limit, truncate=mem_trunc)
        
        system = (
            "You are an expert coding assistant. Provide clean, well-documented code.\n"
            "Use markdown code blocks. Explain your solution briefly."
        )
        user = (
            f"User code request:\n{args}\n\n"
            f"Relevant uploaded snippets:\n{upload_context or 'None.'}\n\n"
            f"Recent memory:\n{memory or 'None.'}"
        )
        response = await _groq_complete_async(
            [{"role": "system", "content": system}, {"role": "user", "content": user}],
            model=model_name, max_tokens=2000, stream=True,
        )
        yield _sse_action("qa_think", "thinking", "complete", "Analysis complete.")
        full = []
        for chunk in response:
            delta = chunk.choices[0].delta.content or ""
            if delta:
                full.append(delta)
                yield _sse(delta)
        assistant_text = "".join(full)
        add_message(req.session_id, "assistant", assistant_text)
    except Exception as e:
        msg = f"Error during answer: {e}"
        add_message(req.session_id, "assistant", msg)
        yield _sse(msg)

    yield _sse_done({
        "has_doc": session.get("has_doc", False),
        "has_pptx": session.get("has_pptx", False),
        "outline": "", "review": "", "mode": "answer",
    })

async def _handle_slash_summarize(req, session, uploads, model_name, args):
    yield "data: [STAGE:answer]\n\n"
    yield _sse_action("summarize", "summarizing", "running", "Summarizing content...")
    try:
        file_texts = [f"--- File: {u.get('filename', 'Unknown')} ---\n{u.get('text', '')}" for u in uploads]
        source_excerpt = "\n\n".join(file_texts)[:6000] if file_texts else ""
        
        if not source_excerpt:
            msg = "No files uploaded to summarize."
            yield _sse(msg)
            add_message(req.session_id, "assistant", msg)
            yield _sse_done({"has_doc": False, "has_pptx": False, "outline": "", "review": "", "mode": "answer"})
            return
            
        system = "You are an expert summarizer. Summarize the provided documents concisely. Use bullet points."
        user = f"Please summarize these documents:\n\n{source_excerpt}\n\n{args}"
        
        response = await _groq_complete_async(
            [{"role": "system", "content": system}, {"role": "user", "content": user}],
            model=model_name, max_tokens=1500, stream=True,
        )
        yield _sse_action("summarize", "summarizing", "complete", "Summarization complete.")
        full = []
        for chunk in response:
            delta = chunk.choices[0].delta.content or ""
            if delta:
                full.append(delta)
                yield _sse(delta)
        assistant_text = "".join(full)
        add_message(req.session_id, "assistant", assistant_text)
    except Exception as e:
        msg = f"Error during summarize: {e}"
        add_message(req.session_id, "assistant", msg)
        yield _sse(msg)

    yield _sse_done({
        "has_doc": session.get("has_doc", False),
        "has_pptx": session.get("has_pptx", False),
        "outline": "", "review": "", "mode": "answer",
    })

async def _handle_slash_draft(req, session, uploads, model_name, search_lim, search_on, args):
    req.message = args or "Draft this assignment"
    async for item in _handle_assignment_start(req, session, uploads, model_name, search_lim, search_on):
        yield item




async def _handle_assignment_start(req, session, uploads, model_name, search_lim, search_on):
    loop = asyncio.get_event_loop()
    # Parse files and build initial context
    file_texts = []
    for u in session.get("uploads", []):
        if "text" in u:
            file_texts.append(f"--- File: {u['filename']} ---\n{u['text']}")

    vault_memories = "\n".join([f"- {m['content']}" for m in session.get("memories", [])])

    # Build initial agent state
    state: AgentState = {
        "session_id": req.session_id,
        "user_message": req.message,
        "uploaded_files": [u.get("path", "") for u in uploads],
        "file_texts": file_texts,
        "vault_memories": vault_memories,
        "brief": "",
        "rubric": "",
        "themes": [],
        "outline": "",
        "draft_text": "",
        "review_notes": "", "docx_path": "", "pptx_path": "",
        "next_node": "intake", "messages": [],
        "model": model_name, "search_limit": search_lim,
        "search_enabled": search_on, "search_results": [],
    }

    # ── Intake ────────────────────────────────────────────────────────────
    yield "data: [STAGE:intake]\n\n"
    yield _sse_action("intake", "thinking", "running", "Analyzing assignment requirements...")
    try:
        updates = await loop.run_in_executor(None, intake.run, state)
        state.update({k: v for k, v in updates.items() if k != "messages"})
        for msg in updates.get("messages", []):
            yield _sse(msg + "\n")
            await asyncio.sleep(0.03)
        yield _sse_action("intake", "thinking", "complete", "Requirements analyzed.")
    except Exception as e:
        yield _sse_action("intake", "thinking", "error", f"Intake failed: {e}")
        yield _sse(f"⚠️ Intake failed: {e}\n")

    # ── Quick Draft ───────────────────────────────────────────────────────
    yield "data: [STAGE:draft]\n\n"
    await asyncio.sleep(0.02)
    brief = state.get("brief", req.message)
    rubric = state.get("rubric", "")
    file_texts = state.get("file_texts", [])
    source_excerpt = "\n\n---\n\n".join(file_texts[:2])[:3000] if file_texts else ""

    quick_system = (
        "You are an expert academic writer. Write a concise but well-structured draft based on the brief.\n"
        "Use markdown headings. This is a quick first pass — focus on structure and key points.\n"
        "Aim for 300–500 words. You will be given a chance to expand later."
    )
    quick_user = (
        f"Assignment brief:\n{brief}\n\n"
        f"Rubric:\n{rubric or 'Not provided'}\n\n"
        + (f"Source material:\n{source_excerpt}" if source_excerpt else "")
    )

    full_draft = []
    yield _sse_action("draft", "generating", "running", "Drafting initial content...")
    try:
        response = await _groq_complete_async(
            [{"role": "system", "content": quick_system}, {"role": "user", "content": quick_user}],
            model=model_name, max_tokens=1100, stream=True,
        )
        for chunk in response:
            delta = chunk.choices[0].delta.content or ""
            if delta:
                full_draft.append(delta)
                yield _sse(delta)
        yield _sse_action("draft", "generating", "complete", "Initial draft generated.")
    except Exception as e:
        fallback = f"# Draft\n\n## Introduction\nThis assignment covers: {brief[:200]}\n\n*(Draft error: {e})*"
        full_draft = [fallback]
        yield _sse(fallback)

    draft_text = "".join(full_draft)
    state["draft_text"] = draft_text
    _schedule_memory_extraction(req.session_id, req.message, draft_text, model_name)

    # ── Save partial state + generate dynamic choice ───────────────────────
    workflow_data = {
        "brief": brief,
        "rubric": rubric,
        "file_texts": file_texts,
        "draft_text": draft_text,
        "outline": state.get("outline", ""),
        "themes": state.get("themes", []),
        "model": model_name,
        "search_limit": search_lim,
        "search_enabled": search_on,
        "search_results": [],
    }
    save_workflow_state(req.session_id, "awaiting_choice_1", workflow_data)

    # LLM decides what to ask next
    yield "\n"
    await asyncio.sleep(0.1)
    choice = await _generate_dynamic_choice(
        brief=brief,
        draft_preview=draft_text,
        has_uploads=bool(uploads),
        has_search_results=False,
        model=model_name,
    )
    yield _sse_choice(choice)
    yield _sse_done({"mode": "choice", "has_doc": False, "has_pptx": False, "outline": "", "review": ""})


async def _handle_choice(req, session, uploads, model_name, search_lim, search_on):
    """Handle user clicking a choice button — resume pipeline from saved state."""
    loop = asyncio.get_event_loop()

    # Parse the choice: __choice__:<id>:<value>
    raw = req.message[len(CHOICE_PREFIX):]
    parts = raw.split(":", 1)
    choice_id = parts[0] if parts else ""
    choice_value = parts[1] if len(parts) > 1 else ""

    # Log the choice as a user message (display-friendly)
    add_message(req.session_id, "user", f"[Choice: {choice_value}]")

    phase, wf = load_workflow_state(req.session_id)
    if not wf:
        yield _sse("⚠️ No saved workflow state found. Please start a new assignment.\n")
        yield _sse_done({"mode": "error"})
        return

    brief = wf.get("brief", "")
    rubric = wf.get("rubric", "")
    file_texts = wf.get("file_texts", [])
    draft_text = wf.get("draft_text", "")
    search_results = wf.get("search_results", [])
    stored_model = wf.get("model", model_name)
    stored_search_lim = wf.get("search_limit", search_lim)
    stored_search_on = wf.get("search_enabled", search_on)

    # ── Handle search choice ───────────────────────────────────────────────
    if choice_id == "search_web":
        if choice_value == "yes":
            yield "data: [STAGE:research]\n\n"
            yield _sse_action("search", "tool:search", "running", f"Searching web for context...")
            try:
                results = search_web(brief, limit=stored_search_lim)
                search_results = results
                search_summary = "\n".join(
                    f"[{i+1}] {r['title']}: {r.get('snippet', '')}" for i, r in enumerate(results)
                )
                yield _sse(f"🔍 Found {len(results)} sources.\n")
                for r in results:
                    yield _sse(f"  • [{r['title']}]({r['url']})\n")
                    await asyncio.sleep(0.02)
                yield _sse_action("search", "tool:search", "complete", f"Found {len(results)} search results.")
            except Exception as e:
                yield _sse_action("search", "tool:search", "error", f"Search failed: {e}")
                yield _sse(f"⚠️ Search failed: {e}\n")
                search_summary = ""
                search_results = []
        else:
            search_summary = ""
            yield _sse("⏭ Skipping web search.\n")

        # Save updated state and ask next question
        wf["search_results"] = search_results
        save_workflow_state(req.session_id, "awaiting_choice_2", wf)

        next_choice = await _generate_post_search_choice(brief, search_summary if choice_value == "yes" else "", stored_model)
        yield _sse_choice(next_choice)
        yield _sse_done({"mode": "choice", "has_doc": False, "has_pptx": False, "outline": "", "review": ""})
        return

    # ── Handle depth / any other intermediate choice → full pipeline ───────
    if choice_id in ("output_depth", "add_citations", "include_citations"):
        depth_map = {"draft": 1200, "full": 2500, "complete": 4000}
        max_tokens = depth_map.get(choice_value, 2000)

        state: AgentState = {
            "session_id": req.session_id,
            "user_message": brief,
            "uploaded_files": [u.get("path", "") for u in uploads],
            "file_texts": file_texts,
            "brief": brief, "rubric": rubric,
            "themes": wf.get("themes", []),
            "outline": wf.get("outline", ""),
            "draft_text": draft_text,
            "review_notes": "", "docx_path": "", "pptx_path": "",
            "next_node": "structure", "messages": [],
            "model": stored_model, "search_limit": stored_search_lim,
            "search_enabled": stored_search_on, "search_results": search_results,
        }

        # Run structure → full draft → review
        yield "data: [STAGE:structure]\n\n"
        yield _sse_action("structure", "thinking", "running", "Structuring assignment...")
        try:
            updates = await loop.run_in_executor(None, structure.run, state)
            state.update({k: v for k, v in updates.items() if k != "messages"})
            for msg in updates.get("messages", []):
                yield _sse(msg + "\n")
                await asyncio.sleep(0.03)
            yield _sse_action("structure", "thinking", "complete", "Structure outline created.")
        except Exception as e:
            yield _sse_action("structure", "thinking", "error", f"Structure failed: {e}")
            yield _sse(f"⚠️ Structure failed: {e}\n")

        yield "data: [STAGE:draft]\n\n"
        yield _sse_action("full_draft", "generating", "running", "Writing full assignment...")
        # Full draft with expanded tokens
        outline = state.get("outline", "")
        themes = state.get("themes", [])
        source_excerpt = "\n\n---\n\n".join(file_texts[:2])[:4000] if file_texts else ""
        search_context = ""
        if search_results:
            search_context = "Web search results to cite:\n" + "\n".join(
                f"[{i+1}] Title: {r['title']}\nURL: {r['url']}\nSnippet: {r.get('snippet', '')}"
                for i, r in enumerate(search_results)
            )

        full_draft_system = (
            "You are an expert academic writer. Write a COMPLETE, well-structured academic document.\n"
            "Use formal academic language. Use markdown headings.\n"
            "Include Introduction, all body sections, and Conclusion.\n"
            "Cite web sources as [1], [2], etc. and include a References section.\n"
            "Aim for depth and quality.\n"
            "If you need to look up a specific fact before continuing, output EXACTLY the text <search>YOUR_QUERY</search> and NOTHING ELSE on that line."
        )
        full_draft_user = (
            f"Assignment brief:\n{brief}\n\n"
            f"Rubric:\n{rubric or 'None provided'}\n\n"
            f"Outline:\n{outline}\n\n"
            f"Key themes:\n" + "\n".join(f"- {t}" for t in themes)
            + (f"\n\nPersistent Memories:\n{state.get('vault_memories', '')}" if state.get("vault_memories") else "")
            + (f"\n\nSource material:\n{source_excerpt}" if source_excerpt else "")
            + (f"\n\n{search_context}" if search_context else "")
        )

        full_content = []
        try:
            messages = [{"role": "system", "content": full_draft_system}, {"role": "user", "content": full_draft_user}]
            
            while True:
                response = await _groq_complete_async(
                    messages,
                    model=stored_model, max_tokens=max_tokens, stream=True,
                )
                
                chunk_buffer = ""
                interrupted_for_search = False
                
                for chunk in response:
                    delta = chunk.choices[0].delta.content or ""
                    if not delta: continue
                    chunk_buffer += delta
                    
                    if "<search>" in chunk_buffer:
                        if "</search>" in chunk_buffer:
                            start = chunk_buffer.find("<search>") + 8
                            end = chunk_buffer.find("</search>")
                            query = chunk_buffer[start:end].strip()
                            
                            before_search = chunk_buffer[:chunk_buffer.find("<search>")]
                            if before_search:
                                full_content.append(before_search)
                                yield _sse(before_search)
                            
                            yield _sse_action("auto_search", "tool:search", "running", f"Auto-searching: {query}")
                            try:
                                results = search_web(query, limit=3)
                                search_res = "\n".join(f"- {r['title']}: {r.get('snippet', '')}" for r in results)
                                yield _sse_action("auto_search", "tool:search", "complete", f"Found {len(results)} results.")
                            except Exception as e:
                                search_res = f"Search failed: {e}"
                                yield _sse_action("auto_search", "tool:search", "error", search_res)
                            
                            messages.append({"role": "assistant", "content": "".join(full_content)})
                            messages.append({"role": "user", "content": f"Search Results for '{query}':\n{search_res}\n\nContinue drafting from where you left off. Do not repeat what you already wrote."})
                            
                            interrupted_for_search = True
                            break
                    else:
                        # Safe flush if no partial search tag
                        if not chunk_buffer.endswith("<") and "<" not in chunk_buffer[-8:]:
                            full_content.append(chunk_buffer)
                            yield _sse(chunk_buffer)
                            chunk_buffer = ""
                
                if interrupted_for_search:
                    continue
                
                if chunk_buffer and "<search>" not in chunk_buffer:
                    full_content.append(chunk_buffer)
                    yield _sse(chunk_buffer)
                break
                
        except Exception as e:
            fallback = f"*(Full draft error: {e})*"
            full_content = [fallback]
            yield _sse_action("full_draft", "generating", "error", f"Draft error: {e}")
            yield _sse(fallback)
        else:
            yield _sse_action("full_draft", "generating", "complete", "Full draft generated.")

        state["draft_text"] = "".join(full_content)

        yield "data: [STAGE:review]\n\n"
        yield _sse_action("review", "thinking", "running", "Reviewing against rubric...")
        try:
            updates = await loop.run_in_executor(None, review.run, state)
            state.update({k: v for k, v in updates.items() if k != "messages"})
            for msg in updates.get("messages", []):
                yield _sse(msg + "\n")
                await asyncio.sleep(0.03)
            yield _sse_action("review", "thinking", "complete", "Review complete.")
        except Exception as e:
            yield _sse_action("review", "thinking", "error", f"Review failed: {e}")
            yield _sse(f"⚠️ Review failed: {e}\n")

        # Save and ask export format
        wf["draft_text"] = state["draft_text"]
        wf["outline"] = state.get("outline", "")
        wf["review_notes"] = state.get("review_notes", "")
        save_workflow_state(req.session_id, "awaiting_export", wf)

        export_choice = {
            "id": "export_format",
            "question": "Your assignment is fully drafted and reviewed! Which format do you want?",
            "options": [
                {"value": "doc", "label": "📄 Word Document (.docx)"},
                {"value": "slides", "label": "📊 Slides (.pptx)"},
                {"value": "both", "label": "📦 Both formats"},
                {"value": "none", "label": "✅ Chat only, no file"},
            ],
        }
        yield _sse_choice(export_choice)
        yield _sse_done({
            "mode": "choice",
            "has_doc": False, "has_pptx": False,
            "outline": state.get("outline", ""),
            "review": state.get("review_notes", ""),
        })
        return

    # ── Handle export format choice ────────────────────────────────────────
    if choice_id == "export_format":
        state: AgentState = {
            "session_id": req.session_id,
            "user_message": brief,
            "uploaded_files": [u.get("path", "") for u in uploads],
            "file_texts": file_texts,
            "brief": brief, "rubric": rubric,
            "themes": wf.get("themes", []),
            "outline": wf.get("outline", ""),
            "draft_text": wf.get("draft_text", draft_text),
            "review_notes": wf.get("review_notes", ""),
            "docx_path": "", "pptx_path": "",
            "next_node": "export", "messages": [],
            "model": stored_model,
            "search_limit": stored_search_lim,
            "search_enabled": stored_search_on,
            "search_results": search_results,
            "export_format": choice_value,  # "doc", "slides", "both", "none"
        }

        if choice_value != "none":
            yield "data: [STAGE:export]\n\n"
            yield _sse_action("export", "tool:export", "running", "Exporting files...")
            try:
                updates = await loop.run_in_executor(None, export_node.run, state)
                state.update({k: v for k, v in updates.items() if k != "messages"})
                for msg in updates.get("messages", []):
                    yield _sse(msg + "\n")
                    await asyncio.sleep(0.03)
                yield _sse_action("export", "tool:export", "complete", "Export ready.")
            except Exception as e:
                yield _sse_action("export", "tool:export", "error", f"Export failed: {e}")
                yield _sse(f"⚠️ Export failed: {e}\n")
        else:
            yield _sse("✅ No file export — your draft is in the chat.\n")

        summary = {
            "has_doc": bool(state.get("docx_path")),
            "has_pptx": bool(state.get("pptx_path")),
            "outline": state.get("outline", wf.get("outline", "")),
            "review": state.get("review_notes", wf.get("review_notes", "")),
            "mode": "pipeline",
        }
        update_session(
            req.session_id,
            has_doc=summary["has_doc"],
            has_pptx=summary["has_pptx"],
            outline=summary["outline"],
            review=summary["review"],
            mindmap_json="{}"
        )

        final_text = state.get("draft_text", wf.get("draft_text", ""))
        if final_text:
            add_message(req.session_id, "assistant", final_text)
            _schedule_memory_extraction(req.session_id, brief, final_text, stored_model)

        clear_workflow_state(req.session_id)
        yield _sse_done(summary)
        return

    # Fallback — unknown choice
    yield _sse(f"⚠️ Unknown choice '{choice_id}'. Please start a new assignment.\n")
    yield _sse_done({"mode": "error"})

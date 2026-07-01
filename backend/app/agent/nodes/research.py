"""
research.py — Node 2: Synthesise uploaded literature or survey data.
Map themes, gaps, and key arguments from file_texts using LLM.
"""
import os
import re
import json
from app.agent.state import AgentState
from app.utils.llm import get_chat_model
from app.utils.logger import get_logger

logger = get_logger(__name__)

_MODEL  = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")

_SYSTEM = """You are a research assistant for academic assignments.
Given an assignment brief and any uploaded source texts or web research findings, identify the key themes.
Return ONLY valid JSON:
{
  "themes": ["<theme 1>", "<theme 2>", "..."],
  "gaps":   ["<gap or weakness in the material>", "..."],
  "summary": "<one paragraph synthesis of the material>"
}
If no source files are provided, derive themes from the brief and web research findings."""


def _parse_json_safe(text: str) -> dict:
    """Strip both complete and incomplete <think> blocks and code fences, then parse JSON."""
    text = re.sub(r"<think>[\s\S]*?<\/think>", "", text, flags=re.IGNORECASE)
    text = re.sub(r"<think>[\s\S]*$", "", text, flags=re.IGNORECASE).strip()
    text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE).strip()
    text = re.sub(r"\s*```$", "", text).strip()
    start = text.find("{")
    end   = text.rfind("}")
    if start >= 0 and end >= start:
        text = text[start:end + 1]
    return json.loads(text)


def run(state: AgentState) -> dict:
    file_texts = state.get("file_texts", [])
    brief      = state.get("brief", "")
    model      = state.get("model", _MODEL)
    search_enabled = state.get("search_enabled", True)
    search_limit = state.get("search_limit", 4)
    session_id   = state.get("session_id")

    logger.info(f"Running research node for session: {session_id} (search_enabled={search_enabled})")

    # Perform web search to augment research context
    web_results = []
    if search_enabled and brief:
        from app.services.web_search import search_web
        try:
            logger.info("Executing proactive search_web in research node")
            web_results = search_web(brief[:150], limit=search_limit)
        except Exception as e:
            logger.error(f"Proactive search in research node failed: {e}")
            pass

    combined = "\n\n---\n\n".join(file_texts[:3])[:4000] if file_texts else ""
    web_context = "\n".join(
        f"- {r['title']}: {r.get('snippet', '')[:200]}"
        for r in web_results[:5]
    )

    user_content = f"Assignment brief:\n{brief[:1000]}"
    if combined:
        user_content += f"\n\nSource material:\n{combined}"
    if web_context:
        user_content += f"\n\nWeb research context:\n{web_context}"

    try:
        llm = get_chat_model(model, temperature=0.3, max_tokens=2048)
        logger.info(f"Invoking research synthesis LLM with model: {model}")
        resp = llm.invoke([
            {"role": "system", "content": _SYSTEM},
            {"role": "user",   "content": user_content},
        ])
        data   = _parse_json_safe(resp.content or "{}")
        themes = data.get("themes", [])
        gaps   = data.get("gaps",   [])
        summary = data.get("summary", "")
        logger.info(f"Research node completed successfully: {len(themes)} theme(s) identified.")
    except Exception as e:
        logger.error(f"Research synthesis LLM call failed, using fallbacks: {e}")
        themes  = ["Core concepts from the brief"]
        gaps    = []
        summary = f"(LLM error: {e})"

    if not themes:
        themes = ["No themes identified — brief may be too short."]

    web_count = len(web_results)
    msg = f"[Research] {len(themes)} theme(s) identified. {len(gaps)} gap(s) noted. Web search queried {web_count} sources."
    return {
        "themes":         themes,
        "search_results": web_results,
        "messages":       [msg, summary] if summary else [msg],
    }

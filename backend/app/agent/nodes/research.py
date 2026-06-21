"""
research.py — Node 2: Synthesise uploaded literature or survey data.
Map themes, gaps, and key arguments from file_texts using Groq.
"""
import os
import json
from groq import Groq
from app.agent.state import AgentState

_client = Groq(api_key=os.getenv("GROQ_API_KEY", ""))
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


def run(state: AgentState) -> dict:
    file_texts = state.get("file_texts", [])
    brief      = state.get("brief", "")
    model      = state.get("model", _MODEL)
    search_enabled = state.get("search_enabled", True)
    search_limit = state.get("search_limit", 4)

    # Perform web search to augment research context
    web_results = []
    if search_enabled and brief:
        from app.services.web_search import search_web
        try:
            web_results = search_web(brief[:150], limit=search_limit)
        except Exception:
            pass

    combined = "\n\n---\n\n".join(file_texts[:3])[:8000] if file_texts else ""
    web_context = "\n".join(
        f"- {r['title']}: {r.get('snippet', '')}"
        for r in web_results
    )

    user_content = f"Assignment brief:\n{brief}"
    if combined:
        user_content += f"\n\nSource material:\n{combined}"
    if web_context:
        user_content += f"\n\nWeb research context:\n{web_context}"

    try:
        resp = _client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": _SYSTEM},
                {"role": "user",   "content": user_content},
            ],
            response_format={"type": "json_object"},
            temperature=0.3,
            max_tokens=1200,
        )
        data   = json.loads(resp.choices[0].message.content)
        themes = data.get("themes", [])
        gaps   = data.get("gaps",   [])
        summary = data.get("summary", "")
    except Exception as e:
        themes  = ["Core concepts from the brief"]
        gaps    = []
        summary = f"(Groq error: {e})"

    if not themes:
        themes = ["No themes identified — brief may be too short."]

    web_count = len(web_results)
    msg = f"[Research] {len(themes)} theme(s) identified. {len(gaps)} gap(s) noted. Web search queried {web_count} sources."
    return {
        "themes":         themes,
        "search_results": web_results,
        "messages":       [msg, summary] if summary else [msg],
    }


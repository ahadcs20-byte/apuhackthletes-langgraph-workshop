"""
structure.py — Node 3: Propose a document outline aligned to rubric weightings.
"""
import os
import re
import json
from app.agent.state import AgentState
from app.utils.llm import get_chat_model
from app.utils.logger import get_logger

logger = get_logger(__name__)

_MODEL  = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")

_SYSTEM = """You are an academic writing expert.
Given an assignment brief, rubric criteria, and research themes, create a detailed document outline.
Return ONLY valid JSON:
{
  "outline": "<numbered outline with headings and sub-headings as a multi-line string>",
  "section_count": <integer>,
  "estimated_words_per_section": {"<section name>": <word count>, ...}
}"""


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
    brief  = state.get("brief",  "")
    rubric = state.get("rubric", "")
    themes = state.get("themes", [])
    session_id = state.get("session_id")

    logger.info(f"Running structure node for session: {session_id}")

    user_content = (
        f"Assignment brief:\n{brief}\n\n"
        f"Rubric:\n{rubric or 'None provided'}\n\n"
        f"Research themes:\n" + "\n".join(f"- {t}" for t in themes)
    )
    
    vault_memories = state.get("vault_memories", "")
    if vault_memories:
        user_content += f"\n\nPersistent User Memories (use as background context):\n{vault_memories}"

    try:
        model = state.get("model", _MODEL)
        llm = get_chat_model(model, temperature=0.3, max_tokens=2048)
        logger.info(f"Invoking outline structuring LLM with model: {model}")
        resp = llm.invoke([
            {"role": "system", "content": _SYSTEM},
            {"role": "user",   "content": user_content},
        ])
        data    = _parse_json_safe(resp.content or "{}")
        outline = data.get("outline", "")
        n_secs  = data.get("section_count", "?")
        logger.info(f"Outline structuring completed successfully with {n_secs} section(s).")
    except Exception as e:
        logger.error(f"Outline structuring failed, falling back: {e}")
        outline = (
            "1. Introduction\n"
            "2. Literature Review\n"
            "   2.1 " + "\n   2.2 ".join(themes[:2]) + "\n"
            "3. Methodology\n"
            "4. Results & Discussion\n"
            "5. Conclusion\n"
            "6. References\n"
        )
        n_secs = 6

    return {
        "outline":  outline,
        "messages": [f"[Structure] Outline created with {n_secs} section(s)."],
    }

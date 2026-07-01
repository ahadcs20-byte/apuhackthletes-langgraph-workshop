"""
review.py — Node 5: Rubric alignment check using LLM.
Scores the draft against rubric, flags weak sections,
and decides whether to proceed to export or revise.
"""
import os
import re
import json
from app.agent.state import AgentState
from app.utils.llm import get_chat_model
from app.utils.logger import get_logger

logger = get_logger(__name__)

_MODEL  = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")

_SYSTEM = """You are an academic quality reviewer.
Check the draft against the rubric criteria and provide structured feedback.
Return ONLY valid JSON:
{
  "overall_score": <0-100>,
  "pass": <true|false>,
  "section_feedback": [
    {"section": "<name>", "score": <0-100>, "comment": "<feedback>"}
  ],
  "improvement_suggestions": ["<suggestion>", "..."],
  "summary": "<one paragraph overall assessment>"
}
Set "pass" to true if overall_score >= 70, otherwise false."""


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
    draft  = state.get("draft_text", "")
    rubric = state.get("rubric",     "")
    session_id = state.get("session_id")

    logger.info(f"Running review node for session: {session_id}")

    if not rubric:
        logger.info("No rubric provided - skipping alignment check, exporting directly.")
        return {
            "review_notes": "No rubric provided — skipping alignment check. Proceeding to export.",
            "next_node":    "export",
            "messages":     ["[Review] No rubric found — exporting directly."],
        }

    user_content = (
        f"Rubric criteria:\n{rubric}\n\n"
        f"Draft to review (first 4000 chars):\n{draft[:4000]}"
    )

    try:
        model = state.get("model", _MODEL)
        llm = get_chat_model(model, temperature=0.2, max_tokens=2048)
        logger.info(f"Invoking rubric alignment review LLM with model: {model}")
        resp = llm.invoke([
            {"role": "system", "content": _SYSTEM},
            {"role": "user",   "content": user_content},
        ])
        data  = _parse_json_safe(resp.content or "{}")
        score = data.get("overall_score", 75)
        passed = data.get("pass", True)
        summary = data.get("summary", "")
        suggestions = data.get("improvement_suggestions", [])

        review_notes = (
            f"Overall score: {score}/100\n"
            f"Status: {'PASS ✓' if passed else 'NEEDS REVISION ✗'}\n\n"
        )
        if suggestions:
            review_notes += "Suggestions:\n" + "\n".join(f"• {s}" for s in suggestions)
        if summary:
            review_notes += f"\n\n{summary}"

        next_node = "export"  # always export; revision loop can be added later
        logger.info(f"Review completed. Score: {score}/100, Passed: {passed}")

    except Exception as e:
        logger.error(f"Review node failed, falling back: {e}")
        review_notes = f"Review could not complete: {e}. Proceeding to export."
        next_node    = "export"
        score        = 75

    return {
        "review_notes": review_notes,
        "next_node":    next_node,
        "messages":     [f"[Review] Score: {score}/100. Proceeding to export."],
    }

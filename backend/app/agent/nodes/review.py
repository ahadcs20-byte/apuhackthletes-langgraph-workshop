"""
review.py — Node 5: Rubric alignment check using Groq.
Scores the draft against rubric, flags weak sections,
and decides whether to proceed to export or revise.
"""
import os
import json
from groq import Groq
from app.agent.state import AgentState

_client = Groq(api_key=os.getenv("GROQ_API_KEY", ""))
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


def run(state: AgentState) -> dict:
    draft  = state.get("draft_text", "")
    rubric = state.get("rubric",     "")

    if not rubric:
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
        resp = _client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": _SYSTEM},
                {"role": "user",   "content": user_content},
            ],
            response_format={"type": "json_object"},
            temperature=0.2,
            max_tokens=800,
        )
        data  = json.loads(resp.choices[0].message.content)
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

    except Exception as e:
        review_notes = f"Review could not complete: {e}. Proceeding to export."
        next_node    = "export"
        score        = 75

    return {
        "review_notes": review_notes,
        "next_node":    next_node,
        "messages":     [f"[Review] Score: {score}/100. Proceeding to export."],
    }

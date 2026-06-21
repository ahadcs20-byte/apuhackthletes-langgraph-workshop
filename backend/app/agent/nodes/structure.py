"""
structure.py — Node 3: Propose a document outline aligned to rubric weightings.
"""
import os
import json
from groq import Groq
from app.agent.state import AgentState

_client = Groq(api_key=os.getenv("GROQ_API_KEY", ""))
_MODEL  = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")

_SYSTEM = """You are an academic writing expert.
Given an assignment brief, rubric criteria, and research themes, create a detailed document outline.
Return ONLY valid JSON:
{
  "outline": "<numbered outline with headings and sub-headings as a multi-line string>",
  "section_count": <integer>,
  "estimated_words_per_section": {"<section name>": <word count>, ...}
}"""


def run(state: AgentState) -> dict:
    brief  = state.get("brief",  "")
    rubric = state.get("rubric", "")
    themes = state.get("themes", [])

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
        resp = _client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": _SYSTEM},
                {"role": "user",   "content": user_content},
            ],
            response_format={"type": "json_object"},
            temperature=0.3,
            max_tokens=900,
        )
        data    = json.loads(resp.choices[0].message.content)
        outline = data.get("outline", "")
        n_secs  = data.get("section_count", "?")
    except Exception as e:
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

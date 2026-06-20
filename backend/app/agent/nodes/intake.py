"""
intake.py — Node 1: Parse brief, rubric, word count, deadline, and output format
from the user's message and any uploaded file texts.
"""
import os
import json
from groq import Groq
from app.agent.state import AgentState

_client = Groq(api_key=os.getenv("GROQ_API_KEY", ""))
_MODEL  = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")

_SYSTEM = """You are an academic assignment assistant.
Extract structured information from the user's message and any uploaded file text.
Return ONLY valid JSON with these keys:
{
  "brief":    "<the assignment task description, in full>",
  "rubric":   "<marking criteria / rubric text, or empty string if none>",
  "word_count": "<requested word / page count, or empty string>",
  "deadline": "<deadline if mentioned, or empty string>",
  "format":   "<essay | report | presentation | other>"
}"""


def run(state: AgentState) -> dict:
    """
    Extract structured intake information from the user message via Groq.
    Returns partial state updates (only keys that changed).
    """
    user_message = state.get("user_message", "")
    file_texts   = state.get("file_texts", [])

    combined_files = "\n\n---\n\n".join(file_texts) if file_texts else ""
    user_content   = f"User message:\n{user_message}"
    
    vault_memories = state.get("vault_memories", "")
    if vault_memories:
        user_content += f"\n\nPersistent User Memories (use as background context):\n{vault_memories}"
        
    if combined_files:
        user_content += f"\n\nUploaded file content:\n{combined_files[:6000]}"  # cap to avoid token limits

    try:
        model = state.get("model", _MODEL)
        resp = _client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system",  "content": _SYSTEM},
                {"role": "user",    "content": user_content},
            ],
            response_format={"type": "json_object"},
            temperature=0.2,
            max_tokens=512,
        )
        data   = json.loads(resp.choices[0].message.content)
        brief  = data.get("brief",  user_message)
        rubric = data.get("rubric", "")
        meta   = f"format={data.get('format','?')}  words={data.get('word_count','?')}  deadline={data.get('deadline','?')}"
    except Exception as e:
        # Graceful fallback so the pipeline never crashes on Groq errors
        brief  = user_message
        rubric = ""
        meta   = f"(Groq error: {e})"

    rubric_status = "found" if rubric else "not provided"
    return {
        "brief":     brief,
        "rubric":    rubric,
        "next_node": "research",
        "messages":  [f"[Intake] Brief identified. Rubric {rubric_status}. {meta}"],
    }

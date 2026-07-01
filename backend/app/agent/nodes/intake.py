"""
intake.py — Node 1: Parse brief, rubric, word count, deadline, and output format
from the user's message and any uploaded file texts.
"""
import os
import re
import json
from app.agent.state import AgentState
from app.utils.llm import get_chat_model
from app.utils.logger import get_logger

logger = get_logger(__name__)

_MODEL  = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")

_SYSTEM = """You are an academic assignment assistant.
Extract structured information from the user's message and any uploaded file text.
Return ONLY valid JSON (no markdown, no code blocks) with these keys:
{
  "brief":    "<the assignment task description, in full>",
  "rubric":   "<marking criteria / rubric text, or empty string if none>",
  "word_count": "<requested word / page count, or empty string>",
  "deadline": "<deadline if mentioned, or empty string>",
  "format":   "<essay | report | presentation | other>"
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
    """
    Extract structured intake information from the user message via LLM.
    Returns partial state updates (only keys that changed).
    """
    user_message = state.get("user_message", "")
    file_texts   = state.get("file_texts", [])

    logger.info(f"Running intake node for session: {state.get('session_id')}")

    combined_files = "\n\n---\n\n".join(file_texts) if file_texts else ""
    user_content   = f"User message:\n{user_message}"

    vault_memories = state.get("vault_memories", "")
    if vault_memories:
        user_content += f"\n\nPersistent User Memories (use as background context):\n{vault_memories}"

    if combined_files:
        user_content += f"\n\nUploaded file content:\n{combined_files[:4000]}"  # cap to avoid token limits

    try:
        model = state.get("model", _MODEL)
        llm = get_chat_model(model, temperature=0.2, max_tokens=2048)
        logger.info(f"Invoking intake LLM with model: {model}")
        resp = llm.invoke([
            {"role": "system",  "content": _SYSTEM},
            {"role": "user",    "content": user_content},
        ])
        data   = _parse_json_safe(resp.content or "{}")
        brief  = data.get("brief",  user_message)
        rubric = data.get("rubric", "")
        meta   = f"format={data.get('format','?')}  words={data.get('word_count','?')}  deadline={data.get('deadline','?')}"
        logger.info(f"Intake node parsing succeeded: {meta}")
    except Exception as e:
        logger.error(f"Intake parsing failed, falling back: {e}")
        # Graceful fallback so the pipeline never crashes on LLM errors
        brief  = user_message
        rubric = ""
        meta   = f"(LLM error: {e})"

    rubric_status = "found" if rubric else "not provided"
    return {
        "brief":     brief,
        "rubric":    rubric,
        "next_node": "research",
        "messages":  [f"[Intake] Brief identified. Rubric {rubric_status}. {meta}"],
    }

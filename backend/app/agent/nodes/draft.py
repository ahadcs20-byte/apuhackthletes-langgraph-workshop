"""
draft.py — Node 4: Generate full document content using LLM.
Maintains academic register appropriate to the detected level.
"""
import os
import re
from app.agent.state import AgentState
from app.utils.llm import get_chat_model
from app.utils.logger import get_logger

logger = get_logger(__name__)

_MODEL  = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")

_SYSTEM = """You are an expert academic writer.
Write a full, well-structured academic document based on the brief, rubric, outline, and search results provided.
Use formal academic language. Use markdown headings (# for h1, ## for h2).
Include an Introduction, all body sections from the outline, and a Conclusion.
Whenever you cite information from the provided web search results, use bracketed numbers corresponding to the search results index like [1], [2], etc.
At the end of the document, create a 'References' section containing the list of search results actually cited, formatted as markdown links: [Title](URL).
Aim for depth and quality over brevity."""


def run(state: AgentState) -> dict:
    brief   = state.get("brief",   "")
    rubric  = state.get("rubric",  "")
    outline = state.get("outline", "")
    themes  = state.get("themes",  [])
    file_texts = state.get("file_texts", [])
    model   = state.get("model", _MODEL)
    search_results = state.get("search_results", [])
    session_id = state.get("session_id")

    logger.info(f"Running draft node for session: {session_id}")

    source_excerpt = "\n\n---\n\n".join(file_texts[:2])[:4000] if file_texts else ""
    
    search_context = ""
    if search_results:
        search_context = "Web search results to cite:\n" + "\n".join(
            f"[{i+1}] Title: {r['title']}\nURL: {r['url']}\nSnippet: {r.get('snippet', '')}"
            for i, r in enumerate(search_results)
        )

    user_content = (
        f"Assignment brief:\n{brief}\n\n"
        f"Rubric:\n{rubric or 'None provided'}\n\n"
        f"Outline to follow:\n{outline}\n\n"
        f"Key themes to address:\n" + "\n".join(f"- {t}" for t in themes)
    )
    if source_excerpt:
        user_content += f"\n\nSource material to draw from:\n{source_excerpt}"
    if search_context:
        user_content += f"\n\n{search_context}"

    try:
        llm = get_chat_model(model, temperature=0.5, max_tokens=4000)
        logger.info(f"Invoking draft synthesis LLM with model: {model}")
        resp = llm.invoke([
            {"role": "system", "content": _SYSTEM},
            {"role": "user",   "content": user_content},
        ])
        raw_draft = resp.content or ""
        # Strip both complete and incomplete think blocks
        draft = re.sub(r"<think>[\s\S]*?<\/think>", "", raw_draft, flags=re.IGNORECASE)
        draft = re.sub(r"<think>[\s\S]*$", "", draft, flags=re.IGNORECASE).strip()
        logger.info("Draft synthesis completed successfully.")
    except Exception as e:
        logger.error(f"Draft node execution failure, using fallback: {e}")
        draft = (
            "# Draft\n\n"
            "## Introduction\n"
            f"This assignment addresses: {brief[:300]}\n\n"
            "## Body\n"
            f"{outline}\n\n"
            "## Conclusion\n"
            "Further elaboration required.\n\n"
            "## References\n"
            "[References to be added]\n\n"
            f"---\n*Draft generation error: {e}*"
        )

    return {
        "draft_text": draft,
        "messages":   [f"[Draft] Document drafted ({len(draft.split())} words). Ready for review."],
    }

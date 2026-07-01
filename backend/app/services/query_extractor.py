import re
from app.utils.llm import get_chat_model
from app.utils.logger import get_logger

logger = get_logger(__name__)

_EXTRACT_PROMPT = """You are a search query optimizer. Given a user's message, extract the core \
topic/intent and rewrite it as a short, effective web search query (3-8 words), the way an expert \
researcher would type it into Google. Strip filler like "help me", "please", "I want to know about", \
"can you search", etc. Do NOT answer the question. Do NOT add quotes or explanations.

User message: {raw}

Search query:"""

def extract_search_query(raw: str, model_name: str | None = None) -> str:
    """
    Use the LLM to turn a conversational request into a clean search query.
    Falls back to the raw text (lightly cleaned) if the LLM call fails.
    """
    raw = raw.strip()
    if not raw:
        return raw

    try:
        llm = get_chat_model(model_name=model_name, temperature=0.0, max_tokens=64)
        resp = llm.invoke(_EXTRACT_PROMPT.format(raw=raw))
        query = (resp.content or "").strip()
        query = query.strip('"').strip("'")
        query = re.sub(r"^(search query:|query:)\s*", "", query, flags=re.IGNORECASE).strip()

        if not query or len(query) > 200:
            raise ValueError(f"Unusable extracted query: {query!r}")

        logger.info(f"Extracted search query: '{query}' (from raw: '{raw}')")
        return query
    except Exception as e:
        logger.warning(f"Query extraction failed ({e}), falling back to naive cleanup")
        fallback = re.sub(
            r"^(help me( to)? |please |can you |could you )?(search|find|look up|research)\s*(for|the info( rmation)?|references?|about)?\s*",
            "",
            raw,
            flags=re.IGNORECASE,
        ).strip()
        return fallback or raw
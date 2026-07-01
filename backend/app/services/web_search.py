"""
web_search.py — Advanced Web Search using duckduckgo-search (DDGS).
Yields high-quality snippets and links.
"""
from duckduckgo_search import DDGS
from app.utils.logger import get_logger

logger = get_logger(__name__)

def search_web(query: str, limit: int = 5) -> list[dict[str, str]]:
    """
    Search the web using DDGS. Returns a list of dicts with 'title', 'url', and 'snippet'.
    """
    if not query or not query.strip():
        logger.info("Search query is empty.")
        return []

    query_clean = query.strip()
    if query_clean.lower().startswith("/web-search"):
        query_clean = query_clean[len("/web-search"):].strip()

    logger.info(f"Initiating web search for: '{query_clean}' (limit: {limit})")

    for backend in ['lite', 'html', 'auto']:
        try:
            logger.info(f"Attempting search query with backend: '{backend}'")
            results = []
            with DDGS() as ddgs:
                for r in ddgs.text(query_clean, backend=backend, max_results=limit):
                    results.append({
                        "title": r.get("title", ""),
                        "url": r.get("href", ""),
                        "snippet": r.get("body", "")
                    })
            if results:
                logger.info(f"Successfully retrieved {len(results)} results using backend '{backend}'")
                return results
        except Exception as e:
            logger.warning(f"Web search failed for backend '{backend}': {e}")
            
    logger.error("Web search returned no results across all attempted backends.")
    return []

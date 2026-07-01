"""
web_search.py — Web search with Tavily as primary, DDGS scraping as fallback.
"""
import os
from duckduckgo_search import DDGS
from tavily import TavilyClient
from app.utils.logger import get_logger

logger = get_logger(__name__)

_TAVILY_API_KEY = os.getenv("TAVILY_API_KEY")
_client = TavilyClient(api_key=_TAVILY_API_KEY) if _TAVILY_API_KEY else None


def search_web(query: str, limit: int = 5) -> list[dict[str, str]]:
    """
    Search the web. Tries Tavily first (reliable API), falls back to DDGS
    scraping backends if Tavily is unavailable or fails.
    """
    if not query or not query.strip():
        logger.info("Search query is empty.")
        return []

    query_clean = query.strip()
    if query_clean.lower().startswith("/web-search"):
        query_clean = query_clean[len("/web-search"):].strip()

    logger.info(f"Initiating web search for: '{query_clean}' (limit: {limit})")

    # --- 1. Tavily ---
    if _client:
        try:
            results = tavily_web_search(query_clean, limit)
            if results:
                logger.info(f"Successfully retrieved {len(results)} results via Tavily")
                return results
        except Exception as e:
            logger.warning(f"Tavily search failed: {e}")
    else:
        logger.info("TAVILY_API_KEY not set, skipping Tavily.")

    # --- Fallback: DDGS scraping backends ---
    for backend in ['lite', 'html', 'auto']:
        try:
            logger.info(f"Attempting DDGS search with backend: '{backend}'")
            results = ddgs_web_search(query_clean, backend, limit)
            if results:
                logger.info(f"Successfully retrieved {len(results)} results using backend '{backend}'")
                return results
        except Exception as e:
            logger.warning(f"DDGS search failed for backend '{backend}': {e}")

    logger.error("Web search returned no results across all attempted methods.")
    return []


def tavily_web_search(query: str, limit: int = 5) -> list[dict[str, str]]:
    resp = _client.search(query, max_results=limit, search_depth="basic")
    results = []
    for r in resp.get("results", []):
        snippet = r.get("content", "").strip()
        if len(snippet) > 280:
            snippet = snippet[:280].rsplit(" ", 1)[0] + "…"
        results.append({
            "title": r.get("title", ""),
            "url": r.get("url", ""),
            "snippet": snippet
        })
    return results

def ddgs_web_search(query: str, backend, limit: int = 5) -> list[dict[str, str]]:
    results = []
    with DDGS() as ddgs:
        for r in ddgs.text(query, backend=backend, max_results=limit):
            results.append({
                "title": r.get("title", ""),
                "url": r.get("href", ""),
                "snippet": r.get("body", "")
            })
    return results
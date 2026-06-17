"""
Small optional web search helper.

Uses DuckDuckGo's HTML endpoint so the agent can add links without requiring
another API key. Failures are non-fatal; the assistant can still answer from
the uploaded assignment context.
"""
from html.parser import HTMLParser
from urllib.parse import parse_qs, unquote, urlparse

import httpx


class _DuckParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.results: list[dict[str, str]] = []
        self._href = ""
        self._text_parts: list[str] = []
        self._in_result = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attr = dict(attrs)
        if tag == "a" and "result__a" in (attr.get("class") or ""):
            self._href = attr.get("href") or ""
            self._text_parts = []
            self._in_result = True

    def handle_data(self, data: str) -> None:
        if self._in_result:
            self._text_parts.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag == "a" and self._in_result:
            title = " ".join(" ".join(self._text_parts).split())
            url = _clean_url(self._href)
            if title and url:
                self.results.append({"title": title, "url": url})
            self._in_result = False


def _clean_url(href: str) -> str:
    if not href:
        return ""
    parsed = urlparse(href)
    if parsed.path.startswith("/l/"):
        target = parse_qs(parsed.query).get("uddg", [""])[0]
        return unquote(target)
    return href if href.startswith("http") else ""


def search_web(query: str, limit: int = 4) -> list[dict[str, str]]:
    try:
        response = httpx.get(
            "https://duckduckgo.com/html/",
            params={"q": query},
            headers={"User-Agent": "APU_Hackthletes/0.1"},
            timeout=8.0,
            follow_redirects=True,
        )
        response.raise_for_status()
    except Exception:
        return []

    parser = _DuckParser()
    parser.feed(response.text)
    deduped: list[dict[str, str]] = []
    seen: set[str] = set()
    for result in parser.results:
        if result["url"] in seen:
            continue
        seen.add(result["url"])
        deduped.append(result)
        if len(deduped) >= limit:
            break
    return deduped

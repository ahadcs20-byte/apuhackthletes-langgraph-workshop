"""
state.py — LangGraph AgentState definition
All nodes read from and write to this shared state object.
"""
from typing import TypedDict, Annotated, Sequence
import operator


class AgentState(TypedDict):
    # ── Session ─────────────────────────────────────
    session_id:    str

    # ── Inputs ──────────────────────────────────────
    user_message:  str                           # raw user input
    uploaded_files: list[str]                    # file paths on disk

    # ── Parsed content ───────────────────────────────
    brief:         str                           # extracted assignment brief
    rubric:        str                           # extracted rubric / criteria
    file_texts:    Annotated[list[str], operator.add]  # text from uploaded files
    vault_memories: str                          # user memories injected from DB

    # ── Intermediate outputs ─────────────────────────
    themes:        list[str]                     # research themes identified
    outline:       str                           # proposed document structure
    draft_text:    str                           # generated draft content
    review_notes:  str                           # rubric alignment feedback

    # ── Export artifacts ─────────────────────────────
    docx_path:     str                           # path to generated .docx
    pptx_path:     str                           # path to generated .pptx
    export_format: str                           # "doc", "slides", "both", "none"

    # ── Agent config overrides ────────────────────────
    model:         str                           # LLM model override
    search_limit:  int                           # max web results
    search_enabled: bool                         # web search on/off
    search_results: list[dict]                   # fetched web results

    # ── Routing ──────────────────────────────────────
    next_node:     str                           # name of next node to execute
    messages:      Annotated[list[str], operator.add]  # chat history (streamed to client)


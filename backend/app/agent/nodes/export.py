"""
export.py — Node 6: Generate .docx and .pptx from finalised content.
Delegates to service layer for actual file construction.
"""
from app.utils.config import OUTPUT_DIR
import os
from pathlib import Path
from app.agent.state import AgentState
from app.services.doc_generator  import build_docx
from app.services.pptx_generator import build_pptx

def run(state: AgentState) -> dict:
    session_id = state.get("session_id", "default")
    draft      = state.get("draft_text", "")
    outline    = state.get("outline",    "")
    review     = state.get("review_notes", "")

    docx_path = os.path.join(OUTPUT_DIR, f"{session_id}.docx")
    pptx_path = os.path.join(OUTPUT_DIR, f"{session_id}.pptx")

    build_docx(draft, docx_path)
    build_pptx(outline, pptx_path, draft)

    return {
        "docx_path": docx_path,
        "pptx_path": pptx_path,
        "messages":  ["[Export] Word document and slide deck generated successfully. You can now download them."],
    }

"""
export.py — Node 6: Generate .docx and/or .pptx from finalised content.
Respects the export_format flag set by the conversational pipeline:
  "doc"    -> docx only
  "slides" -> pptx only
  "both"   -> both (default)
  "none"   -> skip file generation
"""
from app.utils.config import OUTPUT_DIR
import os
from app.agent.state import AgentState
from app.services.doc_generator  import build_docx
from app.services.pptx_generator import build_pptx


def run(state: AgentState) -> dict:
    session_id    = state.get("session_id", "default")
    draft         = state.get("draft_text", "")
    outline       = state.get("outline", "")
    export_format = state.get("export_format", "both")

    docx_path = ""
    pptx_path = ""
    generated = []

    if export_format in ("doc", "both"):
        docx_path = os.path.join(OUTPUT_DIR, f"{session_id}.docx")
        build_docx(draft, docx_path)
        generated.append("Word document")

    if export_format in ("slides", "both"):
        pptx_path = os.path.join(OUTPUT_DIR, f"{session_id}.pptx")
        build_pptx(outline, pptx_path, draft)
        generated.append("slide deck")

    label = " and ".join(generated) if generated else "no files"
    return {
        "docx_path": docx_path,
        "pptx_path": pptx_path,
        "messages":  [f"[Export] {label.capitalize()} generated successfully. You can now download them."],
    }

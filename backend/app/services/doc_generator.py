"""
doc_generator.py — Build a formatted Word document (.docx) from draft content.
Uses python-docx only — no LangChain dependency.
"""
from docx import Document
from docx.shared import Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH


def build_docx(draft: str, output_path: str) -> None:
    """
    Build a Word document from markdown-ish draft text and save to output_path.
    TODO: parse proper heading levels, citations, and references list.
    """
    doc = Document()

    # ── Document styles ────────────────────────────────
    style = doc.styles["Normal"]
    style.font.name = "Calibri"
    style.font.size = Pt(11)

    # ── Title ─────────────────────────────────────────
    title = doc.add_heading("Assignment Draft", level=0)
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title.runs[0].font.color.rgb = RGBColor(0x1E, 0x29, 0x3B)

    doc.add_paragraph()  # spacer

    # ── Body: parse lines into headings / paragraphs ──
    for line in draft.splitlines():
        stripped = line.strip()
        if not stripped:
            doc.add_paragraph()
        elif stripped.startswith("## "):
            doc.add_heading(stripped[3:], level=2)
        elif stripped.startswith("# "):
            doc.add_heading(stripped[2:], level=1)
        elif stripped.startswith("---"):
            doc.add_paragraph("─" * 60)
        else:
            p = doc.add_paragraph(stripped)
            p.paragraph_format.space_after = Pt(6)

    doc.save(output_path)

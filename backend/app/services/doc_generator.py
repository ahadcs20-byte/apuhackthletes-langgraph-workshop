"""
doc_generator.py — Build a formatted Word document (.docx) from draft content.
Uses python-docx only — no LangChain dependency.
"""
import re
from docx import Document
from docx.shared import Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.oxml import OxmlElement
from app.utils.logger import get_logger

logger = get_logger(__name__)


def _add_hyperlink(paragraph, text: str, url: str):
    """Insert a clickable hyperlink run into an existing paragraph."""
    part = paragraph.part
    r_id = part.relate_to(url, "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink", is_external=True)

    hyperlink = OxmlElement("w:hyperlink")
    hyperlink.set(qn("r:id"), r_id)

    run_elem = OxmlElement("w:r")
    rpr = OxmlElement("w:rPr")

    # Blue underline style
    color = OxmlElement("w:color")
    color.set(qn("w:val"), "1155CC")
    u = OxmlElement("w:u")
    u.set(qn("w:val"), "single")
    rpr.append(color)
    rpr.append(u)
    run_elem.append(rpr)

    t = OxmlElement("w:t")
    t.text = text
    run_elem.append(t)
    hyperlink.append(run_elem)
    paragraph._p.append(hyperlink)


def _add_paragraph_with_inline(doc, text: str, space_after_pt: float = 6, hanging_indent: bool = False):
    """
    Add a paragraph that handles:
      - **bold** text
      - [link text](url) markdown hyperlinks — rendered as real Word hyperlinks
      - plain text
      - APA 7 hanging indent if requested
    """
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(space_after_pt)
    
    if hanging_indent:
        p.paragraph_format.left_indent = Pt(36)
        p.paragraph_format.first_line_indent = Pt(-36)

    # Tokenise into segments: hyperlinks, bold, plain text
    pattern = re.compile(r"\[([^\]]+)\]\((https?://[^\)]+)\)|\*\*([^*]+)\*\*")
    last = 0
    for m in pattern.finditer(text):
        # Plain text before this match
        if m.start() > last:
            p.add_run(text[last:m.start()])
        if m.group(1) is not None:
            # Markdown link [label](url)
            _add_hyperlink(p, m.group(1), m.group(2))
        else:
            # **bold**
            run = p.add_run(m.group(3))
            run.bold = True
        last = m.end()

    # Remaining plain text
    if last < len(text):
        p.add_run(text[last:])

    return p


def build_docx(draft: str, output_path: str) -> None:
    """
    Build a Word document from markdown-ish draft text and save to output_path.
    Handles:
      - <think> blocks (stripped)
      - # / ## / ### headings
      - Bare URLs (auto-linked)
      - Markdown [text](url) links (clickable hyperlinks)
      - **bold** spans
    """
    logger.info(f"Building Word document output to: {output_path}")
    # Strip Qwen <think> blocks (both closed and unclosed)
    draft = re.sub(r"<think>[\s\S]*?<\/think>", "", draft, flags=re.IGNORECASE)
    draft = re.sub(r"<think>[\s\S]*$", "", draft, flags=re.IGNORECASE).strip()
    # Convert bare URLs in reference lines to markdown link format so they get hyperlinked
    draft = re.sub(r"(?<!\()(?<!\[)(https?://[^\s\)>]+)", r"[\1](\1)", draft)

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
    in_references = False
    for line in draft.splitlines():
        stripped = line.strip()
        if not stripped:
            doc.add_paragraph()
        elif stripped.startswith("### "):
            doc.add_heading(stripped[4:], level=3)
        elif stripped.startswith("## "):
            heading_text = stripped[3:]
            doc.add_heading(heading_text, level=2)
            if "reference" in heading_text.lower():
                in_references = True
            else:
                in_references = False
        elif stripped.startswith("# "):
            heading_text = stripped[2:]
            doc.add_heading(heading_text, level=1)
            if "reference" in heading_text.lower():
                in_references = True
            else:
                in_references = False
        elif stripped.startswith("---"):
            doc.add_paragraph("─" * 60)
        else:
            _add_paragraph_with_inline(doc, stripped, space_after_pt=6, hanging_indent=in_references)

    doc.save(output_path)
    logger.info(f"Word document saved successfully to: {output_path}")

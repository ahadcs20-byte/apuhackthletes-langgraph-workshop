"""
pptx_generator.py - Build a PowerPoint slide deck from generated content.
"""
import re
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN
from pptx.util import Inches, Pt
from app.utils.logger import get_logger

logger = get_logger(__name__)


DARK_BG = RGBColor(0x0F, 0x17, 0x2A)
BRAND = RGBColor(0x25, 0x63, 0xEB)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
SUBTEXT = RGBColor(0xCB, 0xD5, 0xE1)


def build_pptx(outline: str, output_path: str, draft: str = "") -> None:
    logger.info(f"Building PowerPoint presentation output to: {output_path}")
    prs = Presentation()
    prs.slide_width = Inches(13.33)
    prs.slide_height = Inches(7.5)
    blank_layout = prs.slide_layouts[6]

    # Strip Qwen <think> blocks (both closed and unclosed)
    outline = re.sub(r"<think>[\s\S]*?<\/think>", "", outline, flags=re.IGNORECASE)
    outline = re.sub(r"<think>[\s\S]*$", "", outline, flags=re.IGNORECASE).strip()
    draft = re.sub(r"<think>[\s\S]*?<\/think>", "", draft, flags=re.IGNORECASE)
    draft = re.sub(r"<think>[\s\S]*$", "", draft, flags=re.IGNORECASE).strip()

    sections = _sections_from_draft(draft) or _sections_from_outline(outline)
    _add_title_slide(prs, blank_layout, "Assignment Presentation", "Generated from your active session")

    for title, body in sections[:10]:
        bullets = _body_to_bullets(body)
        _add_content_slide(prs, blank_layout, title, bullets)

    _add_title_slide(prs, blank_layout, "Thank You", "Questions?")
    prs.save(output_path)
    logger.info(f"PowerPoint presentation saved successfully to: {output_path}")


def _sections_from_outline(outline: str) -> list[tuple[str, str]]:
    sections: list[tuple[str, list[str]]] = []
    current_title = ""
    current_bullets: list[str] = []

    for raw in outline.splitlines():
        line = raw.strip()
        if not line:
            continue
        match = re.match(r"^(\d+(?:\.\d+)*)[.)]?\s+(.+)$", line)
        if match and "." not in match.group(1):
            if current_title:
                sections.append((current_title, current_bullets))
            current_title = match.group(2).strip()
            current_bullets = []
        else:
            cleaned = re.sub(r"^\d+(?:\.\d+)*[.)]?\s*", "", line).strip()
            current_bullets.append(cleaned)

    if current_title:
        sections.append((current_title, current_bullets))

    return [(title, "\n".join(bullets)) for title, bullets in sections]


def _sections_from_draft(draft: str) -> list[tuple[str, str]]:
    sections: list[tuple[str, list[str]]] = []
    current_title = ""
    current_lines: list[str] = []

    for raw in draft.splitlines():
        line = raw.strip()
        if line.startswith("#"):
            title = line.lstrip("#").strip()
            if current_title and current_lines:
                sections.append((current_title, current_lines))
            current_title = title
            current_lines = []
        elif line:
            current_lines.append(line)

    if current_title and current_lines:
        sections.append((current_title, current_lines))

    return [(title, "\n".join(lines)) for title, lines in sections if title.lower() not in {"draft", "references"}]


def _body_to_bullets(body: str) -> list[str]:
    sentences = re.split(r"(?<=[.!?])\s+", " ".join(body.split()))
    bullets = []
    for sentence in sentences:
        cleaned = sentence.strip("-* ")
        if 45 <= len(cleaned) <= 220:
            bullets.append(cleaned)
        if len(bullets) >= 4:
            break
    if not bullets and body.strip():
        bullets = [body.strip()[:220]]
    return bullets


def _set_bg(slide, color: RGBColor) -> None:
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = color


def _add_title_slide(prs, layout, title: str, subtitle: str) -> None:
    slide = prs.slides.add_slide(layout)
    _set_bg(slide, DARK_BG)

    txb = slide.shapes.add_textbox(Inches(1), Inches(2.35), Inches(11.33), Inches(1.4))
    tf = txb.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    run = p.add_run()
    run.text = title
    run.font.size = Pt(42)
    run.font.bold = True
    run.font.color.rgb = WHITE

    accent = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(5.5), Inches(4.05), Inches(2.33), Inches(0.06))
    accent.fill.solid()
    accent.fill.fore_color.rgb = BRAND
    accent.line.fill.background()

    txb2 = slide.shapes.add_textbox(Inches(1), Inches(4.3), Inches(11.33), Inches(0.8))
    p2 = txb2.text_frame.paragraphs[0]
    p2.alignment = PP_ALIGN.CENTER
    run2 = p2.add_run()
    run2.text = subtitle
    run2.font.size = Pt(18)
    run2.font.color.rgb = SUBTEXT


def _add_content_slide(prs, layout, title: str, bullets: list[str]) -> None:
    slide = prs.slides.add_slide(layout)
    _set_bg(slide, DARK_BG)

    heading = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.33), Inches(1.05))
    heading.fill.solid()
    heading.fill.fore_color.rgb = BRAND
    heading.line.fill.background()

    txb = slide.shapes.add_textbox(Inches(0.45), Inches(0.16), Inches(12.3), Inches(0.75))
    run = txb.text_frame.paragraphs[0].add_run()
    run.text = title[:90]
    run.font.size = Pt(23)
    run.font.bold = True
    run.font.color.rgb = WHITE

    txb2 = slide.shapes.add_textbox(Inches(0.8), Inches(1.45), Inches(11.8), Inches(5.4))
    tf2 = txb2.text_frame
    tf2.word_wrap = True

    content = bullets or ["Content will be populated from the generated draft."]
    for index, bullet in enumerate(content[:5]):
        p = tf2.paragraphs[0] if index == 0 else tf2.add_paragraph()
        p.space_before = Pt(8)
        p.level = 0
        run = p.add_run()
        run.text = f"- {bullet}"
        run.font.size = Pt(17)
        run.font.color.rgb = SUBTEXT

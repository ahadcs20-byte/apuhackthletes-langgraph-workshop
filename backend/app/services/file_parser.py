"""
file_parser.py - Extract plain text from supported assignment files.
"""
import os


class UnsupportedFileType(ValueError):
    pass


def parse_file(path: str, ext: str) -> str:
    """Dispatch to the appropriate extractor based on file extension."""
    ext = ext.lower()
    try:
        if ext == ".pdf":
            return _parse_pdf(path)
        if ext == ".docx":
            return _parse_docx(path)
        if ext == ".csv":
            return _parse_csv(path)
        if ext == ".txt":
            return _parse_txt(path)
        if ext == ".doc":
            raise UnsupportedFileType("Legacy .doc files are not supported. Please convert the file to .docx or PDF, then upload again.")
        if ext in (".png", ".jpg", ".jpeg", ".webp"):
            raise UnsupportedFileType("Image OCR is not implemented yet. Please upload a PDF, DOCX, CSV, or TXT version.")
        raise UnsupportedFileType(f"Unsupported file type: {ext}. Please upload PDF, DOCX, CSV, or TXT.")
    except UnsupportedFileType:
        raise
    except Exception as e:
        return f"[Error parsing {os.path.basename(path)}: {e}]"


def _parse_pdf(path: str) -> str:
    from pypdf import PdfReader
    reader = PdfReader(path)
    return "\n".join(page.extract_text() or "" for page in reader.pages)


def _parse_docx(path: str) -> str:
    from docx import Document
    doc = Document(path)
    return "\n".join(para.text for para in doc.paragraphs if para.text.strip())


def _parse_csv(path: str) -> str:
    import pandas as pd
    df = pd.read_csv(path)
    return (
        f"Rows: {len(df)}, Columns: {list(df.columns)}\n\n"
        f"Head:\n{df.head(10).to_string()}\n\n"
        f"Stats:\n{df.describe().to_string()}"
    )


def _parse_txt(path: str) -> str:
    with open(path, "r", encoding="utf-8", errors="replace") as fp:
        return fp.read()

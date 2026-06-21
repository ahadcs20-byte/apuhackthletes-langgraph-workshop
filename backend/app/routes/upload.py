"""
upload.py - POST /api/upload
Accepts one or more files, extracts text content, and stores resource metadata
against the active session.
"""
import os
import mimetypes
import uuid
from pathlib import Path

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse

from app.models.schemas import UploadResponse
from app.services.file_parser import UnsupportedFileType, parse_file
from app.session_store import add_message, add_upload, ensure_session, get_upload
from app.utils.config import UPLOAD_DIR

router = APIRouter(tags=["upload"])

SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".csv", ".txt"}


@router.post("/upload", response_model=UploadResponse)
async def upload(
    files: list[UploadFile] = File(...),
    session_id: str = Form(...),
    record_message: bool = Form(False),
):
    Path(UPLOAD_DIR).mkdir(parents=True, exist_ok=True)
    ensure_session(session_id)
    filenames: list[str] = []
    all_text: list[str] = []

    for f in files:
        ext = os.path.splitext(f.filename or "file")[1].lower()
        if ext not in SUPPORTED_EXTENSIONS:
            detail = "Legacy .doc files must be converted to .docx or PDF before upload." if ext == ".doc" else f"Unsupported file type: {ext or 'unknown'}."
            raise HTTPException(
                status_code=415,
                detail=f"{detail} Supported files: PDF, DOCX, CSV, TXT.",
            )

        dest = os.path.join(UPLOAD_DIR, f"{session_id}_{uuid.uuid4().hex}{ext}")

        content = await f.read()
        with open(dest, "wb") as fp:
            fp.write(content)

        try:
            text = parse_file(dest, ext)
        except UnsupportedFileType as exc:
            raise HTTPException(status_code=415, detail=str(exc)) from exc

        if not text.strip() or text.startswith("[Error parsing"):
            raise HTTPException(
                status_code=422,
                detail=f"Could not extract readable text from {f.filename}. Please upload a text-based PDF/DOCX or paste the content into chat.",
            )
        filename = f.filename or dest
        all_text.append(text)
        filenames.append(filename)
        add_upload(session_id, filename, dest, text)

    if record_message and filenames:
        add_message(session_id, "user", f"Attached files: {', '.join(filenames)}")

    combined = "\n\n---\n\n".join(all_text)
    summary = combined[:500] + "..." if len(combined) > 500 else combined

    return UploadResponse(filenames=filenames, summary=summary)


@router.delete("/upload")
async def delete_upload(session_id: str, path: str):
    from app.session_store import delete_upload as store_delete_upload
    store_delete_upload(session_id, path)
    return {"status": "success"}


@router.get("/upload/file")
async def preview_upload(session_id: str, path: str):
    upload = get_upload(session_id, path)
    if not upload or not os.path.exists(upload["path"]):
        raise HTTPException(status_code=404, detail="Uploaded file not found.")
    return FileResponse(
        upload["path"],
        filename=upload["filename"],
        media_type=mimetypes.guess_type(upload["filename"])[0] or "application/octet-stream",
        headers={
        "Content-Disposition": f'inline; filename="{upload["filename"]}"'
    }
    )

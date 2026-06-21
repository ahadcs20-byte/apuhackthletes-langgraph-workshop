"""
export.py — GET /api/export/{session_id}/{format}
Streams the generated .docx or .pptx file as a download.
"""
import os
from pathlib import Path
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from typing import Literal

from app.utils.config import OUTPUT_DIR

router = APIRouter(tags=["export"])

@router.get("/export/{session_id}/{fmt}")
async def export_file(
    session_id: str,
    fmt: Literal["docx", "pptx"],
):
    path = os.path.join(OUTPUT_DIR, f"{session_id}.{fmt}")

    if not os.path.exists(path):
        raise HTTPException(
            status_code=404,
            detail=f"No {fmt} found for session '{session_id}'. Run /api/chat first.",
        )

    media_types = {
        "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    }

    return FileResponse(
        path=path,
        media_type=media_types[fmt],
        filename=f"deliverable_output.{fmt}",
    )

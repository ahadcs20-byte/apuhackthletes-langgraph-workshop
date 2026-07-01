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
from app.utils.logger import get_logger

logger = get_logger(__name__)

router = APIRouter(tags=["export"])

@router.get("/export/{session_id}/{fmt}")
async def export_file(
    session_id: str,
    fmt: Literal["docx", "pptx"],
):
    logger.info(f"Export file download requested for session: {session_id}, format: {fmt}")
    path = os.path.join(OUTPUT_DIR, f"{session_id}.{fmt}")

    if not os.path.exists(path):
        logger.warning(f"Export file not found at path: {path}")
        raise HTTPException(
            status_code=404,
            detail=f"No {fmt} found for session '{session_id}'. Run /api/chat first.",
        )

    media_types = {
        "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    }

    logger.info(f"Delivering file download for session {session_id} in {fmt} format")
    return FileResponse(
        path=path,
        media_type=media_types[fmt],
        filename=f"deliverable_output.{fmt}",
    )

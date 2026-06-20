"""
schemas.py — Pydantic request/response models
"""
from pydantic import BaseModel, Field
from typing import Literal
from datetime import datetime


class ChatRequest(BaseModel):
    message:    str    = Field(..., min_length=1, description="User message text")
    session_id: str    = Field(..., description="Anonymous session identifier")
    model:      str | None = Field(default=None, description="Groq model override")
    memory_limit: int | None = Field(default=8, description="Chat memory limit")
    memory_truncate: int | None = Field(default=900, description="Chat memory character crop limit")
    search_limit: int | None = Field(default=4, description="Web search results limit")
    search_enabled: bool | None = Field(default=True, description="Web search toggle")



class UploadResponse(BaseModel):
    filenames: list[str]
    summary:   str


class ExportResponse(BaseModel):
    download_url: str


class WorkflowStage(BaseModel):
    stage:  Literal["intake", "research", "structure", "draft", "review", "export"]
    status: Literal["pending", "active", "done", "error"] = "pending"
    detail: str = ""


class SessionState(BaseModel):
    session_id:  str
    created_at:  datetime = Field(default_factory=datetime.utcnow)
    stages:      list[WorkflowStage] = []
    has_doc:     bool = False
    has_pptx:    bool = False

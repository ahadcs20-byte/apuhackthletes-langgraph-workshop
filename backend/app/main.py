"""
main.py — FastAPI application entry point
Run with: uvicorn app.main:app --reload --port 8000
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv
import os

load_dotenv()

from app.routes import chat, upload, export, sessions

DEFAULT_GROQ_MODEL = "qwen/qwen3-32b"

app = FastAPI(
    title="AI Assignment Helper API",
    description="AI Assignment Helper powered by LangGraph + Groq",
    version="0.1.0",
)

# ── CORS ──────────────────────────────────────────────────
FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[FRONTEND_ORIGIN, "http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Routers ───────────────────────────────────────────────
app.include_router(chat.router,     prefix="/api")
app.include_router(upload.router,   prefix="/api")
app.include_router(export.router,   prefix="/api")
app.include_router(sessions.router, prefix="/api")


@app.get("/health", tags=["health"])
async def health():
    return {
        "status": "ok",
        "version": "0.1.1",
        "groq_model": os.getenv("GROQ_MODEL", DEFAULT_GROQ_MODEL),
        "groq_key_loaded": bool(os.getenv("GROQ_API_KEY")),
    }

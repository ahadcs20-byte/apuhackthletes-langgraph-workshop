# Hackthletes Backend

Intelligent assignment helper agent backend built on **FastAPI** + **LangGraph** + **Groq**.

## Quick Start (using uv)

Ensure you have [uv](https://github.com/astral-sh/uv) installed.

### 1. Sync Dependencies

```bash
uv sync
```

### 2. Configure Environment

Create a `.env` file in this directory and populate your keys:

```env
GROQ_API_KEY=gsk_...
GROQ_MODEL=llama-3.3-70b-versatile
FRONTEND_ORIGIN=http://localhost:5173
```

### 3. Start Dev Server

```bash
uv run uvicorn app.main:app --reload --port 8000
```

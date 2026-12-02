# Hackthletes - AI Assignment Helper

Hackthletes is an AI-powered assignment helper that can work with prompts, rubrics, notes, and uploaded resources to produce structured academic drafts and exportable deliverables.

The project is split into two apps:

- `backend/` - FastAPI API powered by LangGraph, Groq, file parsing, and document export tools.
- `frontend/` - React, TypeScript, Vite, and TailwindCSS web interface.

## Features

- Chat-based assignment workflow.
- Upload support for PDF, DOCX, CSV, and TXT files.
- Web-assisted research through Tavily when configured.
- AI drafting, review, and refinement pipeline.
- Export generated work as Word documents or PowerPoint decks.

## Tech Stack

| Layer | Tech |
| --- | --- |
| Frontend | React, Vite, TypeScript, TailwindCSS |
| Backend | FastAPI, LangGraph |
| LLM | Groq |
| Search | Tavily |
| Parsing | pypdf, python-docx, pandas, openpyxl |
| Export | python-docx, python-pptx |
| Python tooling | uv |

## Prerequisites

- Node.js 18 or newer.
- npm.
- Python 3.11 or newer.
- uv for Python dependency management.
- Groq API key.
- Tavily API key if web search is required.

## Backend Setup

From the project root:

```bash
cd backend
```

Install `uv` if it is not already installed:

```bash
pip install uv
```

Alternative installers are available in the official uv documentation: https://docs.astral.sh/uv/getting-started/installation/

Create your environment file from the example:

```bash
cp .env.example .env
```

On Windows PowerShell, use:

```powershell
Copy-Item .env.example .env
```

Update `.env` with your keys:

```env
GROQ_API_KEY=your_groq_api_key_here
GROQ_MODEL=qwen/qwen3-32b
FRONTEND_ORIGIN=http://localhost:5173
TAVILY_API_KEY=your_tavily_api_key
```

Install backend dependencies:

```bash
uv sync
```

Start the backend API:

```bash
uv run uvicorn app.main:app --reload --port 8000
```

Useful backend URLs:

- API docs: http://localhost:8000/docs
- Health check: http://localhost:8000/health

## Frontend Setup

Open a second terminal from the project root:

```bash
cd frontend
npm install
```

Create or update `frontend/.env`:

```env
VITE_API_URL=http://127.0.0.1:8000
```

Start the frontend:

```bash
npm run dev
```

Open the app at http://localhost:5173.

## Common Development Commands

Backend:

```bash
cd backend
uv sync
uv run uvicorn app.main:app --reload --port 8000
```

Frontend:

```bash
cd frontend
npm run dev
npm run build
npm run lint
```

## API Overview

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Check API health and configured model status. |
| `POST` | `/api/chat` | Send a chat message and receive a streamed response. |
| `POST` | `/api/upload` | Upload assignment resources for a session. |
| `DELETE` | `/api/upload` | Remove an uploaded resource from a session. |
| `GET` | `/api/upload/file` | Preview an uploaded resource. |
| `GET` | `/api/export/{session_id}/{fmt}` | Download generated `docx` or `pptx` output. |

## Project Structure

```text
Hackthletes/
  backend/
    app/
      agent/       # LangGraph workflow and nodes
      models/      # API schemas
      routes/      # FastAPI routes
      services/    # parsing, search, and export services
      utils/       # config, LLM, logging helpers
    pyproject.toml
    uv.lock
  frontend/
    src/
    package.json
```

## Notes

- Keep backend secrets in `backend/.env`; do not commit real API keys.
- The frontend reads the API URL from `VITE_API_URL`.
- The backend allows the frontend origin configured through `FRONTEND_ORIGIN`.

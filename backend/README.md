# Hackthletes Backend

FastAPI backend for the Hackthletes AI Assignment Helper. It handles chat streaming, file uploads, LangGraph workflow execution, Groq model calls, optional Tavily web search, and document exports.

## Prerequisites

- Python 3.11 or newer.
- uv.
- Groq API key.
- Tavily API key if web search is needed.

## Install uv

If `uv` is not installed yet, install it with pip:

```bash
pip install uv
```

You can also use the official uv installer for your operating system: https://docs.astral.sh/uv/getting-started/installation/

Check the installation:

```bash
uv --version
```

## Setup

From this `backend/` directory, create your local environment file:

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Edit `.env` and fill in the required values:

```env
GROQ_API_KEY=your_groq_api_key_here
GROQ_MODEL=qwen/qwen3-32b
FRONTEND_ORIGIN=http://localhost:5173
TAVILY_API_KEY=your_tavily_api_key
```

Install dependencies:

```bash
uv sync
```

## Run the API

```bash
uv run uvicorn app.main:app --reload --port 8000
```

Useful URLs:

- API docs: http://localhost:8000/docs
- Health check: http://localhost:8000/health

## API Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Check API status and loaded model configuration. |
| `POST` | `/api/chat` | Send a chat message and receive a streamed response. |
| `POST` | `/api/upload` | Upload PDF, DOCX, CSV, or TXT files for a session. |
| `DELETE` | `/api/upload` | Delete an uploaded file from a session. |
| `GET` | `/api/upload/file` | Preview an uploaded file. |
| `GET` | `/api/export/{session_id}/{fmt}` | Download generated `docx` or `pptx` output. |

## Development

Run tests if/when test files are added:

```bash
uv run pytest
```

The main application entry point is `app/main.py`.

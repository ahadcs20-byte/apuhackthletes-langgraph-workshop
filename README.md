# Hackathlete — AI Assignment Helper

> Intelligent assignment helper agent built on **LangGraph** + **Groq**.  
> Upload a brief, rubric, or draft → get a polished Word document and slide deck.

---

## Stack

| Layer | Tech |
|---|---|
| Frontend | React + Vite + TypeScript + TailwindCSS v3 |
| Backend | FastAPI + LangGraph |
| LLM | Groq API (`llama-3.3-70b-versatile`) |
| Docs | python-docx, python-pptx |
| Parsing | pypdf, python-docx, pandas |

---

## Quick Start

### 1. Backend

```bash
cd backend
uv sync
uvicorn app.main:app --reload --port 8000
```

Swagger UI: http://localhost:8000/docs

### 2. Frontend

```bash
cd frontend
npm run dev
```

App: http://localhost:5173

---

## Workflow

```
INTAKE → RESEARCH → STRUCTURE → DRAFT → REVIEW → EXPORT
```

1. **Intake** — parse brief, rubric, word count from message + uploads
2. **Research** — extract themes from PDFs/CSVs using Groq
3. **Structure** — propose outline aligned to rubric weightings
4. **Draft** — generate full content at appropriate academic level
5. **Review** — rubric alignment check; auto-revise if below threshold
6. **Export** — produce `.docx` + `.pptx`, available for download

---

## API Endpoints

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/chat` | Send message, stream SSE response |
| `POST` | `/api/upload` | Upload PDF / DOCX / CSV / image |
| `GET` | `/api/export/{session_id}/docx` | Download Word doc |
| `GET` | `/api/export/{session_id}/pptx` | Download slide deck |
| `GET` | `/health` | Health check |

---

## Environment Variables

**Backend** (`.env`):
```
GROQ_API_KEY=your_key_here
GROQ_MODEL=llama3-70b-8192
FRONTEND_ORIGIN=http://localhost:5173
```

**Frontend** (`.env`):
```
VITE_API_URL=http://localhost:8000
```

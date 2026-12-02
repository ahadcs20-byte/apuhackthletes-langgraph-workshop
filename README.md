# Hackthletes: AI Assignment Helper

**A team-built, full-stack AI application that takes a user's prompt, rubric, notes and uploaded files, researches the web, and produces a structured draft that can be exported as Word or PowerPoint.**

Hackthletes is split into two apps: a **FastAPI backend** that runs a multi-step **LangGraph** agent workflow on Groq-hosted models, and a **React + TypeScript** frontend that streams the response to the user.

## Team

Hackthletes was built by a team of three.

| Member | Role |
|---|---|
| [Your name] | Idea, planning, product structure, map simulation design (see [My Contribution](#10-my-contribution)) |
| [Teammate 1] | [Their part, for example AI integration and agent workflow] |
| [Teammate 2] | [Their part] |

> **Responsible use:** Hackthletes is a drafting and structuring aid. Users are responsible for following their institution's academic integrity policies.

## 1. Problem

Producing a strong academic draft means combining the task prompt, the marking rubric, lecture notes, reference files and outside research, then turning all of it into a structured document. Generic chatbots do not hold all of that context at once and do not produce finished files.

Hackthletes takes those inputs together, runs them through a draft, review and refine pipeline, and returns a document the user can download.

## 2. Features

- Chat-based assignment workflow
- Upload support for PDF, DOCX, CSV and TXT files
- Web-assisted research through Tavily when configured
- AI drafting, review and refinement pipeline built on LangGraph
- Streamed responses
- Export of generated work as Word documents or PowerPoint decks
- [Map simulation feature: add a one-line description here]

## 3. Architecture

```mermaid
flowchart TD
    U[User] --> F[React + TypeScript Frontend]
    F -->|POST /api/upload| UP[Upload route]
    UP --> P[Parsing service: PDF, DOCX, CSV, TXT]
    P --> S[(Session resources)]
    F -->|POST /api/chat| C[Chat route]
    C --> G[LangGraph agent workflow]
    S --> G
    G --> W[Tavily web search]
    G --> L[Groq LLM]
    W --> G
    L --> G
    G -->|streamed response| F
    F -->|GET /api/export/session_id/fmt| X[Export service]
    X --> D[Word or PowerPoint file]
```

| Component | Responsibility |
|---|---|
| Frontend (`frontend/`) | Chat interface, file upload and preview, export download. Reads the API address from `VITE_API_URL` |
| Chat route | Receives the user's message and returns a streamed response |
| LangGraph workflow (`backend/app/agent/`) | Orchestrates the multi-step drafting, review and refinement process |
| Parsing service | Extracts text from uploaded files |
| Search service | Runs web research through Tavily when an API key is configured |
| Export service | Builds `.docx` and `.pptx` files from the generated work |
| Config and LLM utilities | Load environment settings and connect to Groq |

## 4. How It Works

1. **The user uploads resources** (prompt, rubric, notes, reference files). Each file is parsed into text and stored against the session.
2. **The user sends a message** in the chat.
3. **The chat route starts the LangGraph workflow**, passing the message, the conversation and the session's resources.
4. **The workflow researches, drafts, reviews and refines.** Web research runs through Tavily if a key is configured, and the model produces and improves the draft.
5. **The response streams back** to the browser as it is generated.
6. **The user exports the result** as a Word document or PowerPoint deck.

## 5. Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript, Vite, TailwindCSS |
| Backend | FastAPI, LangGraph |
| LLM | Groq |
| Search | Tavily |
| File parsing | pypdf, python-docx, pandas, openpyxl |
| Export | python-docx, python-pptx |
| Python tooling | uv |

## 6. Running Hackthletes Locally

This guide assumes you have never done this before. Follow every step in order. It works on **Windows**, **macOS** and **Linux**. You will type commands into a **terminal** (a window where you type instructions and press **Enter**).

### Step 1: Open a terminal

- **Windows:** press the **Windows key**, type `PowerShell`, press **Enter**.
- **macOS:** press **Command (⌘) + Space**, type `Terminal`, press **Enter**.
- **Linux:** press **Ctrl + Alt + T**, or search your applications menu for `Terminal`.

### Step 2: Install Node.js, Python and Git

You need **Node.js 18+**, **Python 3.11+** and **Git**.

**Windows**
```powershell
winget install OpenJS.NodeJS.LTS
winget install Python.Python.3.12
winget install Git.Git
```
Or download them manually from nodejs.org, python.org (tick **Add python.exe to PATH**) and git-scm.com. Then **close PowerShell and open it again**.

**macOS**
```bash
brew install node python git
```
Or download the installers from nodejs.org and python.org. Then close and reopen Terminal.

**Linux (Ubuntu / Debian)**
```bash
sudo apt update
sudo apt install -y git curl python3 python3-pip python3-venv
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
```
Close the terminal, open a new one, then run `nvm install --lts`.

**Linux (Fedora):** `sudo dnf install -y nodejs npm git python3 python3-pip`
**Linux (Arch / CachyOS):** `sudo pacman -S --needed nodejs npm git python python-pip`

### Step 3: Check everything installed

```bash
node -v
npm -v
python --version
git --version
```

`node -v` must show v18 or higher and `python --version` must show 3.11 or higher. On macOS and Linux, use `python3` if `python` is not found. "Command not found" means the program is missing or the terminal was not reopened.

### Step 4: Install uv

```bash
pip install uv
uv --version
```

On macOS and Linux, use `pip3` or `python3 -m pip` if `pip` fails. Other methods: https://docs.astral.sh/uv/getting-started/installation/

### Step 5: Download the project

```bash
git clone <repository-url>
cd Hackthletes
```

Running `ls` (macOS/Linux) or `dir` (Windows) should show the `backend` and `frontend` folders.

### Step 6: Get your API keys

- **Groq key (required):** sign in at **https://console.groq.com**, open **API Keys**, click **Create API Key** and copy it.
- **Tavily key (optional, for web research):** sign in at **https://tavily.com** and copy the key from your dashboard.

> Keep keys secret. Never post them, put them in code, or upload them to GitHub.

### Step 7: Set up and start the backend (first terminal)

```bash
cd backend
```

Copy the example settings file:

- **Windows:** `Copy-Item .env.example .env`
- **macOS / Linux:** `cp .env.example .env`

Open `.env` (Windows: `notepad .env`, macOS/Linux: `nano .env`) and fill it in:

```env
GROQ_API_KEY=your_groq_api_key_here
GROQ_MODEL=qwen/qwen3-32b
FRONTEND_ORIGIN=http://localhost:5173
TAVILY_API_KEY=your_tavily_api_key
```

No spaces around `=` and no quotation marks. Without a Tavily key the app runs, but web research is unavailable.

Install the packages and start the server:

```bash
uv sync
uv run uvicorn app.main:app --reload --port 8000
```

Leave this terminal open. Check it at **http://localhost:8000/health** and **http://localhost:8000/docs**.

### Step 8: Set up and start the frontend (second terminal)

Open a **new** terminal, then:

```bash
cd Hackthletes/frontend
npm install
```

Create `frontend/.env` containing exactly:

```env
VITE_API_URL=http://127.0.0.1:8000
```

Start it:

```bash
npm run dev
```

### Step 9: Open the app

Go to **http://localhost:5173**. Both terminals must stay running.

### Step 10: Stop and start again

Press **Ctrl + C** in each terminal to stop. To start again, run `uv run uvicorn app.main:app --reload --port 8000` in `backend/` and `npm run dev` in `frontend/`. You do not need to reinstall.

### Troubleshooting

| Problem | What to do |
|---|---|
| `node`, `python`, `git` or `uv` not found | Close the terminal and open a new one. If it persists, reinstall |
| Windows: Python not found after install | Reinstall Python and tick **Add python.exe to PATH** |
| `uv sync` fails | Check `python --version` is 3.11+ and your internet connection, then retry |
| Windows: "running scripts is disabled" | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, or use Command Prompt |
| `/health` does not load | The backend is not running, or you are in the wrong folder |
| Port already in use | Use another port and update `VITE_API_URL` (backend) or `FRONTEND_ORIGIN` (frontend) to match |
| CORS or network error in the browser | `FRONTEND_ORIGIN` must match the browser address exactly. Restart the backend after changes |
| 401 or invalid key error | Create a new Groq key and update `backend/.env` |
| Model not found | Groq's model list changes. Choose a current model and update `GROQ_MODEL` |
| Changed `.env` but nothing changed | Restart the server. Settings load only at startup |

## 7. API Overview

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | API health and configured model status |
| `POST` | `/api/chat` | Send a chat message and receive a streamed response |
| `POST` | `/api/upload` | Upload assignment resources for a session |
| `DELETE` | `/api/upload` | Remove an uploaded resource from a session |
| `GET` | `/api/upload/file` | Preview an uploaded resource |
| `GET` | `/api/export/{session_id}/{fmt}` | Download generated `docx` or `pptx` output |

## 8. Project Structure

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

## 9. Security Notes

- Secrets live in `backend/.env` and are never committed.
- The backend only accepts browser requests from the origin set in `FRONTEND_ORIGIN`.
- The frontend reads the API address from `VITE_API_URL`.

## 10. My Contribution

This was a team project, and I did **not** implement the AI integration (the LangGraph agent, Groq and Tavily connections), which was built by [teammate names].

My work was:

- **Idea and concept:** [one sentence on the problem and what you proposed]
- **Planning:** [for example, scope, feature list, task split, timeline]
- **Structuring:** [for example, the app's workflow, user flow or page structure]
- **Map simulation design:** [describe what it is and what you designed, for example the logic, layout or data it shows]

[Add file names, screens or documents that show your work, for example `docs/...` or `frontend/src/...`.]

I can explain how the full system works end to end, including the parts I did not build: uploads are parsed per session, the chat route runs the agent workflow with the session's context, and the response is streamed to the frontend and exported through the export service.

## 11. Roadmap

- [ ] Automated tests for the API routes and the parsing and export services
- [ ] An evaluation set that scores draft quality against rubrics
- [ ] Defence against prompt injection from uploaded files and web results
- [ ] Persistent storage for sessions and uploads
- [ ] Docker and Docker Compose for one-command setup
- [ ] A public demo

---

Hackthletes is a team project exploring multi-step LLM agent workflows and document generation.

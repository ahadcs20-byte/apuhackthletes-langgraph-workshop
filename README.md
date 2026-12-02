# Hackthletes: AI Assignment Helper

**A full-stack LLM agent application that reads a user's prompt, rubric, notes and uploaded files, researches the web, and produces a structured draft that can be exported as Word or PowerPoint.**

Hackthletes is built as two apps: a **FastAPI backend** that runs a multi-step **LangGraph** agent workflow on Groq-hosted models, and a **React + TypeScript** frontend that streams the agent's response to the user.

## Highlights

| What it demonstrates | How |
|---|---|
| **Multi-step agent workflow** | A LangGraph pipeline drafts, reviews and refines output instead of making a single LLM call |
| **Tool use** | Web research through Tavily when configured, plus file parsing and document export tools |
| **File ingestion** | Uploads in PDF, DOCX, CSV and TXT are parsed and used as context for the session |
| **Streaming API** | `/api/chat` streams the response to the browser as it is generated |
| **Structured deliverables** | Generated work is exported as a `.docx` or `.pptx` file |
| **Clean separation of concerns** | Agent, schemas, routes, services and utilities live in separate modules |
| **Typed, documented API** | FastAPI schemas with auto-generated interactive docs at `/docs` |
| **Secret handling** | API keys are read from environment files and never committed |

## 1. Problem

Producing a strong academic draft means juggling the task prompt, the marking rubric, lecture notes, reference files and outside research, then turning all of it into a structured document. Generic chatbots do not hold all of that context at once and do not produce finished files.

Hackthletes takes those inputs together, runs them through a draft, review and refine pipeline, and returns a document the user can download.

> **Responsible use:** Hackthletes is built as a drafting and structuring aid. Users are responsible for following their institution's academic integrity policies.

## 2. Architecture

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
| Parsing service | Extracts text from uploaded PDF, DOCX, CSV and TXT files |
| Search service | Runs web research through Tavily when an API key is configured |
| Export service | Builds `.docx` (python-docx) and `.pptx` (python-pptx) files from the generated work |
| Config and LLM utilities | Load environment settings and connect to Groq |

## 3. How It Works

1. **The user opens a session** and uploads resources (prompt, rubric, notes, reference files). Each file is parsed into text and stored against that session.
2. **The user sends a message** in the chat, for example "Write a 1,500-word report using this rubric."
3. **The chat route starts the LangGraph workflow**, passing the message, the conversation and the session's parsed resources.
4. **The workflow researches, drafts, reviews and refines.** Web research runs through Tavily if a key is configured. The model then produces a draft, reviews it against the task and rubric, and refines it.
5. **The response streams back** to the browser as it is generated, so the user sees text appear instead of waiting for the full result.
6. **The user exports the result.** The export route turns the generated work into a Word document or PowerPoint deck for download.

Using a graph workflow instead of one prompt gives each step a single job and lets later steps correct earlier ones.

## 4. Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript, Vite, TailwindCSS |
| Backend | FastAPI, LangGraph |
| LLM | Groq |
| Search | Tavily |
| File parsing | pypdf, python-docx, pandas, openpyxl |
| Export | python-docx, python-pptx |
| Python tooling | uv |

## 5. Running Hackthletes Locally

This guide assumes you have never done this before. Follow every step in order. It works on **Windows**, **macOS** and **Linux**.

### Step 0: What you are about to do

1. Install **Node.js** (runs the frontend), **Python** (runs the backend) and **Git** (downloads the code).
2. Download the project.
3. Get a free **Groq key** (and optionally a **Tavily key**).
4. Put the keys in two small files.
5. Start the backend in one terminal and the frontend in a second terminal.
6. Open the app in your browser.

You will type commands into a **terminal**, a window where you type instructions and press **Enter**. Lines starting with `#` are notes for you. Do not type them.

---

### Step 1: Open a terminal

**Windows:** press the **Windows key**, type `PowerShell`, press **Enter**.
**macOS:** press **Command (⌘) + Space**, type `Terminal`, press **Enter**.
**Linux:** press **Ctrl + Alt + T**, or search your applications menu for `Terminal`.

---

### Step 2: Install Node.js, Python and Git

You need **Node.js 18 or newer**, **Python 3.11 or newer** and **Git**.

#### Windows

**Option A: clicking**
1. Go to **https://nodejs.org**, click the green **LTS** button, open the downloaded file and click **Next** until it finishes.
2. Go to **https://www.python.org/downloads/**, click the yellow **Download Python** button and open the file. **Tick the box "Add python.exe to PATH" on the first screen**, then click **Install Now**.
3. Go to **https://git-scm.com/download/win**, open the download and click **Next** until it finishes.

**Option B: typing**

```powershell
winget install OpenJS.NodeJS.LTS
winget install Python.Python.3.12
winget install Git.Git
```

**IMPORTANT:** close PowerShell completely and open it again, or the new programs will not be found.

#### macOS

1. Go to **https://nodejs.org**, download the **LTS** `.pkg` and install it.
2. Go to **https://www.python.org/downloads/**, download and install the latest Python 3.
3. In Terminal, type `git --version`. If a box asks to install "command line developer tools", click **Install**.

With Homebrew: `brew install node python git`

**IMPORTANT:** close Terminal (**Command + Q**) and open it again.

#### Linux

You will be asked for your password. Nothing appears while you type it. That is normal.

**Ubuntu / Debian / Linux Mint**

```bash
sudo apt update
sudo apt install -y git curl python3 python3-pip python3-venv
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
```

Close the terminal, open a new one, then run:

```bash
nvm install --lts
```

**Fedora**

```bash
sudo dnf install -y nodejs npm git python3 python3-pip
```

**Arch / Manjaro / CachyOS**

```bash
sudo pacman -S --needed nodejs npm git python python-pip
```

---

### Step 3: Check everything installed

Open a **fresh** terminal and run these one at a time:

```bash
node -v
npm -v
python --version
git --version
```

- `node -v` must show **v18 or higher**.
- `python --version` must show **3.11 or higher**. On macOS and Linux, if `python` is not found, try `python3 --version` and use `python3` wherever this guide says `python`.
- "command not found" or "not recognized" means the program is missing or the terminal was not reopened. Go back to Step 2.

---

### Step 4: Install uv

`uv` installs the backend's Python packages.

```bash
pip install uv
```

On macOS and Linux, if that fails, use `pip3 install uv` or `python3 -m pip install uv`. Check it worked:

```bash
uv --version
```

Other install methods: https://docs.astral.sh/uv/getting-started/installation/

---

### Step 5: Download the project

```bash
git clone <your-repository-url>
cd Hackthletes
```

Replace `<your-repository-url>` with your repository's address. Check you are inside the right folder: **Windows** `dir`, **macOS / Linux** `ls`. You should see two folders: `backend` and `frontend`.

---

### Step 6: Get your API keys

**Groq key (required)**
1. Go to **https://console.groq.com** and sign in.
2. Open **API Keys** and click **Create API Key**.
3. Name it `hackthletes`, click **Submit**, and copy the key now. You may not see it again.

**Tavily key (optional, for web research)**
1. Go to **https://tavily.com** and sign in.
2. Copy the API key from your dashboard.

> **Keep keys secret.** Never post them, never put them in code, and never upload them to GitHub.

---

### Step 7: Set up the backend (first terminal)

Go into the backend folder:

```bash
cd backend
```

Copy the example settings file.

**Windows (PowerShell)**

```powershell
Copy-Item .env.example .env
```

**macOS / Linux**

```bash
cp .env.example .env
```

Open `.env` in an editor and fill in your keys.

**Windows:** `notepad .env`
**macOS / Linux:** `nano .env` (save with **Ctrl + O**, **Enter**, exit with **Ctrl + X**)

```env
GROQ_API_KEY=your_groq_api_key_here
GROQ_MODEL=qwen/qwen3-32b
FRONTEND_ORIGIN=http://localhost:5173
TAVILY_API_KEY=your_tavily_api_key
```

Rules: no spaces around `=` and no quotation marks. Without a Tavily key the app still runs, but web research is unavailable.

Install the backend packages (this can take a few minutes):

```bash
uv sync
```

Start the backend:

```bash
uv run uvicorn app.main:app --reload --port 8000
```

You should see a line saying the server is running on `http://127.0.0.1:8000`. **Leave this terminal open.**

Check it works by opening these in your browser:
- Health check: **http://localhost:8000/health**
- Interactive API docs: **http://localhost:8000/docs**

---

### Step 8: Set up the frontend (second terminal)

Open a **new** terminal window (Step 1), then go to the project folder and into `frontend`:

```bash
cd Hackthletes/frontend
```

If that path is not found, you cloned the project somewhere else. `cd` to wherever you cloned it first.

Install the packages:

```bash
npm install
```

Wait 1 to 5 minutes. Lots of text will scroll by. That is normal.

Create `frontend/.env` containing exactly:

```env
VITE_API_URL=http://127.0.0.1:8000
```

**Windows:** `notepad .env`  **macOS / Linux:** `nano .env`

Start the frontend:

```bash
npm run dev
```

---

### Step 9: Open the app

Go to **http://localhost:5173** in your browser. Upload a file, send a message and try an export.

You need **both terminals running** at the same time.

---

### Step 10: Stop and start again later

- **Stop:** click each terminal and press **Ctrl + C** (Control on Mac too).
- **Start again:**
  1. Terminal 1: `cd Hackthletes/backend` then `uv run uvicorn app.main:app --reload --port 8000`
  2. Terminal 2: `cd Hackthletes/frontend` then `npm run dev`
  3. Open http://localhost:5173

You do not need to repeat the install steps.

---

### If something goes wrong

| Problem | What to do |
|---|---|
| `node`, `python`, `git` or `uv` "not found" | Close the terminal and open a new one. If it persists, reinstall (Step 2) |
| Windows: Python not found after installing | Reinstall Python and tick **Add python.exe to PATH** |
| `uv sync` fails | Check `python --version` is 3.11+, check your internet connection, run it again |
| Windows: "running scripts is disabled" | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, or use Command Prompt (`cmd`) |
| `/health` page does not load | The backend is not running or you are in the wrong folder. Repeat Step 7 |
| Port 8000 already in use | Run the backend on another port (for example `--port 8001`) and update `VITE_API_URL` to match |
| Port 5173 already in use | Vite will offer another port. Update `FRONTEND_ORIGIN` in `backend/.env` to match, and restart the backend |
| Browser shows a CORS or network error | `FRONTEND_ORIGIN` must match the address in your browser exactly. Restart the backend after any `.env` change |
| 401 or invalid key error | The Groq key is wrong. Create a new key and update `backend/.env` |
| Model not found or deprecated error | Groq's available models change. Pick a current model from Groq's model list and update `GROQ_MODEL` |
| Changed `.env` but nothing changed | Restart that server. Settings are only read at startup |
| `.env` file not visible | Dot-files are hidden. **Windows:** `dir -Force`. **macOS / Linux:** `ls -a` |

## 6. API Overview

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | API health and configured model status |
| `POST` | `/api/chat` | Send a chat message and receive a streamed response |
| `POST` | `/api/upload` | Upload assignment resources for a session |
| `DELETE` | `/api/upload` | Remove an uploaded resource from a session |
| `GET` | `/api/upload/file` | Preview an uploaded resource |
| `GET` | `/api/export/{session_id}/{fmt}` | Download generated `docx` or `pptx` output |

## 7. Development Commands

**Backend**

```bash
cd backend
uv sync
uv run uvicorn app.main:app --reload --port 8000
```

**Frontend**

```bash
cd frontend
npm run dev
npm run build
npm run lint
```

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

## 9. Security and Configuration Notes

- Secrets live in `backend/.env` and are never committed. Confirm `.env` is listed in `.gitignore`.
- The backend only accepts browser requests from the origin set in `FRONTEND_ORIGIN`.
- The frontend reads the API address from `VITE_API_URL`.

## 10. Limitations and Roadmap

Current limitations and planned improvements:

- [ ] Add automated tests for the API routes and the parsing and export services
- [ ] Add an evaluation set that scores draft quality against rubrics, so changes to prompts or models can be measured
- [ ] Treat uploaded files and web results as untrusted input (defend against prompt injection)
- [ ] Add structured-output validation for model responses
- [ ] Add persistent storage for sessions and uploads
- [ ] Add Docker and Docker Compose for one-command setup
- [ ] Deploy a public demo
- [ ] Add authentication and rate limiting

## 11. My Contribution

[Fill in: what you built. For example: "I designed the LangGraph workflow, built the FastAPI routes and the upload and export services, and implemented the streaming chat interface." If it was a team project, state your exact part.]

---

Hackthletes is a project exploring multi-step LLM agent workflows, tool use and document generation.

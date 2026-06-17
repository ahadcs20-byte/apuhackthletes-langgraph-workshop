from pathlib import Path
import os

BASE_DIR = Path(__file__).resolve().parents[2]

DB_PATH = os.getenv(
    "ASSIGNMENT_HELPER_DB",
    str(BASE_DIR / ".assignment-helper" / "assignment-helper.db")
)

UPLOAD_DIR = os.getenv(
    "ASSIGNMENT_HELPER_UPLOAD",
    str(BASE_DIR / ".assignment-helper" / "uploads")
)

OUTPUT_DIR = os.getenv("OUTPUT_DIR", str(BASE_DIR / ".assignment-helper" / "output"))

Path(BASE_DIR / ".assignment-helper").mkdir(parents=True, exist_ok=True)
Path(UPLOAD_DIR).mkdir(parents=True, exist_ok=True)
Path(OUTPUT_DIR).mkdir(parents=True, exist_ok=True)
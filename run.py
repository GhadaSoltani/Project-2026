"""Single entry point.

    python run.py serve            # API + web interface on http://127.0.0.1:8000
    python run.py serve --reload   # same, restarting on code changes (development)
    python run.py score            # write data/processed/scored_businesses.csv
    python run.py last-code        # show the latest password reset code (when SMTP is off)
"""

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path[:0] = [str(ROOT), str(ROOT / "src")]


def main() -> None:
    parser = argparse.ArgumentParser(description="Prospect scoring")
    sub = parser.add_subparsers(dest="command", required=True)
    serve = sub.add_parser("serve", help="start the API and the web interface")
    serve.add_argument("--host", default="127.0.0.1")
    serve.add_argument("--port", type=int, default=8000)
    serve.add_argument("--reload", action="store_true")
    sub.add_parser("score", help="score every business and write the CSV")
    sub.add_parser("last-code", help="show the latest password reset code from the outbox")
    args = parser.parse_args()

    if args.command == "serve":
        import uvicorn
        print(f"Open http://{args.host}:{args.port}")
        uvicorn.run("api.main:app", host=args.host, port=args.port, reload=args.reload)
    elif args.command == "last-code":
        show_last_code()
    else:
        from prospect.scoring import main as score_main
        score_main()


def show_last_code() -> None:
    import re
    import time

    from api import settings

    emails = sorted((settings.AUTH_DIR / "outbox").glob("*.eml"), key=lambda p: p.stat().st_mtime)
    if not emails:
        print("No reset email yet. Click 'Forgot password?' on the sign-in page first.")
        return
    newest = emails[-1]
    code = re.search(r"reset code is: (\d{6})", newest.read_text(encoding="utf-8", errors="ignore")).group(1)
    age = int(time.time() - newest.stat().st_mtime)
    print(f"Latest reset code: {code}   (sent {age // 60} min {age % 60} s ago; valid {settings.RESET_CODE_MINUTES} min)")


if __name__ == "__main__":
    main()

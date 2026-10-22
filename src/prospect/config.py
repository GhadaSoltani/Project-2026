"""Project paths and business thresholds shared by the scoring code and the API."""

from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

MODEL_PATH = ROOT / "models" / "best_model.joblib"
BUSINESSES_CSV = ROOT / "data" / "raw" / "businesses_tunisia.csv"
SCORED_CSV = ROOT / "data" / "processed" / "scored_businesses.csv"
MARKET_JSON = ROOT / "data" / "market" / "rne_market.json"
RESULTS_DIR = ROOT / "results"
WEB_DIST = ROOT / "web" / "dist"

# A business scored at or above this value enters the priority list.
OPERATING_THRESHOLD = 0.70

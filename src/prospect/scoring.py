"""Batch scoring of every scraped business.

    python -m prospect.scoring            # writes data/processed/scored_businesses.csv
"""

import logging
import time

import pandas as pd

from prospect.config import BUSINESSES_CSV, SCORED_CSV
from prospect.features import load_businesses
from prospect.model import ScoringModel, Scores
from prospect.segments import assign_bands

logger = logging.getLogger(__name__)


def score_businesses(model: ScoringModel, businesses: pd.DataFrame) -> tuple[pd.DataFrame, Scores]:
    """Return the businesses with their score, probability, band and rank."""
    scores = model.score(businesses)
    scored = businesses.copy()
    scored["score"] = scores.score.round(4)
    scored["probability"] = scores.probability.round(4)
    scored["band"] = assign_bands(scores.score)
    scored["rank"] = scored["score"].rank(ascending=False, method="first").astype(int)
    scored["percentile"] = (scored["score"].rank(pct=True) * 100).round(1)
    return scored, scores


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s", datefmt="%H:%M:%S")
    start = time.perf_counter()
    model = ScoringModel()
    businesses = load_businesses(BUSINESSES_CSV)
    scored, _ = score_businesses(model, businesses)
    SCORED_CSV.parent.mkdir(parents=True, exist_ok=True)
    scored.sort_values("rank").to_csv(SCORED_CSV, index=False)
    counts = scored["band"].value_counts().sort_index().to_dict()
    logger.info("Scored %d businesses in %.1fs -> %s", len(scored), time.perf_counter() - start, SCORED_CSV)
    logger.info("Bands: %s", counts)


if __name__ == "__main__":
    main()

"""Load the trained LightGBM bundle, score businesses, and explain each score.

The bundle (models/best_model.joblib) holds two versions of the same model:
  - ``uncalibrated_model``: preprocessing + LightGBM; its output is the *model score*
    used for thresholds and campaign bands;
  - ``model``: the same pipeline wrapped in an isotonic calibrator; its output is the
    *calibrated probability* shown next to the score.

Explanations use LightGBM's native SHAP values (``pred_contrib=True``): for each
business, the contributions of all inputs add up exactly to the log-odds of its score.
"""

import sys
from dataclasses import dataclass
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from prospect import pipeline_utils
from prospect.config import MODEL_PATH

# The bundle was pickled when LGBMFramePrep lived in a top-level module.
sys.modules.setdefault("pipeline_utils", pipeline_utils)

# Model input column -> explanation factor shown to users. Coordinates and the
# missing-value indicators are merged with the column they describe.
FACTOR_OF_INPUT = {
    "search_category": "search_category",
    "category": "category",
    "governorate": "governorate",
    "latitude": "location",
    "longitude": "location",
    "rating": "rating",
    "rating_missing": "rating",
    "reviews": "reviews",
    "reviews_missing": "reviews",
    "has_website": "website",
    "has_email": "email",
    "has_phone": "phone",
}
FACTORS = list(dict.fromkeys(FACTOR_OF_INPUT.values()))
FACTOR_LABELS = {
    "search_category": "Search category",
    "category": "Google Maps category",
    "governorate": "Governorate",
    "location": "Exact location",
    "rating": "Rating",
    "reviews": "Number of reviews",
    "website": "Website",
    "email": "Email address",
    "phone": "Phone number",
}

MODEL_PARAMS = ("n_estimators", "learning_rate", "num_leaves", "min_child_samples",
                "scale_pos_weight")


@dataclass
class Scores:
    score: np.ndarray              # raw LightGBM score in [0, 1]
    probability: np.ndarray        # isotonic-calibrated probability
    contributions: pd.DataFrame    # one column per factor, in log-odds
    base_value: float              # log-odds of the average business


def _sigmoid(x: np.ndarray) -> np.ndarray:
    return 1.0 / (1.0 + np.exp(-x))


class ScoringModel:
    def __init__(self, path: Path = MODEL_PATH):
        bundle = joblib.load(path)
        self.features = list(bundle["feature_columns"])
        self.name = bundle.get("best_model_name", "LightGBM")
        self.calibration = bundle.get("calibration", "isotonic")
        self._calibrated = bundle["model"]
        pipeline = bundle["uncalibrated_model"]
        self._prep = pipeline.named_steps["prep"]
        estimator = pipeline.named_steps["model"]
        self._booster = estimator.booster_
        self.params = {k: v for k, v in estimator.get_params().items() if k in MODEL_PARAMS}
        self.n_trees = self._booster.num_trees()

    def score(self, df: pd.DataFrame) -> Scores:
        X = df.reindex(columns=self.features)
        Xt = self._prep.transform(X)
        contrib = self._booster.predict(Xt, pred_contrib=True)
        per_input = pd.DataFrame(contrib[:, :-1], columns=Xt.columns, index=df.index)
        grouped = per_input.T.groupby(per_input.columns.map(FACTOR_OF_INPUT)).sum().T
        return Scores(
            score=_sigmoid(contrib.sum(axis=1)),
            probability=self._calibrated.predict_proba(X)[:, 1],
            contributions=grouped[FACTORS],
            base_value=float(contrib[0, -1]),
        )


def _display_value(factor: str, row: pd.Series) -> str:
    if factor in ("website", "email", "phone"):
        return "Available" if int(row.get(f"has_{factor}", 0) or 0) else "Missing"
    if factor == "location":
        lat, lng = row.get("latitude"), row.get("longitude")
        return "Unknown" if pd.isna(lat) or pd.isna(lng) else f"{lat:.3f}, {lng:.3f}"
    value = row.get(factor)
    if value is None or (isinstance(value, float) and np.isnan(value)):
        return "Missing"
    if factor == "rating":
        return f"{float(value):.1f} / 5"
    if factor == "reviews":
        return f"{int(value):,}"
    return str(value)


def explain(row: pd.Series, contributions: pd.Series, base_value: float) -> dict:
    """Readable explanation of one score, factors sorted by absolute impact."""
    factors = [
        {
            "factor": factor,
            "label": FACTOR_LABELS[factor],
            "value": _display_value(factor, row),
            "impact": round(float(contributions[factor]), 4),
        }
        for factor in FACTORS
    ]
    factors.sort(key=lambda f: abs(f["impact"]), reverse=True)
    return {"base_value": round(base_value, 4),
            "base_score": round(float(_sigmoid(np.array(base_value))), 4),
            "factors": factors}

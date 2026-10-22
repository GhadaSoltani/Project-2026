"""In-memory prospect store: every business scored once at startup, then queried."""

import numpy as np
import pandas as pd

from prospect.config import OPERATING_THRESHOLD, RESULTS_DIR
from prospect.features import add_presence_flags
from prospect.model import FACTOR_LABELS, ScoringModel, explain
from prospect.scoring import score_businesses
from prospect.segments import BANDS, BANDS_BY_KEY, band_for, bands_as_dicts

LIST_COLUMNS = ["id", "rank", "name", "category", "search_category", "governorate", "address",
                "score", "probability", "band", "phone", "email", "website"]
DETAIL_COLUMNS = LIST_COLUMNS + ["latitude", "longitude", "rating", "reviews", "place_url", "percentile"]

PU_METHOD_LABELS = {
    "A_bagging_pu": "PU Bagging",
    "B_prior_corrected": "Elkan–Noto (prior-corrected)",
    "C_two_step": "Two-step",
    "D_ensemble": "Rank ensemble",
    "E_calibrated": "Calibrated ensemble",
}


def _records(df: pd.DataFrame, columns: list[str]) -> list[dict]:
    """DataFrame rows as JSON-safe dicts (NaN -> None)."""
    out = df[columns].astype(object).where(df[columns].notna(), None)
    return out.to_dict(orient="records")


class ProspectStore:
    def __init__(self, model: ScoringModel, businesses: pd.DataFrame):
        self.model = model
        self.df, scores = score_businesses(model, businesses)
        self.df = self.df.set_index("id", drop=False)
        self.contributions = scores.contributions.set_axis(self.df.index)
        self.base_value = scores.base_value
        self.centroids = (self.df.groupby("governorate")[["latitude", "longitude"]]
                          .median().round(4))
        self._summary = self._build_summary()

    # ------------------------------------------------------------------ queries
    def filter(self, q: str | None = None, governorate: str | None = None,
               bands: list[str] | None = None, category: str | None = None,
               min_score: float = 0.0, has_phone: bool = False, has_email: bool = False,
               has_website: bool = False) -> pd.DataFrame:
        df = self.df
        mask = df["score"] >= min_score
        if q:
            text = df["name"].fillna("") + " " + df["category"].fillna("") + " " + df["address"].fillna("")
            mask &= text.str.contains(q, case=False, regex=False)
        if governorate:
            mask &= df["governorate"] == governorate
        if bands:
            mask &= df["band"].isin(bands)
        if category:
            mask &= df["category"] == category
        for flag, wanted in (("has_phone", has_phone), ("has_email", has_email),
                             ("has_website", has_website)):
            if wanted:
                mask &= df[flag] == 1
        return df[mask].sort_values("rank")

    def page(self, filtered: pd.DataFrame, page: int, page_size: int) -> dict:
        start = (page - 1) * page_size
        return {"total": int(len(filtered)), "page": page, "page_size": page_size,
                "items": _records(filtered.iloc[start:start + page_size], LIST_COLUMNS)}

    def detail(self, business_id: int) -> dict | None:
        if business_id not in self.df.index:
            return None
        row = self.df.loc[business_id]
        record = _records(self.df.loc[[business_id]], DETAIL_COLUMNS)[0]
        record["explanation"] = explain(row, self.contributions.loc[business_id], self.base_value)
        record["channel"] = BANDS_BY_KEY[row["band"]].channel
        return record

    def score_one(self, payload: dict) -> dict:
        """Score a business described by the user (simulator)."""
        row = dict(payload)
        if row.get("latitude") is None or row.get("longitude") is None:
            centroid = self.centroids.loc[row["governorate"]] if row.get("governorate") in self.centroids.index else None
            row["latitude"] = None if centroid is None else float(centroid["latitude"])
            row["longitude"] = None if centroid is None else float(centroid["longitude"])
        frame = add_presence_flags(pd.DataFrame([row]))
        scores = self.model.score(frame)
        score = float(scores.score[0])
        band = band_for(score)
        return {
            "score": round(score, 4),
            "probability": round(float(scores.probability[0]), 4),
            "band": band.key,
            "channel": band.channel,
            "percentile": round(float((self.df["score"] < score).mean() * 100), 1),
            "above_threshold": score >= OPERATING_THRESHOLD,
            "explanation": explain(frame.iloc[0], scores.contributions.iloc[0], scores.base_value),
        }

    def map_points(self, min_score: float) -> list[list]:
        df = self.df[(self.df["score"] >= min_score) & self.df["latitude"].notna()]
        df = df.sort_values("score")  # strongest prospects drawn last, on top
        return [[int(i), round(float(lat), 5), round(float(lng), 5), float(s), b]
                for i, lat, lng, s, b in zip(df["id"], df["latitude"], df["longitude"],
                                             df["score"], df["band"])]

    def options(self) -> dict:
        categories = self.df["category"].value_counts()
        return {
            "governorates": sorted(self.df["governorate"].dropna().unique().tolist()),
            "search_categories": sorted(self.df["search_category"].dropna().unique().tolist()),
            "categories": categories[categories >= 5].index.tolist(),
            "centroids": {g: [float(r.latitude), float(r.longitude)] for g, r in self.centroids.iterrows()},
            "bands": bands_as_dicts(),
        }

    # ------------------------------------------------------------------ summary
    def summary(self) -> dict:
        return self._summary

    def _build_summary(self) -> dict:
        df = self.df
        total = len(df)
        bands = []
        for band in BANDS:
            part = df[df["band"] == band.key]
            bands.append({**bands_as_dicts()[BANDS.index(band)],
                          "count": int(len(part)), "share": round(len(part) / total, 4),
                          "with_phone": int(part["has_phone"].sum()),
                          "with_email": int(part["has_email"].sum())})

        counts, edges = np.histogram(df["score"], bins=20, range=(0, 1))

        gov = df.groupby("governorate").agg(
            total=("id", "size"), mean_score=("score", "mean"),
            priority=("score", lambda s: int((s >= OPERATING_THRESHOLD).sum())),
            a=("band", lambda b: int((b == "A").sum())),
            b=("band", lambda b: int((b == "B").sum())),
            c=("band", lambda b: int((b == "C").sum())))
        gov = gov.sort_values("priority", ascending=False).reset_index()
        gov["mean_score"] = gov["mean_score"].round(3)

        cat = df.groupby("search_category").agg(
            total=("id", "size"), mean_score=("score", "mean"),
            priority=("score", lambda s: int((s >= OPERATING_THRESHOLD).sum())))
        cat = cat.sort_values("mean_score", ascending=False).reset_index()
        cat["mean_score"] = cat["mean_score"].round(3)

        return {
            "total": total,
            "governorates": int(df["governorate"].nunique()),
            "search_categories": int(df["search_category"].nunique()),
            "operating_threshold": OPERATING_THRESHOLD,
            "above_threshold": int((df["score"] >= OPERATING_THRESHOLD).sum()),
            "bands": bands,
            "histogram": {"edges": edges.round(2).tolist(), "counts": counts.tolist()},
            "by_governorate": gov.to_dict(orient="records"),
            "by_search_category": cat.to_dict(orient="records"),
            "contacts": {k: int(df[f"has_{k}"].sum()) for k in ("phone", "email", "website")},
        }

    # ------------------------------------------------------------------ market
    def market(self, study: dict) -> dict:
        """RNE market shares by governorate next to the prospects of campaigns A to C."""
        counts = self.df.loc[self.df["band"] != "D", "governorate"].value_counts()
        total = int(counts.sum())
        rows = []
        for row in study["governorates"]:
            prospects = int(counts.get(row["governorate"], 0))
            prospect_share = round(100 * prospects / total, 1)
            rows.append({**row, "prospects": prospects, "prospect_share": prospect_share,
                         "gap_pp": round(prospect_share - row["share"], 1)})
        return {**study, "governorates": rows, "prospects_total": total}

    # ------------------------------------------------------------------ model card
    def model_card(self) -> dict:
        importance = self.contributions.abs().mean().sort_values(ascending=False)
        importance = (importance / importance.sum()).round(4)
        methods = pd.read_csv(RESULTS_DIR / "method_comparison.csv")
        methods["method"] = methods["method"].map(PU_METHOD_LABELS).fillna(methods["method"])
        stability = pd.read_csv(RESULTS_DIR / "stability.csv")
        priors = pd.read_csv(RESULTS_DIR / "prior_comparison.csv")
        return {
            "name": self.model.name,
            "calibration": self.model.calibration,
            "params": self.model.params,
            "n_trees": self.model.n_trees,
            "features": self.model.features,
            "importance": [{"factor": f, "label": FACTOR_LABELS[f], "share": float(v)}
                           for f, v in importance.items()],
            "pu_methods": methods.rename(columns={"precision@k": "precision", "recall@k": "recall"})
                                 .to_dict(orient="records"),
            "stability": stability.round(4).to_dict(orient="records"),
            "priors": priors.round(4).to_dict(orient="records"),
            "operating_threshold": OPERATING_THRESHOLD,
            "bands": bands_as_dicts(),
        }

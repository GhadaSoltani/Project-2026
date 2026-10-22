"""Batch scoring of an uploaded CSV file.

The file is read leniently (comma or semicolon separator, UTF-8 or Latin-1, common
French/English column names), validated against the model inputs, scored, and kept in
memory so the interface can page through the ranked results.
"""

import io
import re
import time
import unicodedata
import uuid
from collections import OrderedDict

import numpy as np
import pandas as pd

from prospect.config import OPERATING_THRESHOLD
from prospect.features import add_presence_flags
from prospect.model import ScoringModel, explain
from prospect.segments import BANDS, BANDS_BY_KEY, assign_bands, bands_as_dicts

MAX_ROWS = 200_000
MAX_BATCHES = 10  # most recent uploads kept in memory

# Canonical column -> accepted spellings (compared after normalization).
ALIASES = {
    "name": ["name", "business", "business_name", "company", "company_name", "nom",
             "raison_sociale", "denomination", "entreprise", "societe"],
    "search_category": ["search_category", "activity", "activite", "secteur", "sector",
                        "search", "type"],
    "category": ["category", "google_category", "maps_category", "categorie", "sub_category"],
    "governorate": ["governorate", "gouvernorat", "region", "wilaya", "state"],
    "latitude": ["latitude", "lat"],
    "longitude": ["longitude", "lng", "lon", "long"],
    "rating": ["rating", "note", "stars", "google_rating"],
    "reviews": ["reviews", "review_count", "reviews_count", "nb_reviews", "avis", "nombre_avis"],
    "website": ["website", "site", "site_web", "url", "web"],
    "email": ["email", "mail", "e_mail", "courriel"],
    "phone": ["phone", "telephone", "tel", "mobile", "phone_number", "numero"],
    "address": ["address", "adresse"],
    "has_website": ["has_website"],
    "has_email": ["has_email"],
    "has_phone": ["has_phone"],
}
REQUIRED = ["name", "search_category", "governorate"]


def _norm(text) -> str:
    """Lower-case, accent-free, words joined by underscores."""
    text = unicodedata.normalize("NFKD", str(text)).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")


def _read_csv(raw: bytes) -> pd.DataFrame:
    for encoding in ("utf-8-sig", "latin-1"):
        try:
            text = raw.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    first_line = text.split("\n", 1)[0]
    sep = ";" if first_line.count(";") > first_line.count(",") else ","
    return pd.read_csv(io.StringIO(text), sep=sep, dtype=str, keep_default_na=True, skipinitialspace=True)


def _to_flag(series: pd.Series) -> pd.Series:
    truthy = {"1", "true", "yes", "y", "oui", "vrai", "x"}
    return series.fillna("").astype(str).str.strip().str.lower().isin(truthy).astype(int)


class BatchError(ValueError):
    """A problem with the uploaded file that the user must fix."""


class BatchScorer:
    def __init__(self, model: ScoringModel, reference: pd.DataFrame, centroids: pd.DataFrame,
                 known_search_categories: list[str]):
        self.model = model
        self.reference_scores = np.sort(reference["score"].to_numpy())
        self.centroids = centroids
        self.governorates = {_norm(g): g for g in centroids.index}
        self.governorates.update({_norm(f"{p} {g}"): g for g in centroids.index for p in ("el", "le", "la")})
        self.search_categories = {_norm(c): c for c in known_search_categories}
        self.batches: OrderedDict[str, dict] = OrderedDict()

    # ------------------------------------------------------------------ upload
    def score_file(self, raw: bytes, filename: str) -> dict:
        try:
            df = _read_csv(raw)
        except Exception as exc:  # noqa: BLE001 - parser errors vary
            raise BatchError(f"The file could not be read as CSV ({exc}).") from exc
        if df.empty:
            raise BatchError("The file has no data rows.")
        if len(df) > MAX_ROWS:
            raise BatchError(f"The file has {len(df):,} rows; the limit is {MAX_ROWS:,}.")

        mapping = self._map_columns(df.columns)
        missing = [c for c in REQUIRED if c not in mapping.values()]
        if missing:
            raise BatchError("Missing required column(s): " + ", ".join(missing)
                             + ". See the list of expected columns above the upload area.")
        data = df.rename(columns=mapping)[list(dict.fromkeys(mapping.values()))].copy()
        warnings = []

        # clean values
        data["name"] = data["name"].fillna("").str.strip()
        data["search_category"], unknown_cat = self._canonical(data["search_category"], self.search_categories)
        data["governorate"], unknown_gov = self._canonical(data["governorate"], self.governorates)
        for col in ("latitude", "longitude", "rating", "reviews"):
            if col in data:
                data[col] = pd.to_numeric(data[col].astype(str).str.replace(",", ".", regex=False), errors="coerce")
        if "rating" in data:
            data.loc[~data["rating"].between(0, 5), "rating"] = np.nan
        for flag in ("has_website", "has_email", "has_phone"):
            if flag in data:
                data[flag] = _to_flag(data[flag])
        data = add_presence_flags(data)

        located = data["latitude"].notna() & data["longitude"].notna() if "latitude" in data and "longitude" in data \
            else pd.Series(False, index=data.index)
        fill = ~located & data["governorate"].isin(self.centroids.index)
        data.loc[fill, "latitude"] = data.loc[fill, "governorate"].map(self.centroids["latitude"])
        data.loc[fill, "longitude"] = data.loc[fill, "governorate"].map(self.centroids["longitude"])

        empty_name = data["name"] == ""
        if empty_name.any():
            warnings.append(f"{int(empty_name.sum())} row(s) without a name were skipped.")
        data = data[~empty_name].reset_index(drop=True)
        original = df[~empty_name.to_numpy()].reset_index(drop=True)  # every uploaded column, for the export
        if data.empty:
            raise BatchError("No row has a business name.")
        if unknown_cat:
            warnings.append(f"Unknown search categories, scored without this information: {', '.join(unknown_cat[:5])}"
                            + (" …" if len(unknown_cat) > 5 else ""))
        if unknown_gov:
            warnings.append(f"Unknown governorates, scored without this information: {', '.join(unknown_gov[:5])}"
                            + (" …" if len(unknown_gov) > 5 else ""))
        if int(fill.sum()):
            warnings.append(f"{int(fill.sum())} row(s) without coordinates were placed at the center of their governorate.")

        # score
        start = time.perf_counter()
        scores = self.model.score(data)
        data["score"] = scores.score.round(4)
        data["probability"] = scores.probability.round(4)
        data["band"] = assign_bands(scores.score)
        data["rank"] = data["score"].rank(ascending=False, method="first").astype(int)
        data["percentile"] = (np.searchsorted(self.reference_scores, scores.score, side="left")
                              / len(self.reference_scores) * 100).round(1)
        data["id"] = data.index
        elapsed = time.perf_counter() - start

        batch_id = uuid.uuid4().hex[:12]
        report = {
            "batch_id": batch_id,
            "filename": filename,
            "rows_read": int(len(df)),
            "rows_scored": int(len(data)),
            "seconds": round(elapsed, 2),
            "mapping": [{"column": src, "used_as": dst} for src, dst in mapping.items()],
            "ignored_columns": [c for c in df.columns if c not in mapping],
            "warnings": warnings,
            "summary": self._summary(data),
        }
        self.batches[batch_id] = {"report": report, "data": data.sort_values("rank"), "original": original,
                                  "contributions": scores.contributions, "base_value": scores.base_value}
        while len(self.batches) > MAX_BATCHES:
            self.batches.popitem(last=False)
        return report

    def _map_columns(self, columns) -> dict:
        lookup = {alias: canonical for canonical, aliases in ALIASES.items() for alias in aliases}
        mapping, used = {}, set()
        for col in columns:
            canonical = lookup.get(_norm(col))
            if canonical and canonical not in used:
                mapping[col] = canonical
                used.add(canonical)
        return mapping

    @staticmethod
    def _canonical(series: pd.Series, known: dict) -> tuple[pd.Series, list[str]]:
        raw = series.fillna("").astype(str).str.strip()
        mapped = raw.map(lambda v: known.get(_norm(v)))
        unknown = sorted(set(raw[mapped.isna() & (raw != "")]))
        return mapped.where(mapped.notna(), None), unknown

    @staticmethod
    def _summary(data: pd.DataFrame) -> dict:
        counts, edges = np.histogram(data["score"], bins=20, range=(0, 1))
        return {
            "total": int(len(data)),
            "above_threshold": int((data["score"] >= OPERATING_THRESHOLD).sum()),
            "mean_score": round(float(data["score"].mean()), 3),
            "bands": [{**b, "count": int((data["band"] == b["key"]).sum())} for b in bands_as_dicts()],
            "histogram": {"edges": edges.round(2).tolist(), "counts": counts.tolist()},
        }

    # ------------------------------------------------------------------ queries
    def get(self, batch_id: str) -> dict:
        if batch_id not in self.batches:
            raise KeyError(batch_id)
        return self.batches[batch_id]

    def page(self, batch_id: str, q: str | None, bands: list[str] | None, page: int, page_size: int) -> dict:
        data = self.get(batch_id)["data"]
        mask = pd.Series(True, index=data.index)
        if q:
            mask &= data["name"].str.contains(q, case=False, regex=False)
        if bands:
            mask &= data["band"].isin(bands)
        filtered = data[mask]
        start = (page - 1) * page_size
        columns = [c for c in ("id", "rank", "name", "category", "search_category", "governorate", "score",
                               "probability", "band", "phone", "email", "website") if c in filtered.columns]
        rows = filtered.iloc[start:start + page_size][columns]
        rows = rows.astype(object).where(rows.notna(), None)
        return {"total": int(len(filtered)), "page": page, "page_size": page_size,
                "items": rows.to_dict(orient="records")}

    def detail(self, batch_id: str, row_id: int) -> dict:
        batch = self.get(batch_id)
        data = batch["data"].set_index("id", drop=False)
        if row_id not in data.index:
            raise KeyError(row_id)
        row = data.loc[row_id]
        frame = data.loc[[row_id]].drop(columns=["has_website", "has_email", "has_phone"])
        record = frame.astype(object).where(frame.notna(), None).to_dict(orient="records")[0]
        record["explanation"] = explain(row, batch["contributions"].loc[row_id], batch["base_value"])
        record["channel"] = BANDS_BY_KEY[row["band"]].channel
        return record

    def export(self, batch_id: str) -> bytes:
        """The uploaded file, unchanged, with the results added in front and rows ranked."""
        batch = self.get(batch_id)
        results = batch["data"].set_index("id")[["rank", "score", "probability", "band"]].copy()
        results["channel"] = results["band"].map({b.key: b.channel for b in BANDS})
        original = batch["original"].drop(columns=[c for c in results.columns if c in batch["original"].columns])
        out = results.join(original).sort_values("rank")
        return out.to_csv(index=False).encode("utf-8-sig")

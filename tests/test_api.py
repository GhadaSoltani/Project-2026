"""Smoke tests: the model loads, scores every business, and the API answers."""

import numpy as np

from prospect.config import BUSINESSES_CSV
from prospect.features import load_businesses
from prospect.model import ScoringModel

# `client` (signed in) comes from conftest.py.


def test_explanations_add_up_to_the_score():
    model = ScoringModel()
    sample = load_businesses(BUSINESSES_CSV).head(200)
    scores = model.score(sample)
    logit = scores.contributions.sum(axis=1).to_numpy() + scores.base_value
    assert np.allclose(1 / (1 + np.exp(-logit)), scores.score)
    assert ((scores.probability >= 0) & (scores.probability <= 1)).all()


def test_summary(client):
    body = client.get("/api/summary").json()
    assert body["total"] == sum(b["count"] for b in body["bands"])
    assert sum(body["histogram"]["counts"]) == body["total"]


def test_prospects_are_ranked_and_filtered(client):
    body = client.get("/api/prospects", params={"bands": "A", "has_phone": True, "page_size": 10}).json()
    scores = [item["score"] for item in body["items"]]
    assert scores == sorted(scores, reverse=True)
    assert all(item["band"] == "A" and item["phone"] for item in body["items"])


def test_prospect_detail_has_explanation(client):
    first = client.get("/api/prospects", params={"page_size": 1}).json()["items"][0]
    detail = client.get(f"/api/prospects/{first['id']}").json()
    assert detail["explanation"]["factors"]
    assert client.get("/api/prospects/99999999").status_code == 404


def test_live_score(client):
    payload = {"search_category": "manufacturer", "category": "Manufacturer",
               "governorate": "Sfax", "rating": 4.5, "reviews": 12,
               "has_website": True, "has_email": True, "has_phone": True}
    body = client.post("/api/score", json=payload).json()
    assert 0 <= body["score"] <= 1 and body["band"] in "ABCD"


def test_model_card_and_map(client):
    card = client.get("/api/model").json()
    assert abs(sum(f["share"] for f in card["importance"]) - 1) < 1e-3
    points = client.get("/api/map", params={"min_score": 0.8}).json()["points"]
    assert points and all(p[3] >= 0.8 for p in points)


def test_export_csv(client):
    response = client.get("/api/prospects/export", params={"bands": "A"})
    assert response.status_code == 200 and response.text.splitlines()[0].lstrip("﻿").startswith("rank,")


def test_market_compares_rne_and_prospects(client):
    body = client.get("/api/market").json()
    assert len(body["sectors"]) == 8 and len(body["governorates"]) == 24
    assert abs(sum(g["share"] for g in body["governorates"]) - 100) < 0.5
    assert sum(g["prospects"] for g in body["governorates"]) == body["prospects_total"]

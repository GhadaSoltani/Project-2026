"""Batch CSV scoring: lenient reading, validation, ranking, and consistency with the platform."""

import io

import pandas as pd

from prospect.config import BUSINESSES_CSV

FRENCH_CSV = """Raison sociale;Activité;Gouvernorat;Site web;Téléphone;Note;Avis
Alpha Industrie;usine;Sfax;www.alpha.tn;+216 74 000 000;4,5;12
Boulangerie Beta;bakery;Tunis;;+216 71 000 000;4,2;150
;manufacturer;Sousse;;;;
Gamma Services;space agency;Médenine;;+216 75 000 000;;
"""


def _upload(client, text: str, filename: str = "test.csv"):
    return client.post("/api/batch", params={"filename": filename}, content=text.encode("utf-8"))


def test_batch_reads_french_semicolon_file(client):
    report = _upload(client, FRENCH_CSV).json()
    assert report["rows_read"] == 4 and report["rows_scored"] == 3  # the nameless row is skipped
    used = {m["used_as"] for m in report["mapping"]}
    assert {"name", "search_category", "governorate", "website", "phone", "rating", "reviews"} <= used
    text = " ".join(report["warnings"])
    assert "without a name" in text and "space agency" in text

    rows = client.get(f"/api/batch/{report['batch_id']}/rows").json()["items"]
    assert [r["score"] for r in rows] == sorted((r["score"] for r in rows), reverse=True)
    assert rows[0]["name"] == "Alpha Industrie"
    gamma = next(r for r in rows if r["name"] == "Gamma Services")
    assert gamma["governorate"] == "Medenine"  # accents and case are normalized

    detail = client.get(f"/api/batch/{report['batch_id']}/rows/{rows[0]['id']}").json()
    assert detail["explanation"]["factors"] and detail["channel"]

    exported = client.get(f"/api/batch/{report['batch_id']}/export").text.lstrip("﻿")
    assert exported.splitlines()[0].startswith("rank,score,probability,band,channel")
    assert "Raison sociale" in exported.splitlines()[0]  # the uploaded columns are kept


def test_batch_rejects_missing_columns(client):
    response = _upload(client, "name,city\nAlpha,Sfax\n")
    assert response.status_code == 400 and "search_category" in response.json()["detail"]


def test_batch_scores_match_the_platform(client):
    """The same businesses get the same score whether uploaded or already in the platform."""
    sample = pd.read_csv(BUSINESSES_CSV).sample(40, random_state=1)
    buffer = io.StringIO()
    sample.to_csv(buffer, index=False)
    report = _upload(client, buffer.getvalue()).json()
    rows = client.get(f"/api/batch/{report['batch_id']}/rows", params={"page_size": 100}).json()["items"]
    uploaded = {r["name"]: r["score"] for r in rows}

    platform = {}
    for name in uploaded:
        hits = client.get("/api/prospects", params={"q": name, "page_size": 100}).json()["items"]
        platform[name] = {h["score"] for h in hits if h["name"] == name}
    assert all(uploaded[n] in platform[n] for n in uploaded)

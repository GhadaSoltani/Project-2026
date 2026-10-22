"""FastAPI backend: sign-in, scored prospects, live scoring, and the web interface.

    python run.py serve          # http://127.0.0.1:8000
"""

import io
import json
from contextlib import asynccontextmanager

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response, StreamingResponse
from pydantic import BaseModel, Field

from api import auth
from api.auth import require_user
from api.batch import BatchError, BatchScorer
from api.store import ProspectStore
from prospect.config import BUSINESSES_CSV, MARKET_JSON, WEB_DIST
from prospect.features import load_businesses
from prospect.model import ScoringModel

MAX_UPLOAD_MB = 30

store: ProspectStore | None = None
batches: BatchScorer | None = None
market_study: dict = {}


@asynccontextmanager
async def lifespan(_: FastAPI):
    global store, batches, market_study
    auth.init_auth()
    store = ProspectStore(ScoringModel(), load_businesses(BUSINESSES_CSV))
    batches = BatchScorer(store.model, store.df, store.centroids,
                          store.df["search_category"].dropna().unique().tolist())
    market_study = json.loads(MARKET_JSON.read_text(encoding="utf-8"))
    yield


app = FastAPI(title="Prospect Scoring API", version="1.1.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173"],
                   allow_methods=["*"], allow_headers=["*"])

# Every data route requires a signed-in user.
data = APIRouter(prefix="/api", dependencies=[Depends(require_user)])


class Filters(BaseModel):
    q: str | None = None
    governorate: str | None = None
    bands: list[str] | None = None
    category: str | None = None
    min_score: float = 0.0
    has_phone: bool = False
    has_email: bool = False
    has_website: bool = False


def _filters(q, governorate, bands, category, min_score, has_phone, has_email, has_website) -> dict:
    return Filters(q=q or None, governorate=governorate or None,
                   bands=[b for b in (bands or "").split(",") if b] or None,
                   category=category or None, min_score=min_score, has_phone=has_phone,
                   has_email=has_email, has_website=has_website).model_dump()


class ScoreRequest(BaseModel):
    search_category: str
    category: str | None = None
    governorate: str
    latitude: float | None = None
    longitude: float | None = None
    rating: float | None = Field(default=None, ge=0, le=5)
    reviews: int | None = Field(default=None, ge=0)
    has_website: bool = False
    has_email: bool = False
    has_phone: bool = True


@data.get("/summary")
def summary():
    return store.summary()


@data.get("/options")
def options():
    return store.options()


@data.get("/model")
def model_card():
    return store.model_card()


@data.get("/market")
def market():
    return store.market(market_study)


@data.get("/map")
def map_points(min_score: float = Query(0.15, ge=0, le=1)):
    return {"points": store.map_points(min_score)}


@data.get("/prospects")
def prospects(q: str | None = None, governorate: str | None = None, bands: str | None = None,
              category: str | None = None, min_score: float = Query(0.0, ge=0, le=1),
              has_phone: bool = False, has_email: bool = False, has_website: bool = False,
              page: int = Query(1, ge=1), page_size: int = Query(25, ge=1, le=100)):
    filtered = store.filter(**_filters(q, governorate, bands, category, min_score,
                                       has_phone, has_email, has_website))
    return store.page(filtered, page, page_size)


@data.get("/prospects/export")
def export(q: str | None = None, governorate: str | None = None, bands: str | None = None,
           category: str | None = None, min_score: float = Query(0.0, ge=0, le=1),
           has_phone: bool = False, has_email: bool = False, has_website: bool = False):
    filtered = store.filter(**_filters(q, governorate, bands, category, min_score,
                                       has_phone, has_email, has_website))
    columns = ["rank", "name", "category", "search_category", "governorate", "address", "phone",
               "email", "website", "score", "probability", "band", "place_url"]
    buffer = io.StringIO()
    filtered[columns].to_csv(buffer, index=False)
    return StreamingResponse(iter([buffer.getvalue().encode("utf-8-sig")]), media_type="text/csv",
                             headers={"Content-Disposition": "attachment; filename=prospects.csv"})


@data.get("/prospects/{business_id}")
def prospect(business_id: int):
    record = store.detail(business_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Business not found")
    return record


@data.post("/score")
def score(request: ScoreRequest):
    return store.score_one(request.model_dump())


# ------------------------------------------------------------------ batch CSV scoring
@data.post("/batch")
async def batch_upload(request: Request, filename: str = Query("upload.csv")):
    """Score a CSV file sent as the raw request body."""
    raw = await request.body()
    if len(raw) > MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(status_code=413, detail=f"The file is larger than {MAX_UPLOAD_MB} MB.")
    try:
        return batches.score_file(raw, filename)
    except BatchError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


def _batch(batch_id: str):
    try:
        return batches.get(batch_id)
    except KeyError:
        raise HTTPException(status_code=404, detail="This batch has expired. Upload the file again.") from None


@data.get("/batch/{batch_id}")
def batch_report(batch_id: str):
    return _batch(batch_id)["report"]


@data.get("/batch/{batch_id}/rows")
def batch_rows(batch_id: str, q: str | None = None, bands: str | None = None,
               page: int = Query(1, ge=1), page_size: int = Query(25, ge=1, le=100)):
    _batch(batch_id)
    return batches.page(batch_id, q or None, [b for b in (bands or "").split(",") if b] or None, page, page_size)


@data.get("/batch/{batch_id}/rows/{row_id}")
def batch_row(batch_id: str, row_id: int):
    _batch(batch_id)
    try:
        return batches.detail(batch_id, row_id)
    except KeyError:
        raise HTTPException(status_code=404, detail="Row not found") from None


@data.get("/batch/{batch_id}/export")
def batch_export(batch_id: str):
    _batch(batch_id)
    return Response(batches.export(batch_id), media_type="text/csv",
                    headers={"Content-Disposition": "attachment; filename=scored_businesses.csv"})


app.include_router(auth.router)
app.include_router(data)


@app.get("/{path:path}", include_in_schema=False)
def web(path: str):
    """Serve the built React app; unknown paths fall back to index.html (client routing)."""
    if path.startswith("api/"):
        raise HTTPException(status_code=404, detail="Not found")
    index = WEB_DIST / "index.html"
    if not index.exists():
        raise HTTPException(status_code=404, detail="Web app not built: run `npm run build` in web/")
    target = (WEB_DIST / path).resolve()
    if path and target.is_file() and WEB_DIST.resolve() in target.parents:
        return FileResponse(target)
    return FileResponse(index)

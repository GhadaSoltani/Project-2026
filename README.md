# Prospect Radar — B2B prospect scoring for Tunisia

Ranks 27,854 Tunisian businesses collected from Google Maps by how much they resemble
existing B2B telecom clients. The model is a **LightGBM classifier trained on labels
produced by PU Bagging** (Positive-Unlabeled learning), because only part of the clients
can be identified and no business is a confirmed non-client.

The repository contains the trained model, the code that scores and explains every
business, a FastAPI backend, and a React interface for the sales team.

![Overview](docs/screenshots/overview.png)

## Project pipeline

![Project pipeline](docs/pipeline.png)

1. **Market visibility.** The RNE register gives the market study of new companies
   (sectors, trends, governorates), and 27,854 businesses scraped from Google Maps,
   cleaned and geolocated, form the prospect base.
2. **Prospect scoring.** PU Bagging extends the identified clients into training labels,
   and a calibrated LightGBM model gives every business its probability of being a B2B
   client (`training/`, `src/prospect/`).
3. **Prospection platform.** This application ranks the businesses, explains each score,
   scores CSV files, and shows the market next to the prospects (`api/`, `web/`).

## What the interface offers

| Page | Purpose |
|---|---|
| **Overview** | Key figures, interactive map of the prospects, campaign bands, score distribution, governorates and activities with the most prospects |
| **Prospects** | Ranked list with search and filters (governorate, band, score, available contacts), CSV export, and a detail panel showing contacts, location and **why** the business got its score |
| **Score businesses** | *One business*: describe a business and get its score, band and explanation instantly, with "what if" effects of each contact channel. *Batch file (CSV)*: upload a list of businesses, get them ranked from the highest to the lowest score with their campaign, open any row for its explanation, and export the results |
| **Market** | Results of the RNE market study (companies registered 2023–2025): share of each sector, change of each sector between 2023 and 2025, and the share of new companies of each governorate next to its share of prospects in campaigns A–C, with the under-covered governorates |
| **How it works** | Illustrated pipeline, an interactive PU Bagging animation, comparison of the PU methods, seed stability, feature importance and the model card |

Every score is explained with LightGBM's native SHAP values: the contributions of the
inputs add up exactly to the score (checked by the tests).

| Prospect detail | Score a business |
|---|---|
| ![Prospect](docs/screenshots/prospect.png) | ![Simulator](docs/screenshots/simulator.png) |
| **Batch scoring of a CSV file** | **Market (RNE)** |
| ![Batch](docs/screenshots/batch.png) | ![Market](docs/screenshots/market.png) |

## Installation and start

The data file must be at `data/raw/businesses_tunisia.csv`. The `.venv` folder is specific
to one computer: when the project is copied to another machine, delete `.venv` (and
`web/node_modules`) and install again.

### macOS / Linux

```bash
# 1. Python environment (conda-forge bundles LightGBM with OpenMP on macOS)
conda env create -p ./.venv -f environment.yml
./.venv/bin/pip install -e . --no-deps

# 2. Run the API and the interface
./.venv/bin/python run.py serve        # open http://127.0.0.1:8000
```

Without conda: `python3 -m venv .venv && .venv/bin/pip install -r requirements.txt -e .`
(on macOS, install OpenMP first with `brew install libomp`).

### Windows

1. Install **Python 3.13** from [python.org](https://www.python.org/downloads/windows/) and
   tick **"Add python.exe to PATH"** during the installation.
2. Install the **Microsoft Visual C++ Redistributable (x64)** if it is not already present
   (needed by LightGBM): https://aka.ms/vs/17/release/vc_redist.x64.exe
3. Open **PowerShell** in the project folder (in File Explorer: *Shift + right-click* →
   *Open PowerShell window here*) and run:

```powershell
# create the environment and install the dependencies (once)
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pip install -e . --no-deps

# start the API and the interface (every time)
.\.venv\Scripts\python.exe run.py serve
```

4. Open http://127.0.0.1:8000 in the browser. Keep the PowerShell window open: closing it
   stops the server (or press *Ctrl + C* to stop it).

With Anaconda or Miniconda instead: `conda env create -p .\.venv -f environment.yml`, then
use `.\.venv\python.exe` in place of `.\.venv\Scripts\python.exe` in the commands above.

The other commands work the same way on Windows, with `.\.venv\Scripts\python.exe` in
place of `./.venv/bin/python`; copy the configuration file with `copy .env.example .env`.

### Other commands

```bash
./.venv/bin/python run.py score        # write data/processed/scored_businesses.csv
./.venv/bin/python run.py last-code    # show the latest password reset code (no SMTP)
./.venv/bin/python -m pytest           # tests (model, explanations, API, sign-in)
```

### Working on the interface

The built interface (`web/dist`) is served by FastAPI, so Node is only needed to change it:

```bash
cd web
npm install
npm run dev        # http://localhost:5173, API calls are proxied to :8000
npm run build      # rebuild web/dist
```

## Sign-in and password reset

The interface and every data route require a signed-in user. One account is created on
the first start:

| Username | Password |
|---|---|
| `prospect.admin` | `Radar@2026!` |

**Forgot password**: the sign-in page sends a 6-digit code to the email address of the
account. The code expires after 10 minutes, allows 5 attempts and works once; a new code
can be requested after 60 seconds. Changing the password signs out every open session.

To receive the codes by email, copy `.env.example` to `.env`, set `AUTH_EMAIL` and the
`SMTP_*` values (for Gmail: an *App password*), and restart the server. Without SMTP,
emails are written to `data/auth/outbox/` and the code is printed in the server console.

Security: passwords are hashed with scrypt, sessions are HMAC-signed tokens valid 12 hours,
and five wrong passwords lock the account for one minute. The account file and the
signing key live in `data/auth/` (not versioned).

## Batch scoring of a CSV file

*Score businesses → Batch file (CSV)* scores a whole list at once (up to 200,000 rows,
30 MB). A template can be downloaded from the page.

| Column | Status | Content |
|---|---|---|
| `name` | required | Business name |
| `search_category` | required | One of the 42 search categories (listed on the page) |
| `governorate` | required | One of the 24 governorates (accents and case are ignored) |
| `category` | recommended | Google Maps category |
| `latitude`, `longitude` | optional | Decimal coordinates; default: center of the governorate |
| `rating`, `reviews` | optional | Google rating (1–5) and number of reviews |
| `website`, `email`, `phone` | optional | A filled cell counts as available (or `has_website` / `has_email` / `has_phone` = 1/0) |

- Comma or semicolon separator, UTF-8 or Excel encoding; French headers are recognized
  (*Raison sociale, Activité, Gouvernorat, Site web, Téléphone, Note, Avis…*).
- Rows without a name are skipped; unknown categories or governorates are scored without
  that information and reported on the page.
- The export contains every uploaded column (for example an internal client ID) with the
  rank, score, probability, band and channel added in front, sorted by score.
- A business gets exactly the same score in a file as in the platform (checked by the tests).

## How a score is produced

1. **Inputs**: ten raw Google Maps attributes — search category, Google category,
   governorate, latitude, longitude, rating, number of reviews, and whether the listing
   has a website, an email address and a phone number.
2. **Model score**: output of the LightGBM pipeline (400 trees, native categorical
   handling, missing-value indicators), between 0 and 1.
3. **Calibrated probability**: the same score passed through isotonic calibration.
4. **Campaign band** (on the model score):

| Band | Score | Channel |
|---|---|---|
| A | ≥ 0.80 | Direct sales visit |
| B | 0.50 – 0.80 | Telephone campaign |
| C | 0.15 – 0.50 | Email and SMS campaign |
| D | < 0.15 | Not addressed, re-scored at the next refresh |

Businesses scored at or above **0.70** form the priority list.

## Repository layout

```
├── run.py                 entry point: serve | score
├── src/prospect/          inference library
│   ├── config.py          paths and operating threshold
│   ├── features.py        raw listings -> model inputs
│   ├── model.py           load the bundle, score, explain (SHAP)
│   ├── scoring.py         batch scoring of all businesses
│   ├── segments.py        campaign bands
│   └── pipeline_utils.py  preprocessing class stored inside the model
├── api/                   FastAPI app (main.py) and in-memory prospect store (store.py)
├── web/                   React + Vite interface (src/), built version in dist/
├── models/                best_model.joblib (calibrated LightGBM bundle)
├── results/               PU method comparison, stability and prior estimates
├── training/              pipeline that produced the model (needs confidential client data)
├── notebooks/             experiments, figures and earlier versions
├── tests/                 smoke tests
├── docs/                  project pipeline figure and screenshots
└── data/                  raw/ (prospect base, demo CSV), processed/, market/rne_market.json (RNE market study); training/ is not versioned
```

## API

| Method | Route | Returns |
|---|---|---|
| GET | `/api/summary` | Key figures, bands, histogram, breakdowns by governorate and category |
| GET | `/api/prospects` | Ranked, filtered, paginated businesses (`q`, `governorate`, `bands`, `min_score`, `has_phone`, `has_email`, `has_website`, `page`, `page_size`) |
| GET | `/api/prospects/{id}` | One business with its explanation |
| GET | `/api/prospects/export` | Filtered list as CSV |
| POST | `/api/auth/login`, `/api/auth/forgot`, `/api/auth/reset` | Sign in (returns a token), send a reset code, set a new password with the code |
| POST | `/api/score` | Score and explanation of a business described in the request |
| GET | `/api/market` | RNE market study by sector and governorate, compared with the prospects of campaigns A–C |
| GET | `/api/map` | Coordinates, score and band of each business above `min_score` |
| POST | `/api/batch?filename=…` | Score a CSV file sent as the request body; returns the validation report and a batch id |
| GET | `/api/batch/{id}/rows`, `/rows/{row}`, `/export` | Ranked rows of the file (search, bands, pages), one row with its explanation, results as CSV |
| GET | `/api/model` | Model card, feature importance, PU method results |
| GET | `/api/options` | Values for the filters and the simulator form |

Interactive documentation: http://127.0.0.1:8000/docs

## Notes

- The model bundle was saved with scikit-learn 1.9.1; loading it with another version
  can fail or change results.
- The map uses Esri's light-gray basemap, which needs an internet connection; the rest
  of the interface works offline.
- A score measures resemblance to known clients. It is a priority signal for
  prospection, not a guarantee of conversion.
  


## Author

© Ghada SOLTANI - 2026 


# Training pipeline

These scripts produced `models/best_model.joblib`. They need the confidential client
files, which are **not** included in the repository, so the web app only uses the
saved model.

| Step | Script | Input → output |
|---|---|---|
| 1 | `01_entity_linkage.py` | `maps.csv` + client files (`purchases_*.xlsx`) → `maps_labeled_v3.csv` (known clients flagged) |
| 2 | `02_feature_engineering.py` | `maps_labeled_*.csv` → `features_v2.csv` |
| 3 | `03_pu_learning.py` | `features_v2.csv` → PU scores, method comparison, stability, `ranked_prospects_v3.csv` |
| 4 | `04_supervised_models.py` | `ranked_prospects_v3.csv` → LR / RF / LightGBM comparison, isotonic calibration, `best_model.joblib` |

Shared libraries: `pu_methods.py` (PU Bagging, prior-corrected bagging, two-step,
rank ensemble, isotonic calibration) and `prior_estimation.py` (label frequency
estimators: spy, hold-out, TIcE).

## Running

Put the input files in `data/training/` and run each step from there, so that the
scripts read and write their files in that folder:

```bash
cd data/training
../../.venv/bin/python ../../training/01_entity_linkage.py
../../.venv/bin/python ../../training/02_feature_engineering.py
../../.venv/bin/python ../../training/03_pu_learning.py
../../.venv/bin/python ../../training/04_supervised_models.py --input ranked_prospects_v3.csv
cp best_model.joblib ../../models/
```

The results used by the web app (`results/method_comparison.csv`, `results/stability.csv`,
`results/prior_comparison.csv`) come from step 3.

# Notebooks and experiments

Exploration and visualization work, kept separate from the application code.

| Item | Content |
|---|---|
| `lead_scoring.ipynb` | First PU Bagging run (v1): hold-out protocol, naive baseline, Recall@k, top prospects |
| `pu_experiments.ipynb` | Multi-seed stability of PU Bagging and comparison with Elkan–Noto |
| `figures/` | Plots produced by the notebooks and by `training/04_supervised_models.py` |
| `archive/` | Earlier versions (v1, v2) of entity linkage, feature engineering and PU scoring, with their results |

The notebooks read `features.csv` and `maps_labeled.csv`, which are built from the
confidential client files (see `training/README.md`).

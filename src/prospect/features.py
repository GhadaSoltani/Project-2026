"""Turn raw Google Maps listings into the inputs expected by the model."""

from pathlib import Path

import pandas as pd

# Raw contact column -> binary presence flag used as a model feature.
PRESENCE_FLAGS = {"website": "has_website", "email": "has_email", "phone": "has_phone"}


def add_presence_flags(df: pd.DataFrame) -> pd.DataFrame:
    """Same rule as at training time: a flag is 1 when the raw value is present."""
    df = df.copy()
    for raw, flag in PRESENCE_FLAGS.items():
        if flag not in df.columns:
            df[flag] = df[raw].notna().astype(int) if raw in df.columns else 0
    return df


def load_businesses(path: Path) -> pd.DataFrame:
    """Load the scraped businesses and give each one a stable integer id."""
    df = pd.read_csv(path)
    df.insert(0, "id", range(len(df)))
    return add_presence_flags(df)

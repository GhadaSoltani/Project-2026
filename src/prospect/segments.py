"""Campaign bands: turn a model score into a commercial treatment.

Each band is matched to a channel whose cost is proportional to the expected
yield, so that expensive channels are spent on the strongest prospects.
"""

from dataclasses import asdict, dataclass

import numpy as np


@dataclass(frozen=True)
class Band:
    key: str
    label: str
    channel: str
    lower: float  # inclusive lower bound on the model score
    upper: float  # exclusive upper bound (1.0 is inclusive for band A)
    color: str


BANDS = (
    Band("A", "Campaign A", "Direct sales visit", 0.80, 1.00, "#E30613"),
    Band("B", "Campaign B", "Telephone campaign", 0.50, 0.80, "#F26B6F"),
    Band("C", "Campaign C", "Email and SMS campaign", 0.15, 0.50, "#F6B3B5"),
    Band("D", "Not addressed", "Re-scored at the next refresh", 0.00, 0.15, "#C9CDD3"),
)
BANDS_BY_KEY = {band.key: band for band in BANDS}


def band_for(score: float) -> Band:
    for band in BANDS:
        if score >= band.lower:
            return band
    return BANDS[-1]


def assign_bands(scores: np.ndarray) -> np.ndarray:
    """Vectorized version of band_for: returns the band key of each score."""
    keys = np.full(len(scores), BANDS[-1].key, dtype=object)
    for band in reversed(BANDS[:-1]):
        keys[scores >= band.lower] = band.key
    return keys


def bands_as_dicts() -> list[dict]:
    return [asdict(band) for band in BANDS]

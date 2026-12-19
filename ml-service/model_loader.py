
import sys
import math
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd

from sklearn.ensemble import (
    HistGradientBoostingClassifier,
    HistGradientBoostingRegressor,
)
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler


# ============================================================
# CONFIGURATION
# ============================================================

RANDOM_SEED = 42

MODEL_PATH = Path(__file__).parent / "fog_mode_models.joblib"

PREBOOKING_FEATURES = [
    "scheduled_connection_gap_min",
    "first_train_hist_delay_mean_min",
    "first_train_hist_delay_std_min",
    "second_train_hist_delay_mean_min",
    "transfer_mean_min",
    "transfer_std_min",
    "first_train_departure_hour",
    "weekday",
    "month",
    "is_weekend",
    "is_peak_hour",
    "number_of_interchanges_before_connection",
]

REALTIME_FEATURES = [
    "dist_left_km",
    "recent_speed_kmh",
    "current_delay_min",
    "sched_left_min",
    "stops_left",
    "hour",
    "weekday",
    "month",
    "fog",
    "update_age_min",
]


# ============================================================
# GENERAL UTILITIES
# ============================================================

def safe_float(value: Any, default: float) -> float:
    try:
        if pd.isna(value):
            return default
        return float(value)
    except (TypeError, ValueError):
        return default


# ============================================================
# PRE-BOOKING MODEL CLASS
# Required for loading the original joblib bundle.
# ============================================================

class PreBookingRiskModel:

    def __init__(self):
        self.pipeline = Pipeline([
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
            (
                "model",
                HistGradientBoostingClassifier(
                    max_iter=180,
                    learning_rate=0.07,
                    max_leaf_nodes=20,
                    l2_regularization=1.0,
                    random_state=RANDOM_SEED,
                ),
            ),
        ])

        self.is_trained = False

    def predict_risk(self, details: dict) -> float:
        if not self.is_trained:
            raise RuntimeError("Pre-booking model is not trained.")

        row = {
            feature: details.get(feature, np.nan)
            for feature in PREBOOKING_FEATURES
        }

        frame = pd.DataFrame([row], columns=PREBOOKING_FEATURES)

        return float(self.pipeline.predict_proba(frame)[0, 1])


# ============================================================
# REAL-TIME ARRIVAL MODEL CLASS
# ============================================================

class RealtimeArrivalModel:

    def __init__(self):
        self.models = {
            10: HistGradientBoostingRegressor(
                loss="quantile",
                quantile=0.10,
                max_iter=180,
                learning_rate=0.07,
                max_leaf_nodes=20,
                l2_regularization=1.0,
                random_state=RANDOM_SEED,
            ),

            50: HistGradientBoostingRegressor(
                loss="squared_error",
                max_iter=180,
                learning_rate=0.07,
                max_leaf_nodes=20,
                l2_regularization=1.0,
                random_state=RANDOM_SEED,
            ),

            90: HistGradientBoostingRegressor(
                loss="quantile",
                quantile=0.90,
                max_iter=180,
                learning_rate=0.07,
                max_leaf_nodes=20,
                l2_regularization=1.0,
                random_state=RANDOM_SEED,
            ),
        }

        self.is_trained = False
        self.interval_margin = 0.0

    def _predict_residual(self, frame, quantile):
        return self.models[quantile].predict(
            frame[REALTIME_FEATURES]
        )

    def predict_frame(self, frame):

        residuals = {
            q: self._predict_residual(frame, q)
            for q in (10, 50, 90)
        }

        baseline = frame["baseline_remaining_min"].to_numpy()

        low = baseline + residuals[10] - self.interval_margin
        middle = baseline + residuals[50]
        high = baseline + residuals[90] + self.interval_margin

        values = np.sort(
            np.vstack([low, middle, high]),
            axis=0,
        )

        return pd.DataFrame({
            "p10": np.maximum(0, values[0]),
            "p50": np.maximum(0, values[1]),
            "p90": np.maximum(0, values[2]),
        }, index=frame.index)

    def predict_arrival(
        self,
        details: dict,
        feed_is_stale: bool = False,
        stale_after_min: float = 10.0,
    ) -> dict:

        if not self.is_trained:
            raise RuntimeError("Train the real-time model before predicting.")

        row = {
            feature: details.get(feature, np.nan)
            for feature in REALTIME_FEATURES
        }

        update_age = safe_float(
            row.get("update_age_min"),
            stale_after_min + 1,
        )

        missing_critical = (
            pd.isna(row.get("dist_left_km"))
            or pd.isna(row.get("recent_speed_kmh"))
        )

        baseline = (
            safe_float(details.get("sched_left_min"), 0)
            + safe_float(details.get("current_delay_min"), 0)
        )

        if (
            feed_is_stale
            or update_age > stale_after_min
            or missing_critical
        ):

            widening = max(
                10.0,
                update_age * 1.5
                if np.isfinite(update_age)
                else 20.0,
            )

            return {
                "p10": max(0.0, baseline - widening),
                "p50": max(0.0, baseline),
                "p90": max(0.0, baseline + widening),
                "method": "timetable_baseline_with_wide_uncertainty",
                "warning": (
                    "Live data is stale or incomplete; "
                    "using a wider baseline estimate."
                ),
            }

        frame = pd.DataFrame([row])

        prediction = self.predict_frame(
            frame.assign(
                baseline_remaining_min=baseline
            )
        ).iloc[0]

        return {
            "p10": float(prediction["p10"]),
            "p50": float(prediction["p50"]),
            "p90": float(prediction["p90"]),
            "method": "realtime_quantile_model",
            "warning": None,
        }


# ============================================================
# LOAD ORIGINAL TRAINED MODEL BUNDLE
# ============================================================

# The original joblib bundle was saved with classes referenced
# through __main__. Register both classes before loading.

sys.modules["__main__"].PreBookingRiskModel = PreBookingRiskModel
sys.modules["__main__"].RealtimeArrivalModel = RealtimeArrivalModel

if not MODEL_PATH.exists():
    raise FileNotFoundError(
        f"Model file not found: {MODEL_PATH}"
    )

print("Loading Fog Mode trained model bundle...")

bundle = joblib.load(MODEL_PATH)

if "realtime_model" not in bundle:
    raise KeyError("Real-time model not found in model bundle.")

arrival_model = bundle["realtime_model"]

if not arrival_model.is_trained:
    raise RuntimeError(
        "Saved real-time arrival model is not trained."
    )

print("\n===================================")
print("FOG MODE MODEL LOADED SUCCESSFULLY")
print("===================================")
print("Arrival model trained:", arrival_model.is_trained)
print("Features:", bundle["realtime_features"])
print("Model type:", type(arrival_model).__name__)
print("===================================")


# ============================================================
# SIMPLE LOCAL PREDICTION TEST
# ============================================================

if __name__ == "__main__":

    test_details = {
        "dist_left_km": 120.0,
        "recent_speed_kmh": 65.0,
        "current_delay_min": 15.0,
        "sched_left_min": 100.0,
        "stops_left": 2,
        "hour": 14,
        "weekday": 6,
        "month": 12,
        "fog": 0,
        "update_age_min": 2.0,
    }

    result = arrival_model.predict_arrival(test_details)

    print("\nTEST PREDICTION")
    print("-------------------------------")
    print("P10:", result["p10"], "minutes")
    print("P50:", result["p50"], "minutes")
    print("P90:", result["p90"], "minutes")
    print("Method:", result["method"])
    print("Warning:", result["warning"])

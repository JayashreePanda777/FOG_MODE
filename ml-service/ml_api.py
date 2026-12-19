
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import math
import numpy as np
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from model_loader import arrival_model


app = FastAPI(
    title="Fog Mode ML Service",
    description="Python ETA inference service for Fog Mode",
    version="1.0.0",
)


class ETARequest(BaseModel):
    dist_left_km: float = Field(ge=0)
    recent_speed_kmh: float | None = Field(default=None, gt=0)
    current_delay_min: float = 0
    sched_left_min: float = Field(ge=0)
    stops_left: float | None = Field(default=None, ge=0)
    hour: int = Field(ge=0, le=23)
    weekday: int = Field(ge=0, le=6)
    month: int = Field(ge=1, le=12)
    fog: float | None = None
    update_age_min: float = Field(default=0, ge=0)
    feed_is_stale: bool = False


@app.get("/")
def root():
    return {
        "service": "Fog Mode ML Service",
        "status": "running",
    }


@app.get("/health")
def health():
    return {
        "status": "healthy",
        "model_loaded": arrival_model.is_trained,
        "model_type": "RealtimeArrivalModel",
    }


@app.post("/predict/eta")
def predict_eta(request: ETARequest):
    try:
        details = request.model_dump()

        feed_is_stale = details.pop("feed_is_stale")
        prediction = arrival_model.predict_arrival(
            details,
            feed_is_stale=feed_is_stale,
        )

        p10 = float(prediction["p10"])
        p50 = float(prediction["p50"])
        p90 = float(prediction["p90"])

        now = datetime.now(timezone.utc)
        predicted_arrival = now + timedelta(minutes=p50)

        # This is an uncertainty-based display score, NOT a calibrated
        # probability that the prediction will be correct.
        interval_width = max(0.0, p90 - p10)
        confidence_score = 1.0 / (1.0 + interval_width / 60.0)

        is_trained_prediction = (
            prediction["method"] == "realtime_quantile_model"
        )

        return {
            "predictedArrival": predicted_arrival.isoformat(),
            "estimatedRemainingMinutes": p50,
            "predictionConfidence": (
                confidence_score if is_trained_prediction else 0.25
            ),
            "modelVersion": (
                "realtime-quantile-model-v1"
                if is_trained_prediction
                else "timetable-baseline-fallback-v1"
            ),
            "predictionSource": "EXTERNAL_ML_SERVICE",
            "isMockPrediction": False,
            "method": prediction["method"],
            "p10": p10,
            "p50": p50,
            "p90": p90,
            "warning": prediction.get("warning"),
        }

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"ETA prediction failed: {str(exc)}",
        )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "ml_api:app",
        host="0.0.0.0",
        port=8000,
        reload=False,
    )

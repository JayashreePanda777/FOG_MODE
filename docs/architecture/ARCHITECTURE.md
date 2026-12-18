# Fog Mode – System Architecture

Fog Mode is an intelligent multi-leg train journey protection system built around **journeys and intermediate connections** rather than isolated train statuses.

## Architecture Diagram

```mermaid
flowchart LR
  User["Passenger Browser (React + Vite + Google Maps JS)"] -->|REST + JWT| API["Express.js REST API (TypeScript)"]
  User -->|Geolocation API| API

  API -->|Read/Write| DDB[("Amazon DynamoDB (FogModeMain Single-Table)")]
  API -->|Start/Stop/Simulate| EB["Amazon EventBridge (FogModeEventBus)"]

  EBSched["EventBridge Scheduled Rule (rate 2 min)"] -->|fogmode.monitoring.tick| L1["Lambda: trainMonitorHandler"]
  L1 -->|Fetch Live/Mock Status| TrainProv["Train Data Provider Interface"]
  L1 -->|Update Legs & Status| DDB
  L1 -->|ConnectionAssessmentRequested| EB

  EB -->|Rule Match| L2["Lambda: connectionAssessorHandler"]
  L2 -->|ETA & Risk Contract| ML["ML Integration Interface (Mock / External HTTP)"]
  L2 -->|HIGH / CRITICAL| Alt["Alternative Recommendation Engine"]
  Alt -->|Road / Transit| GMaps["Google Maps Directions & Distance Matrix API"]
  L2 -->|Store Predictions & Alternatives| DDB
  L2 -->|JourneyAlertTriggered| EB

  EB -->|Rule Match| L3["Lambda: alertDispatcherHandler"]
  L3 -->|Deduplicate & Check Prefs| DDB
  L3 -->|Publish Alert| SNS["Amazon SNS (FogModeAlertsTopic)"]
  L3 -->|Save In-App Alert| DDB
  L1 & L2 & L3 -->|On Exhausted Retries| DLQ["Amazon SQS DLQ"]
```

## Separation of Responsibilities

- **Express.js Backend (`backend/src/routes`, `controllers`, `services`)**:
  Handles synchronous user-facing REST requests: OTP authentication, profile & notification preferences, multi-leg journey CRUD, on-demand status views, passenger GPS updates, and triggering monitoring start/stop.
- **AWS Lambda (`backend/src/lambdas`)**:
  Handles asynchronous and scheduled workflows triggered by Amazon EventBridge: polling train statuses (`trainMonitorHandler`), assessing connection risk via the ML contract & generating recovery alternatives (`connectionAssessorHandler`), and deduplicating/delivering alerts via Amazon SNS (`alertDispatcherHandler`).
- **ML Integration Contract (`backend/src/integrations/ml-provider`)**:
  Strictly defines schemas for Arrival ETA Prediction, Connection Risk Prediction, and Alternative Ranking. Currently backed by `MockMLPredictionProvider` (`isMockPrediction: true`, `modelVersion: "mock-contract-v0.1"`) and ready to swap to an external ML inference endpoint (`ML_PROVIDER_MODE=external`) without changing core orchestration.

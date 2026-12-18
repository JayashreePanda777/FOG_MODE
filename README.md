# Fog Mode – Intelligent Multi-Leg Train Connection Protection System

**Fog Mode** is a full-stack multi-leg railway journey monitoring and missed-connection prevention application built on **React + Vite + TypeScript + Tailwind CSS**, **Express.js (TypeScript)**, and an **AWS serverless architecture (Amazon DynamoDB, AWS Lambda, Amazon EventBridge, Amazon SNS)** with **Google Maps** integration and a cleanly decoupled **ML Integration Contract** (mocked in development, ready for an external ML inference service).

> **Core philosophy:** Fog Mode does not simply tell passengers that their train is delayed. It continuously evaluates whether they can make their next connecting train, explains the risk, and prepares actionable recovery routes before they get stranded.

---

## Architecture & Key Modules

- **Architecture & DynamoDB Design**: [ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md) · [DYNAMODB_DESIGN.md](docs/architecture/DYNAMODB_DESIGN.md)
- **REST API Reference**: [API_REFERENCE.md](docs/api/API_REFERENCE.md)
- **AWS Infrastructure (SAM / DynamoDB / EventBridge / SNS / IAM)**:
  - `infrastructure/template.yaml`
  - `infrastructure/dynamodb/table.json`
  - `infrastructure/eventbridge/rules.json`
  - `infrastructure/sns/topic.json`
  - `infrastructure/iam/policies.json`
- **Backend (`backend/src`)**:
  - `integrations/aws/dynamoClient.ts`: Single-table DynamoDB repository adapter (`DYNAMODB_MODE=aws` for AWS DynamoDB / DynamoDB Local, or `local-file` JSON persistence in dev).
  - `events/eventBus.ts` & `lambdas/`: `trainMonitorHandler.ts`, `connectionAssessorHandler.ts`, `alertDispatcherHandler.ts`.
  - `integrations/ml-provider/`: Strict `ETAPrediction`, `ConnectionRisk`, and `AlternativeRanking` contracts (`MockMLPredictionProvider` clearly labelled as mock, swap to `ML_PROVIDER_MODE=external` for live ML).
  - `integrations/train-provider/`: Modular train catalog & running status provider with sample Indian Railways multi-leg datasets (`12621`, `12728`, `12704`, `12002`, `12138`, `12725`, `11098`).
  - `integrations/google-maps/`: Directions API & Haversine fallback.
- **Frontend (`frontend/src`)**:
  - Passwordless Uber-like mobile OTP Login (`/login`), Registration (`/register`), Protected Dashboard (`/dashboard`), Multi-Leg Journey Creation & Confirmation Wizard (`/journeys/new`), Live Journey Monitoring Timeline + Google Maps + GPS Tracking + Dev Simulator (`/journeys/:journeyId`), Alternatives (`/journeys/:journeyId/alternatives`), Notification Centre (`/notifications`), and Profile & Alert Preferences (`/profile`).

---

## Quick Start (Local Development Mode)

1. **Copy environment template**:
   ```bash
   cp .env.example .env
   ```
   By default, `.env.example` runs in full local development mode (`DYNAMODB_MODE=local-file`, `AWS_EVENT_BUS_MODE=local`, `SNS_MODE=local`, `OTP_PROVIDER_MODE=mock`, `TRAIN_PROVIDER_MODE=mock`, `ML_PROVIDER_MODE=mock`) so every feature works end-to-end without paid API keys.

2. **Install dependencies**:
   ```bash
   npm run install:all
   ```

3. **(Optional) Seed demo user & high-risk journey**:
   ```bash
   npm --prefix backend run seed
   ```
   - Demo mobile: `+91 9876543210` (OTP appears in server console & dev preview banner when `ALLOW_DEV_OTP_HINT=true`).

4. **Start backend and frontend**:
   ```bash
   # Terminal 1
   npm run dev:backend

   # Terminal 2
   npm run dev:frontend
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:4000/api/health`

---

## Running Tests & Verification

```bash
# Backend unit & integration tests (Auth, Journey Validation, EventBridge/Lambda Pipeline, Risk, Alternatives, Dedup, Stale telemetry)
npm --prefix backend test

# Type-check & build both backend and frontend
npm run build
```

---

## Deploying to AWS

1. Build backend TypeScript (`npm --prefix backend run build`).
2. Deploy DynamoDB table, EventBridge bus/rules, 3 Lambda functions + SQS DLQ, and SNS topic using AWS SAM:
   ```bash
   sam deploy --template-file infrastructure/template.yaml --stack-name fog-mode-prod --capabilities CAPABILITY_IAM
   ```
3. Configure production environment variables on your Express host (`DYNAMODB_MODE=aws`, `AWS_EVENT_BUS_MODE=aws`, `SNS_MODE=aws`, `OTP_PROVIDER_MODE=sns`, `ALLOW_DEV_OTP_HINT=false`, `GOOGLE_MAPS_API_KEY`, `ML_PROVIDER_MODE=external`, `ML_SERVICE_URL`).

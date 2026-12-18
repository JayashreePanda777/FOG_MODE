# Fog Mode REST API Documentation

Base URL: `http://localhost:4000/api`
Auth Header: `Authorization: Bearer <JWT>`

## Health
- `GET /health` – Returns runtime mode (`dynamoDb`, `eventBus`, `sns`, `trainData`, `mlPrediction`, `otp`, `googleMapsConfigured`).

## Authentication
- `POST /auth/send-otp` – Body `{ countryCode, mobileNumber, purpose? }`. Checks account existence and dispatches OTP. In dev mock mode (`ALLOW_DEV_OTP_HINT=true`), includes `devPreviewOtp`.
- `POST /auth/verify-otp` – Body `{ countryCode, mobileNumber, otpCode }`. Returns `{ token, user }`.
- `POST /auth/register` – Body `{ fullName, countryCode, mobileNumber, otpCode }`. Creates user with unique mobile and returns `{ token, user }`.
- `POST /auth/logout` – Protected.
- `GET /auth/me` – Protected. Returns authenticated user profile.

## User Profile
- `GET /users/profile` – Protected.
- `PUT /users/profile` – Protected. Update `fullName` and `notificationPreferences`.

## Journeys & Multi-Leg Management
- `POST /journeys` – Protected. Body `{ title?, journeyDate, activateImmediately?, legs: [2+ legs], connectionOverrides? }`. Validates chronology and creates journey, legs, and connections.
- `GET /journeys` – Protected. Lists all journeys owned by the user.
- `GET /journeys/:journeyId` – Protected. Returns full `JourneyAggregate` (`journey`, `legs`, `connections`, `predictions`, `alternatives`, `passengerLocation`). Enforces ownership.
- `PUT /journeys/:journeyId` – Protected.
- `DELETE /journeys/:journeyId` – Protected.
- `POST /journeys/:journeyId/legs` – Protected. Dynamically appends a leg and rebuilds connections.
- `PUT /journeys/:journeyId/legs/:legId` – Protected.
- `DELETE /journeys/:journeyId/legs/:legId` – Protected (requires remaining >= 2 legs).

## Train & Station Catalog
- `GET /stations/search?q=vijay`
- `GET /trains/search?q=12621`
- `GET /trains/:trainNumber`
- `GET /trains/:trainNumber/status?date=YYYY-MM-DD`

## Monitoring & Simulation
- `POST /monitoring/start/:journeyId` – Activates monitoring and runs EventBridge->Lambda cycle.
- `POST /monitoring/stop/:journeyId` – Pauses monitoring.
- `GET /monitoring/:journeyId/status` – Returns legs & connection statuses.
- `POST /monitoring/:journeyId/refresh` – Triggers an immediate monitoring + ML assessment pass.
- `POST /monitoring/:journeyId/simulate` – Development-only endpoint to inject delay, platform change, cancellation, or stale telemetry.

## Predictions (ML Integration Contract)
- `GET /predictions/:journeyId`
- `GET /predictions/connection/:connectionId`
- `POST /predictions/ml-contract/eta`
- `POST /predictions/ml-contract/connection-risk`

## Alternatives
- `GET /alternatives/:journeyId`
- `GET /alternatives/connection/:connectionId`

## Notifications
- `GET /notifications`
- `PATCH /notifications/read-all`
- `PATCH /notifications/:notificationId/read`

## Passenger Location
- `POST /location/update` – Body `{ journeyId, latitude, longitude, accuracyMeters?, source, targetLegId? }`.
- `GET /location/:journeyId`

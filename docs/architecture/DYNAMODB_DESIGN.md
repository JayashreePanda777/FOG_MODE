# Amazon DynamoDB Single-Table Design (`FogModeMain`)

## Table Keys & Indexes

| Key / Index | Attribute | Type | Purpose |
|---|---|---|---|
| Primary Key | `PK` | `S` | Partition key for entity grouping |
| Sort Key | `SK` | `S` | Sort key for hierarchical queries |
| `GSI1` | `GSI1PK`, `GSI1SK` | `S`, `S` | Mobile lookup, active journey polling, station/train catalogs |
| `GSI2` | `GSI2PK`, `GSI2SK` | `S`, `S` | Direct journey lookup by `journeyId` |
| TTL | `TTL` | `N` | Automatic expiration (OTP challenges, location snapshots, dedup markers) |

## Entity Key Patterns & Access Patterns

| Entity | `PK` | `SK` | `GSI1PK` | `GSI1SK` | `GSI2PK` | `GSI2SK` | TTL |
|---|---|---|---|---|---|---|---|
| **User Profile** | `USER#<userId>` | `PROFILE` | `MOBILE#<e164>` | `USER` | - | - | - |
| **OTP Challenge** | `OTP#<e164>` | `CHALLENGE` | - | - | - | - | `expiresAtEpoch` |
| **Journey** | `USER#<userId>` | `JOURNEY#<journeyId>` | `JOURNEY_STATUS#<status>` | `<journeyDate>#<journeyId>` | `JOURNEY#<journeyId>` | `META` | - |
| **Journey Leg** | `JOURNEY#<journeyId>` | `LEG#<seq03>#<legId>` | - | - | - | - | - |
| **Connection** | `JOURNEY#<journeyId>` | `CONN#<seq03>#<connectionId>` | - | - | `CONN#<connectionId>` | `META` | - |
| **Prediction** | `JOURNEY#<journeyId>` | `PRED#<connectionId>#<isoTime>` | - | - | - | - | `90 days` |
| **Alternative** | `JOURNEY#<journeyId>` | `ALT#<connectionId>#<altId>` | - | - | - | - | - |
| **Notification** | `USER#<userId>` | `NOTIF#<isoTime>#<notifId>` | `USER_UNREAD#<userId>` | `<isoTime>#<notifId>` | - | - | `90 days` |
| **Alert Dedup Marker** | `JOURNEY#<journeyId>` | `DEDUP#<eventKey>` | - | - | - | - | `30 min` |
| **Passenger Location** | `JOURNEY#<journeyId>` | `LOCATION#<userId>` | - | - | - | - | `24 hours` |
| **Station** | `STATION#<codeUpper>` | `META` | `STATIONS` | `<nameUpper>#<code>` | - | - | - |
| **Train Schedule** | `TRAIN#<trainNumber>` | `SCHEDULE` | `TRAINS` | `<trainNameUpper>#<num>` | - | - | - |
| **Train Live Status** | `TRAIN#<trainNumber>` | `STATUS#<YYYY-MM-DD>` | - | - | - | - | `48 hours` |

## Primary Access Patterns

1. **Lookup user by mobile number (Login/Registration)**: Query `GSI1` where `GSI1PK = MOBILE#<e164>`.
2. **Verify OTP**: `GetItem` on `PK = OTP#<e164>`, `SK = CHALLENGE`.
3. **List user journeys**: `Query` `PK = USER#<userId>` and `SK begins_with("JOURNEY#")`.
4. **Load full journey aggregate (metadata, legs, connections, predictions, alternatives, location)**: `Query` `PK = JOURNEY#<journeyId>` (single query fetches legs, connections, predictions, alternatives, location!) plus `GSI2` `GSI2PK = JOURNEY#<journeyId>` for journey metadata.
5. **Poll all monitored active journeys (EventBridge -> Lambda)**: `Query` `GSI1` where `GSI1PK = JOURNEY_STATUS#ACTIVE`.
6. **List user notifications (newest first)**: `Query` `PK = USER#<userId>` and `SK begins_with("NOTIF#")` with `ScanIndexForward = false`.
7. **Alert deduplication**: `GetItem` / conditional `PutItem` on `PK = JOURNEY#<journeyId>`, `SK = DEDUP#<eventKey>`.

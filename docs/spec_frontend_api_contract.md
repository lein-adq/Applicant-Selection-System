# Spec: Frontend API Contract

Dec 9, 2026 · Status: **draft; the backend's routes and models win wherever they differ**

**The backend is the source of truth** (decided Dec 9, 2026). This document records what the frontend currently expects so the two can be wired together. When the FastAPI routes land, the frontend's types (`web/src/lib/api/types.ts`), mock and HTTP client change to match the backend, never the reverse. Nothing here asks the backend to change.

The HR frontend (`web/`) is built against this contract. Until the FastAPI routes exist it runs on an in-browser mock (`web/src/lib/api/mock.ts`) that implements the same contract and enforces the same server rules. Switching to the real API is a config change: `NEXT_PUBLIC_API_MODE=http` and `NEXT_PUBLIC_API_URL=http://localhost:8000`.

The shapes the frontend expects today are in [`web/src/lib/api/types.ts`](../web/src/lib/api/types.ts), mirroring `backend/src/applicant_selection/db/models.py` and `domain/enums.py`. The calls are in [`web/src/lib/api/http.ts`](../web/src/lib/api/http.ts).

## Conventions

- The frontend currently expects JSON with **camelCase** keys. If the API returns snake_case, the frontend adapts; the backend does not need to change.
- Timestamps are ISO 8601 strings in UTC. IDs are UUID strings.
- Errors: non-2xx with `{"detail": "<human message>", "code": "<machine code>"}`. The frontend shows `detail` in a toast.
- Auth: `POST /auth/login` sets an HTTP-only session cookie; every request is sent with `credentials: "include"`. CORS must allow `http://localhost:3000` with credentials. `401` on any call sends the user to `/login`.
- Score values: `total` is a number with two decimals (the backend `Numeric(5,2)`); sub-scores, weights and thresholds are integers.

## Endpoints

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| POST | `/auth/login` | `{email, password}` | `User` |
| POST | `/auth/logout` | | 204 |
| GET | `/auth/me` | | `User` or 401 |
| GET | `/users` | | `User[]` (HR users, for the contact picker) |
| GET | `/positions` | | `PositionSummary[]`, newest first, with per-status counts |
| POST | `/positions` | `{area, title, description, headcount}` | `Position` (code generated, default threshold and weights) |
| GET | `/positions/{id}` | | `Position` |
| PATCH | `/positions/{id}/settings` | `{threshold, weights, contactUserId}` | `Position` |
| GET | `/positions/{id}/ranking` | | `Ranking` |
| GET | `/applicants` | query: `positionId`, `status`, `flagged` | `ApplicantListItem[]`, newest first |
| GET | `/applicants/{id}` | | `ApplicantDetail` (evaluations, score snapshot, attachments with presigned URLs, draft, selection) |
| POST | `/applicants/{id}/selection` | | 204 |
| GET | `/rules` | query: `status` | `LearnedRule[]` |
| PATCH | `/rules/{id}` | `{text}` | `LearnedRule` |
| POST | `/rules/{id}/approve` | | `LearnedRule` |
| POST | `/rules/{id}/reject` | | `LearnedRule` |
| GET | `/audit` | query: `limit` | `AuditEntry[]`, newest first |

## Server rules the frontend relies on

These are enforced on the server; the UI only mirrors them.

- **Selection** (`POST /applicants/{id}/selection`): `409 not_selectable` unless the applicant is `ranked`; `409 already_selected`; `409 headcount_reached` when the position is full. This matches `domain/selection.py`.
- **Settings**: `422` unless the weights are integers 0–100 that add up to 100, the threshold is an integer 0–100 and the contact is an existing user. Saving never changes existing score snapshots.
- **Position creation**: area is 2–5 letters; headcount ≥ 1. The code comes from the server.
- **Ranking**: `entries` holds `ranked` and `selected` applicants ordered by total desc, then `receivedAt` asc, then id (as `domain/ranking.py`). `discarded` lists discarded applicants with their total and reason.
- **Every write** appends to `audit_log`.

## Already aligned with the backend

- Applicant statuses, flags and components use the values in `domain/enums.py`. The frontend has no flags of its own.
- Documents are the backend `documents` table: one stored PDF per type, recognized by filename (`ingestion/attachments.py`). An applicant's `documents` lists them; a type with no document is shown as missing.
- Files that were not used are shown from `Applicant.ingestion_notes` as the backend writes it (`unrecognized`, `ambiguous`, `duplicates`, `non_pdf`, `ignored_on_follow_up`). A non-PDF or unrecognized file counts as missing, as ingest treats it.

## Frontend assumptions where the backend has nothing yet

These are placeholders. When the backend decides any of them, its choice replaces the one here and the frontend follows.

1. **Learned rules** have `status` `proposed | approved | rejected`, an optional `positionId` (null for every position), a rationale and evidence counts. Rejecting a rule keeps it on record. Editing an approved rule sends it back for review.
2. **The missing-documents draft** is returned inside the applicant detail as `draft`. The UI only copies it; there is no send action.
3. **Selections cannot be undone** in the UI. The spec does not mention unselecting.
4. **Evaluation status** per component is `pending | running | ok | failed`, and `total` is null until a score snapshot exists.
5. **Endpoint paths and auth** (session cookie, the routes in the table above) are guesses for the FastAPI service.

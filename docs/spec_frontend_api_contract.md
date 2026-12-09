# Spec: Frontend API Contract

Dec 9, 2026 · Status: **draft, to confirm when the backend routes land**

The HR frontend (`web/`) is built against this contract. Until the FastAPI routes exist it runs on an in-browser mock (`web/src/lib/api/mock.ts`) that implements the same contract and enforces the same server rules. Switching to the real API is a config change: `NEXT_PUBLIC_API_MODE=http` and `NEXT_PUBLIC_API_URL=http://localhost:8000`.

The TypeScript source of truth for every shape below is [`web/src/lib/api/types.ts`](../web/src/lib/api/types.ts). The calls are in [`web/src/lib/api/http.ts`](../web/src/lib/api/http.ts).

## Conventions

- JSON with **camelCase** keys. FastAPI can emit these with a Pydantic `alias_generator=to_camel` and `populate_by_name=True`.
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

## Decisions made while building the frontend (please confirm)

1. **New flag `unmatched_attachment`.** The filename decision (Dec 9) says an unmatched or ambiguous filename is flagged. `ApplicantFlag` has no value for it yet; the frontend uses `unmatched_attachment`, and `Attachment.kind` is `null` for that file.
2. **Editing an approved rule sends it back to review** (`status` becomes `proposed`). The edited wording has not been approved, and only approved rules may affect scoring.
3. **Rules are never deleted.** "Reject" on a proposed rule, and "Withdraw" on an approved one, both set `status: "rejected"`. Rejected rules stay listed and cannot be edited.
4. **Rules can be global or per position** (`positionId: null` means every position).
5. **The missing-documents draft is part of `ApplicantDetail`** (`draft`). The UI offers copy-to-clipboard only; there is no send action.
6. **Selections cannot be undone in v1.** The spec does not mention unselecting, so the UI has no action for it.
7. **Evaluation status** per component is `pending | running | ok | failed`, and the list shows `total: null` until a score snapshot exists.

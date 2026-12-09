# Spec: Technology Stack (Local-First)

Dec 9, 2026 · @Carlos Daniel

Version 1 runs entirely on a local machine with Docker Compose. The only external services are the Gmail API, OpenRouter and LangSmith. It implements the product spec "Spec: Applicant Selection System".

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| Backend API | Python 3.12 + FastAPI | The agent tooling is strongest in Python, and Pydantic gives typed requests and validated agent output. |
| Agent orchestration | LangGraph (on LangChain) | Runs the three evaluators in parallel and then joins them, with explicit state per applicant. |
| Agent tracing and evals | LangSmith, free Developer plan | Traces every run and holds a dataset of sample applicants to test prompt and rule changes. |
| LLM access | OpenRouter API key | One key for many models. Each agent's model is set in config. |
| Database | PostgreSQL 16 with the `pgvector` extension available | Stores everything, including the audit log. `pgvector` stays unused until the vector idea returns. |
| File storage | SeaweedFS with its S3 gateway | The code talks to the S3 API, so it moves to GCS, S3 or R2 later without changes. Replaced MinIO on Dec 9, 2026, when the MinIO images could no longer be pulled. |
| Job queue | A Postgres-backed queue run by a worker process | No extra service to run locally. |
| Frontend | Next.js + TypeScript + Tailwind + shadcn/ui + Recharts | Covers the applicant list, ranking charts and settings screens. |
| Email ingestion | Gmail API, polling | Push notifications need a public URL, so polling is used locally. |
| Auth | Seeded local HR users with password login | Google SSO comes in the cloud version. |
| Packaging | Docker Compose | One command starts everything. |

## Pipeline

&#91;embedded content: pipeline · 4 agents, 2 decisions\]

An applicant with missing documents waits for them, and the drafter asks the position's creator to chase them. Once all three documents are present, the evaluators run in parallel, plain code computes the weighted score, and the threshold decides between discard and ranking.

## Local setup

`docker compose up` starts five services. Ports are defaults and can change.

| Service | Technology | Port | Role |
| --- | --- | --- | --- |
| `db` | PostgreSQL 16 + `pgvector` | 5432 | All application data, the job queue and the audit log. |
| `storage` | SeaweedFS (S3 gateway) | 8333 (master UI 9333) | Applicant documents. |
| `api` | FastAPI | 8000 | REST API for the frontend: applicants, positions, settings, auth. |
| `worker` | Python, same image as `api` | none | Polls Gmail, takes jobs from the queue and runs the LangGraph pipeline. |
| `web` | Next.js | 3000 | HR frontend. |

The queue is a `jobs` table in Postgres. The worker claims rows with `SELECT ... FOR UPDATE SKIP LOCKED`, so no separate broker is needed.

Configuration comes from a `.env` file that is not committed. A committed `.env.example` lists these variables:

- `DATABASE_URL`
- `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`
- `OPENROUTER_API_KEY` and one model name per agent (`MODEL_CV`, `MODEL_TECHNICAL`, `MODEL_PSYCHOMETRIC`, `MODEL_DRAFTER`)
- `LANGSMITH_API_KEY`, `LANGSMITH_TRACING`, `LANGSMITH_PROJECT`
- `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_POLL_SECONDS`
- `SESSION_SECRET`

## Data model

An applicant's status is one of `received`, `awaiting_documents`, `evaluating`, `discarded`, `ranked` or `selected`. Nothing is hard-deleted, so discarded applicants stay available for learning.

| Table | Key columns | Notes |
| --- | --- | --- |
| `users` | email, name, password hash | HR users. |
| `job_positions` | code (unique, for example `ENG-2026-007`), title, description, headcount, threshold (default 70), weights (default 30 / 50 / 20), creator | The creator is the default contact for missing-document drafts. |
| `applicants` | position, name, email message id (unique), status, flags, received at | The message id prevents processing the same email twice. Flags mark a missing name, a missing document or an unknown position code. |
| `documents` | applicant, type (`cv`, `technical`, `psychometric`), storage key, sha256 | One row per attachment. |
| `evaluations` | applicant, component, sub-score, justification, model, prompt version, LangSmith trace id | One row per agent run, kept for audit. |
| `scores` | applicant, total, weights used, threshold used, outcome | A snapshot, so a later weight change never rewrites history. |
| `selections` | applicant, position, selected by, selected at | HR choices, capped at the position's headcount. |
| `learned_rules` | text, status (`proposed`, `approved`, `edited`, `deleted`), source selections, reviewed by | The rule log. Only approved rules reach the agents. |
| `email_drafts` | applicant, recipient, subject, body | Drafts only. A person sends them. |
| `jobs` | type, payload, status, attempts | The queue. |
| `audit_log` | actor, action, entity, before, after, at | Append-only. |

## Integrations

**Gmail.** The worker authorizes once through Google's OAuth consent screen with a read-only scope and stores the token locally. Every `GMAIL_POLL_SECONDS` (default 60) it looks for new messages whose subject starts with `DOCUMENTOS APLICANTE`, ignoring reply and forward prefixes such as `RE:`, `Fwd:`, `FW:`, `RV:` or `Rta:` (decided Dec 9, 2026, so an applicant can reply with missing documents), downloads the attachments and creates the applicant. Polling sits behind an `EmailSource` interface, so push notifications can replace it later without touching the pipeline. The subject is parsed as `DOCUMENTOS APLICANTE – <name> – <position code>`, accepting a plain hyphen as well as the en dash. A missing name or an unknown position code creates the applicant with a flag instead of failing.

**Storage.** One private bucket holds the files under the key `<position code>/<applicant id>/<cv|technical|psychometric>.pdf`. PDF is the expected format, and any other type is flagged. The code uses the S3 API only. The API hands files to the frontend through short-lived presigned URLs.

**LLM.** Agents call models through OpenRouter's OpenAI-compatible endpoint, using the model set for each agent in `.env`. Temperature is 0. Document text is extracted from the PDF in code before it reaches an agent. Each evaluator returns a validated structure with a sub-score from 0 to 100 and a short justification. A malformed answer is retried twice, then the evaluation is marked failed and flagged in the frontend.

**Tracing.** Setting the LangSmith variables turns on tracing for every pipeline run, under a project named for the environment, such as `applicant-selection-local`. The trace id is stored on each `evaluations` row. A small LangSmith dataset of sample applicants is the regression test for prompt, weight and rule changes. The free Developer plan covers one seat and 5,000 base traces a month.

**Attachments are told apart by filename** (decided Dec 9, 2026). Plain code maps each attachment's filename to `cv`, `technical` or `psychometric`; no model reads the file to guess its type. A file whose name matches no type, or matches more than one, is flagged in the frontend instead of being evaluated. The exact naming convention is defined with the ingestion plan.

## Security and privacy

Applicant files and database rows stay on the local machine. Two outside services still receive applicant text:

- **OpenRouter** forwards document text to the model provider. Restrict routing to providers that do not retain or train on prompts.
- **LangSmith** stores the prompts it traces, and those prompts contain document text. Use synthetic applicants while building. Before real applicants are processed, hide trace inputs and outputs or move to a self-hosted setup.

Secrets live only in `.env`, which is ignored by git. Every HR action and every agent run is written to the append-only `audit_log`. The frontend requires login, and all HR users have the same access for now.

## Path to cloud

Moving off the local machine changes configuration and one adapter, not the pipeline.

| Piece | Local | Cloud later |
| --- | --- | --- |
| Database | Postgres container | Managed Postgres (Supabase or Cloud SQL) with backups on |
| Files | SeaweedFS (S3 API) | Google Cloud Storage or S3, by changing the endpoint and keys |
| Email | Gmail polling | Gmail `watch` with Pub/Sub push, plus a job that renews the watch every 7 days |
| Auth | Seeded HR users | Google SSO |
| Hosting | Docker Compose | Containers for `api`, `worker` and `web` on Cloud Run |
| Tracing | LangSmith with synthetic data | LangSmith with input and output hiding, or self-hosted |

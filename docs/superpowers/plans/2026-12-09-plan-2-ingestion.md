# Plan 2: Gmail Ingestion and Document Storage — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Applicant emails in Gmail become applicant rows with their three PDFs stored in S3-compatible storage, correct flags, and the next pipeline job enqueued (`evaluate_applicant` or `request_documents`), runnable as `uv run applicant-selection poll`.

**Architecture:** An `EmailSource` protocol (Gmail polling now, push later) yields `IncomingEmail` values. Pure code classifies attachments by filename and checks they are PDFs. `ingest_email` turns one email into DB rows, stored files and one queued job inside one transaction; `ingest_once` runs a batch and isolates failures per email. Files go through a `DocumentStorage` protocol backed by the S3 API (SeaweedFS locally). The job handlers themselves (evaluation, drafting) are Plan 3.

**Tech Stack:** Plan 1 stack plus boto3 (S3 API), google-api-python-client, google-auth-oauthlib, SeaweedFS (`chrislusf/seaweedfs`, S3 gateway) in Docker Compose. MinIO was the original choice; its images can no longer be pulled (decided Dec 9, 2026).

**Spec:** [docs/spec_applicant_selection_system.md](../../spec_applicant_selection_system.md), [docs/spec_tech_stack.md](../../spec_tech_stack.md) (Integrations: Gmail, Storage), [AGENTS.md](../../../AGENTS.md). Builds on [Plan 1](2026-12-09-plan-1-foundation-and-scoring-core.md).

## Global Constraints

- Gmail access is read-only (`https://www.googleapis.com/auth/gmail.readonly`); the token is stored locally and never committed.
- Poll every `GMAIL_POLL_SECONDS` (default 60) for messages whose subject starts with `DOCUMENTOS APLICANTE`; the body is never read.
- A missing name or an unknown position code creates the applicant with a flag instead of failing. Nothing recovers the missing data.
- Storage key: `<position code>/<applicant id>/<cv|technical|psychometric>.pdf`. One private bucket, S3 API only.
- PDF is the expected format; any other type is flagged.
- Attachments are told apart **by filename**, in plain code (decided Dec 9, 2026). Unmatched or ambiguous names are flagged, not guessed.
- The applicant email's message id prevents processing the same email twice.
- Nothing is hard-deleted; every ingestion writes an audit entry. Domain functions never commit; `ingest_once` owns one transaction per email.
- Use synthetic applicants only in tests and fixtures.

## Filename convention (approved)

Normalize the filename: drop the extension, strip accents, casefold, turn `_ - .` into spaces. Then:

| Type | Matches when the normalized name |
| --- | --- |
| `psychometric` | contains `psicotecnic`, `psicometric`, `psychometric` or `psychotechnic` |
| `technical` | contains `tecnic` or `technic` **after the psychometric words are removed** |
| `cv` | has the word `cv` or `resume`, or contains `curriculum`, `hoja de vida` or `hojadevida` |

One match → that type. None → unrecognized (ignored, noted). More than one → ambiguous (noted, not used). Two usable files of one type → that type counts as missing. A matched file that is not a PDF (`%PDF-` magic bytes) is noted and counts as missing.

## Rulings in this plan (review these)

- **Follow-up emails.** When an applicant awaiting documents sends another email, its files are added to the same applicant if exactly one `awaiting_documents` applicant for that position has the same name (accents, case and spacing ignored). Otherwise a new applicant is created. Existing documents are never replaced.
- **Unknown position.** The applicant is stored with status `received` and flag `unknown_position`, documents under `_unassigned/<applicant id>/…`, and no job is enqueued (there is no profile to evaluate against).
- **Missing name.** Flagged `missing_name`, but evaluation still proceeds: scoring does not need the name.
- **Non-PDF files** are not stored (Gmail keeps the original); the filename is noted on the applicant.
- **Orphaned objects.** Files are uploaded before the transaction commits. If the commit fails, the email is retried on the next poll under a new applicant id, leaving unreferenced objects in the bucket. Accepted for v1.
- **Known limitation:** an applicant who re-sends after evaluation started gets a second applicant row. Duplicate detection is out of scope.

## Review Focus

1. **A follow-up email completes an applicant awaiting documents:** files attach to the same applicant, status moves to `evaluating`, and exactly one `evaluate_applicant` job is enqueued. → Task 6.
2. **The same message is seen twice** (overlapping polls, or a crash after commit): no second applicant, no second job. → Task 5.
3. **One broken email in a batch** (attachment download error): the others are ingested, the broken one is retried next poll. → Task 7.
4. **`Informe Psicotécnico.pdf`** is the psychometric report, not the technical test. → Task 3.
5. **A correctly named file that is not a PDF** (`cv.docx`): flagged, counted missing, applicant not evaluated. → Task 5.

---

### Task 1: Settings, SeaweedFS and the storage adapter

**Files:**
- Modify: `backend/src/applicant_selection/config.py`, `docker-compose.yml`, `.env.example`, `.gitignore`, `backend/pyproject.toml`
- Create: `backend/src/applicant_selection/storage/__init__.py`, `backend/src/applicant_selection/storage/base.py`, `backend/src/applicant_selection/storage/s3.py`
- Test: `backend/tests/storage/test_s3_storage.py`, `backend/tests/test_config.py`

**Interfaces:**
- Produces:
  - `Settings` gains `s3_endpoint: str`, `s3_bucket: str`, `s3_access_key: str`, `s3_secret_key: str`, `gmail_client_id: str = ""`, `gmail_client_secret: str = ""`, `gmail_poll_seconds: int = 60`, `gmail_lookback_days: int = 30`, `gmail_token_path: Path = <repo root>/.secrets/gmail-token.json`. `test_database_url` becomes `str | None = None` (fixes the Plan 1 deferred minor: api and worker containers must not need it).
  - `DocumentStorage(Protocol)`: `ensure_bucket(self) -> None`, `put(self, key: str, data: bytes, content_type: str) -> None`, `get(self, key: str) -> bytes`.
  - `S3DocumentStorage(*, endpoint: str, bucket: str, access_key: str, secret_key: str)`; `S3DocumentStorage.from_settings(settings: Settings) -> S3DocumentStorage`.

- [ ] **Step 1: Infrastructure**

`uv add boto3 google-api-python-client google-auth-oauthlib`. Add `.secrets/` to `.gitignore`. In `.env.example` set `S3_ENDPOINT=http://localhost:8333`, `S3_BUCKET=applicant-documents`, `S3_ACCESS_KEY=applicant-local`, `S3_SECRET_KEY=applicant-local-secret`, and add `GMAIL_LOOKBACK_DAYS=30`, `GMAIL_TOKEN_PATH=.secrets/gmail-token.json`; copy the same values into the local `.env`. Add a `storage` service to Compose: image `chrislusf/seaweedfs`, running `weed server -ip.bind=0.0.0.0 -s3` with an S3 identity file generated at startup from `S3_ACCESS_KEY`/`S3_SECRET_KEY`, ports 8333 (S3) and 9333 (master UI), a named volume, healthcheck on `http://127.0.0.1:8333/healthz`.

- [ ] **Step 2: Write the failing tests**

```python
# backend/tests/test_config.py (add)
def test_test_database_url_is_optional(monkeypatch):
    monkeypatch.delenv("TEST_DATABASE_URL", raising=False)
    s = Settings(_env_file=None, database_url="postgresql+psycopg://u:p@h/db",
                 s3_endpoint="http://s3", s3_bucket="b", s3_access_key="a", s3_secret_key="s")
    assert s.test_database_url is None
    assert s.gmail_poll_seconds == 60

# backend/tests/storage/test_s3_storage.py
TEST_BUCKET = "applicant-documents-test"

@pytest.fixture
def storage():
    s = get_settings()
    st = S3DocumentStorage(endpoint=s.s3_endpoint, bucket=TEST_BUCKET,
                           access_key=s.s3_access_key, secret_key=s.s3_secret_key)
    st.ensure_bucket()
    st.ensure_bucket()  # idempotent
    return st

def test_put_then_get_round_trips(storage):
    storage.put("ENG-2026-001/abc/cv.pdf", b"%PDF-1.7 test", "application/pdf")
    assert storage.get("ENG-2026-001/abc/cv.pdf") == b"%PDF-1.7 test"

def test_get_missing_key_raises(storage):
    with pytest.raises(KeyError):
        storage.get("nope/missing.pdf")
```

- [ ] **Step 3: Run to verify they fail**

Run: `docker compose up -d --wait db storage && cd backend && uv run pytest tests/test_config.py tests/storage -q`
Expected: FAIL (`ImportError` for `applicant_selection.storage`, `ValidationError` for the optional URL).

- [ ] **Step 4: Implement the settings and `S3DocumentStorage`**

boto3 client with `endpoint_url`, `region_name="us-east-1"`, path-style addressing (`Config(s3={"addressing_style": "path"})`). `ensure_bucket` creates the bucket if `head_bucket` returns 404, and never sets a public policy. `get` maps `NoSuchKey` to `KeyError`. Change `tests/conftest.py` to fail fast with a clear message if `test_database_url` is `None`.

- [ ] **Step 5: Run to verify they pass**

Run: `uv run pytest -q && uv run ruff check . && uv run ruff format --check .`
Expected: all pass (71); ruff clean.

- [ ] **Step 6: Commit**

```bash
git add .gitignore .env.example docker-compose.yml backend/
git commit -m "feat: minio storage adapter and ingestion settings"
```

---

### Task 2: Documents and ingested-messages schema

**Files:**
- Modify: `backend/src/applicant_selection/db/models.py`, `backend/tests/test_schema.py`
- Create: `backend/migrations/versions/0002_ingestion.py`

**Interfaces:**
- Consumes: `Applicant`, `Component` (Plan 1).
- Produces:
  - `Document` (table `documents`): `applicant_id` → applicants, `type` (check in the three components), `storage_key` (unique), `sha256` (`String(64)`), `filename`, `content_type`, `size_bytes` (int), `gmail_message_id`; unique (`applicant_id`, `type`).
  - `IngestedMessage` (table `ingested_messages`): `gmail_message_id` (unique), `applicant_id` (nullable → applicants; null for ignored subjects), `outcome` (text).
  - `Applicant.ingestion_notes`: JSONB, server default `'{}'`.

- [ ] **Step 1: Write the failing tests**

```python
# backend/tests/test_schema.py — extend EXPECTED with "documents", "ingested_messages", then add:
def test_document_type_is_unique_per_applicant(db):
    a = make_applicant(db, None)
    for _ in range(2):
        db.add(Document(applicant_id=a.id, type="cv", storage_key=f"k/{uuid4()}", sha256="0" * 64,
                        filename="cv.pdf", content_type="application/pdf", size_bytes=1,
                        gmail_message_id="m"))
    with pytest.raises(IntegrityError):
        db.flush()

def test_documents_reject_hard_delete(db):
    a = make_applicant(db, None)
    d = Document(applicant_id=a.id, type="cv", storage_key="k/cv.pdf", sha256="0" * 64,
                 filename="cv.pdf", content_type="application/pdf", size_bytes=1, gmail_message_id="m")
    db.add(d); db.commit()
    with pytest.raises(DBAPIError, match="hard deletes are not allowed on documents"):
        db.execute(text("delete from documents where id=:i"), {"i": d.id})

def test_ingestion_notes_default_empty(db):
    assert make_applicant(db, None).ingestion_notes == {}
```

(`make_applicant` must `refresh` after flush so server defaults load; adjust the factory.)

- [ ] **Step 2: Run to verify they fail**

Run: `uv run pytest tests/test_schema.py -q`
Expected: FAIL (`ImportError` for `Document`).

- [ ] **Step 3: Add the models, then `uv run alembic revision --autogenerate -m ingestion --rev-id 0002`, and add `forbid_delete` triggers on `documents` and `ingested_messages` by hand (the function exists from 0001).**

- [ ] **Step 4: Run to verify they pass**

Run: `uv run pytest -q && uv run alembic upgrade head && uv run alembic check`
Expected: all pass; `No new upgrade operations detected.`

- [ ] **Step 5: Commit**

```bash
git add backend/
git commit -m "feat: documents and ingested messages schema"
```

---

### Task 3: Filename classification and the attachment check

**Files:**
- Create: `backend/src/applicant_selection/ingestion/__init__.py`, `backend/src/applicant_selection/ingestion/types.py`, `backend/src/applicant_selection/ingestion/attachments.py`
- Test: `backend/tests/ingestion/test_attachments.py`

**Interfaces:**
- Consumes: `Component` (Plan 1).
- Produces:
  - `IncomingAttachment` (frozen dataclass): `filename: str`, `content_type: str`, `data: bytes`.
  - `IncomingEmail` (frozen dataclass): `message_id: str`, `subject: str`, `received_at: datetime`, `attachments: tuple[IncomingAttachment, ...]`.
  - `EmailSource(Protocol)`: `list_message_ids(self) -> list[str]`, `fetch(self, message_id: str) -> IncomingEmail`.
  - `classify_filename(filename: str) -> set[Component]` (empty = unrecognized; more than one = ambiguous).
  - `is_pdf(data: bytes) -> bool` (starts with `b"%PDF-"`).
  - `AttachmentCheck` (frozen dataclass): `documents: dict[Component, IncomingAttachment]`, `missing: list[Component]` (in `Component` order), `unrecognized: list[str]`, `ambiguous: list[str]`, `duplicates: list[Component]`, `non_pdf: list[str]`; method `notes() -> dict[str, list[str]]` returning only the non-empty lists (components as their values).
  - `check_attachments(attachments: Sequence[IncomingAttachment]) -> AttachmentCheck`.

- [ ] **Step 1: Write the failing tests**

```python
@pytest.mark.parametrize("filename, expected", [
    ("CV_Ana_Torres.pdf", {Component.CV}),
    ("Curriculum Vitae - Ana.pdf", {Component.CV}),
    ("Hoja de vida.PDF", {Component.CV}),
    ("resume.pdf", {Component.CV}),
    ("Informe Técnico.pdf", {Component.TECHNICAL}),
    ("prueba_tecnica_ana.pdf", {Component.TECHNICAL}),
    ("technical-test-report.pdf", {Component.TECHNICAL}),
    ("resumen_prueba_tecnica.pdf", {Component.TECHNICAL}),  # "resumen" is not "resume"
    ("Informe Psicotécnico.pdf", {Component.PSYCHOMETRIC}),  # Review Focus 4
    ("psicometrico.pdf", {Component.PSYCHOMETRIC}),
    ("psychometric_report.pdf", {Component.PSYCHOMETRIC}),
    ("cv_tecnico.pdf", {Component.CV, Component.TECHNICAL}),
    ("carta_presentacion.pdf", set()),
])
def test_classify_filename(filename, expected):
    assert classify_filename(filename) == expected

PDF = b"%PDF-1.7 synthetic"

def att(name, data=PDF):
    return IncomingAttachment(filename=name, content_type="application/pdf", data=data)

def test_complete_set():
    c = check_attachments([att("cv.pdf"), att("tecnico.pdf"), att("psicotecnico.pdf"), att("carta.pdf")])
    assert set(c.documents) == set(Component) and c.missing == []
    assert c.notes() == {"unrecognized": ["carta.pdf"]}

def test_non_pdf_counts_as_missing():  # Review Focus 5
    c = check_attachments([att("cv.docx", b"PK\x03\x04"), att("tecnico.pdf"), att("psicotecnico.pdf")])
    assert (c.missing, c.non_pdf) == ([Component.CV], ["cv.docx"])

def test_two_files_of_one_type_count_as_missing():
    c = check_attachments([att("cv.pdf"), att("cv_v2.pdf"), att("tecnico.pdf"), att("psicotecnico.pdf")])
    assert (c.missing, c.duplicates) == ([Component.CV], [Component.CV])

def test_ambiguous_file_is_not_used():
    c = check_attachments([att("cv_tecnico.pdf"), att("psicotecnico.pdf")])
    assert (c.missing, c.ambiguous) == ([Component.CV, Component.TECHNICAL], ["cv_tecnico.pdf"])

def test_no_attachments():
    assert check_attachments([]).missing == list(Component)
```

- [ ] **Step 2: Run to verify they fail**

Run: `uv run pytest tests/ingestion/test_attachments.py -q`
Expected: FAIL with `ImportError`.

- [ ] **Step 3: Implement `types.py` and `attachments.py`** following the Filename convention table. Accent stripping: `unicodedata.normalize("NFKD", s)` and drop combining marks.

- [ ] **Step 4: Run to verify they pass**

Run: `uv run pytest tests/ingestion/test_attachments.py -q`
Expected: 18 passed.

- [ ] **Step 5: Commit**

```bash
git add backend/
git commit -m "feat: classify attachments by filename and check they are PDFs"
```

---

### Task 4: Gmail message parsing

**Files:**
- Create: `backend/src/applicant_selection/ingestion/gmail.py`
- Test: `backend/tests/ingestion/test_gmail_parse.py`

**Interfaces:**
- Consumes: `IncomingEmail`, `IncomingAttachment` (Task 3).
- Produces: `parse_gmail_message(message: dict, load_attachment: Callable[[str], bytes]) -> IncomingEmail`, where `message` is a Gmail API `users.messages.get(format="full")` resource and `load_attachment(attachment_id)` returns raw bytes.

Walk `payload` and its nested `parts` recursively. A part is an attachment when it has a non-empty `filename`; its bytes come from `body.data` (base64url, may lack padding) when present, else `load_attachment(body.attachmentId)`. `subject` is the `Subject` header (missing → `""`). `received_at` is `internalDate` (epoch ms) as an aware UTC datetime. Body parts are never decoded.

- [ ] **Step 1: Write the failing tests**

```python
def b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")

MESSAGE = {
    "id": "18c0ffee", "internalDate": "1765281600000",
    "payload": {
        "headers": [{"name": "Subject", "value": "DOCUMENTOS APLICANTE – Ana Torres – ENG-2026-007"}],
        "parts": [
            {"mimeType": "text/plain", "filename": "", "body": {"data": b64(b"ignored body")}},
            {"mimeType": "multipart/mixed", "filename": "", "parts": [
                {"mimeType": "application/pdf", "filename": "cv.pdf", "body": {"data": b64(b"%PDF-cv")}},
                {"mimeType": "application/pdf", "filename": "tecnico.pdf", "body": {"attachmentId": "att-1"}},
            ]},
        ],
    },
}

def test_parse_gmail_message():
    loaded = []
    email = parse_gmail_message(MESSAGE, lambda aid: loaded.append(aid) or b"%PDF-tec")
    assert email.message_id == "18c0ffee"
    assert email.subject.startswith("DOCUMENTOS APLICANTE")
    assert email.received_at == datetime(2025, 12, 9, 12, 0, tzinfo=UTC)
    assert [(a.filename, a.data) for a in email.attachments] == [("cv.pdf", b"%PDF-cv"), ("tecnico.pdf", b"%PDF-tec")]
    assert loaded == ["att-1"]

def test_message_without_subject_or_parts():
    email = parse_gmail_message({"id": "x", "internalDate": "0", "payload": {"headers": []}}, lambda _: b"")
    assert (email.subject, email.attachments) == ("", ())
```

- [ ] **Step 2: Run to verify they fail**

Run: `uv run pytest tests/ingestion/test_gmail_parse.py -q`
Expected: FAIL with `ImportError`.

- [ ] **Step 3: Implement `parse_gmail_message`**

- [ ] **Step 4: Run to verify they pass**

Run: `uv run pytest tests/ingestion/test_gmail_parse.py -q`
Expected: 2 passed.

- [ ] **Step 5: Commit**

```bash
git add backend/
git commit -m "feat: parse gmail messages into incoming emails"
```

---

### Task 5: Ingesting one email

**Files:**
- Create: `backend/src/applicant_selection/ingestion/ingest.py`, `backend/src/applicant_selection/queue/job_types.py`, `backend/tests/fakes.py`
- Create: `backend/tests/ingestion/conftest.py` with the `env` fixture and the `ingest`, `jobs`, `PDF`, `FULL` helpers shown below (Tasks 6 and 7 reuse them)
- Test: `backend/tests/ingestion/test_ingest.py`

**Interfaces:**
- Consumes: `parse_subject` (Plan 1), `check_attachments`, `IncomingEmail` (Task 3), `Document`, `IngestedMessage` (Task 2), `DocumentStorage` (Task 1), `JobQueue` (Plan 1), `record_audit`.
- Produces:
  - `JobType(StrEnum)`: `EVALUATE_APPLICANT = "evaluate_applicant"`, `REQUEST_DOCUMENTS = "request_documents"`. Payload for both: `{"applicant_id": "<uuid>"}`.
  - `IngestOutcome(StrEnum)`: `CREATED`, `DOCUMENTS_ADDED`, `DUPLICATE`, `IGNORED` (values lowercase).
  - `IngestResult` (frozen dataclass): `outcome: IngestOutcome`, `applicant_id: UUID | None`.
  - `ingest_email(session: Session, email: IncomingEmail, *, storage: DocumentStorage, queue: JobQueue) -> IngestResult`.
  - `normalize_name(name: str) -> str` in `ingestion/ingest.py` (accents stripped, casefolded, whitespace collapsed).
  - Test fakes: `InMemoryStorage` (dict-backed `DocumentStorage`), `make_email(subject, files: dict[str, bytes], *, message_id=None, received_at=None) -> IncomingEmail`.

Behavior of `ingest_email` for a new applicant:
1. `gmail_message_id` already in `ingested_messages` → `DUPLICATE`, change nothing.
2. `parse_subject` returns `None` → record the message with outcome `ignored` and no applicant → `IGNORED`.
3. Look up the position by code. Flags: `missing_name` if no name; `unknown_position` if no position; `missing_documents` if `check.missing`; `non_pdf_attachment` if `check.non_pdf`. `ingestion_notes = check.notes()`; `raw_position_code` = the parsed raw code, or the code when no position has it.
4. Status: no position → `received`, no job. Documents missing → `awaiting_documents`, enqueue `request_documents`. Else → `evaluating`, enqueue `evaluate_applicant`.
5. Store each document at `<code or _unassigned>/<applicant id>/<type>.pdf`, insert `Document` rows with sha256 and size, record `IngestedMessage` (outcome `created`), audit `applicant.received` (actor `system`, `after` = status and flags).

- [ ] **Step 1: Write the failing tests**

```python
PDF = b"%PDF-1.7 synthetic"
FULL = {"cv.pdf": PDF, "tecnico.pdf": PDF, "psicotecnico.pdf": PDF}

@pytest.fixture
def env(db, session_factory):
    return SimpleNamespace(storage=InMemoryStorage(), queue=PostgresJobQueue(session_factory),
                           position=make_position(db))

def ingest(db, env, email):
    return ingest_email(db, email, storage=env.storage, queue=env.queue)

def jobs(db):
    return db.execute(text("select type, payload->>'applicant_id' from jobs")).all()

def test_complete_email_is_evaluated(db, env):
    r = ingest(db, env, make_email(f"DOCUMENTOS APLICANTE – Ana Torres – {env.position.code}", FULL))
    a = db.get(Applicant, r.applicant_id)
    assert (r.outcome, a.status, a.flags, a.name) == ("created", "evaluating", [], "Ana Torres")
    assert jobs(db) == [("evaluate_applicant", str(a.id))]
    assert env.storage.get(f"{env.position.code}/{a.id}/cv.pdf") == PDF
    assert {d.type for d in db.scalars(select(Document))} == {"cv", "technical", "psychometric"}

def test_missing_documents_waits_and_requests(db, env):
    r = ingest(db, env, make_email(f"DOCUMENTOS APLICANTE – Ana Torres – {env.position.code}", {"cv.pdf": PDF}))
    a = db.get(Applicant, r.applicant_id)
    assert (a.status, a.flags) == ("awaiting_documents", ["missing_documents"])
    assert jobs(db) == [("request_documents", str(a.id))]

def test_unknown_position_is_stored_but_not_processed(db, env):
    r = ingest(db, env, make_email("DOCUMENTOS APLICANTE – Ana Torres – OPS-2026-999", FULL))
    a = db.get(Applicant, r.applicant_id)
    assert (a.status, a.flags, a.position_id, a.raw_position_code) == ("received", ["unknown_position"], None, "OPS-2026-999")
    assert jobs(db) == []
    assert env.storage.get(f"_unassigned/{a.id}/cv.pdf") == PDF

def test_missing_name_is_flagged_and_still_evaluated(db, env):
    r = ingest(db, env, make_email(f"DOCUMENTOS APLICANTE – {env.position.code}", FULL))
    a = db.get(Applicant, r.applicant_id)
    assert (a.name, a.status, a.flags) == (None, "evaluating", ["missing_name"])

def test_non_pdf_is_flagged_and_not_stored(db, env):  # Review Focus 5
    files = {"cv.docx": b"PK\x03\x04", "tecnico.pdf": PDF, "psicotecnico.pdf": PDF}
    r = ingest(db, env, make_email(f"DOCUMENTOS APLICANTE – Ana Torres – {env.position.code}", files))
    a = db.get(Applicant, r.applicant_id)
    assert (a.status, sorted(a.flags)) == ("awaiting_documents", ["missing_documents", "non_pdf_attachment"])
    assert a.ingestion_notes == {"non_pdf": ["cv.docx"]}

def test_same_message_twice_is_a_no_op(db, env):  # Review Focus 2
    email = make_email(f"DOCUMENTOS APLICANTE – Ana Torres – {env.position.code}", FULL)
    first, second = ingest(db, env, email), ingest(db, env, email)
    assert (second.outcome, second.applicant_id) == ("duplicate", None)
    assert db.scalar(select(func.count()).select_from(Applicant)) == 1
    assert len(jobs(db)) == 1

def test_unrelated_subject_is_recorded_and_ignored(db, env):
    r = ingest(db, env, make_email("Re: hola", FULL))
    assert (r.outcome, r.applicant_id) == ("ignored", None)
    assert db.scalar(select(func.count()).select_from(Applicant)) == 0
    assert db.scalar(select(func.count()).select_from(IngestedMessage)) == 1  # never fetched again
```

- [ ] **Step 2: Run to verify they fail**

Run: `uv run pytest tests/ingestion/test_ingest.py -q`
Expected: FAIL with `ImportError`.

- [ ] **Step 3: Implement `job_types.py`, `ingest.py` and the test fakes**

- [ ] **Step 4: Run to verify they pass**

Run: `uv run pytest tests/ingestion/test_ingest.py -q`
Expected: 7 passed.

- [ ] **Step 5: Commit**

```bash
git add backend/
git commit -m "feat: ingest one applicant email into rows, files and a job"
```

---

### Task 6: Follow-up emails for applicants awaiting documents

**Files:**
- Modify: `backend/src/applicant_selection/ingestion/ingest.py`
- Test: `backend/tests/ingestion/test_ingest_follow_up.py`

**Interfaces:**
- Consumes: `ingest_email`, `normalize_name`; the `env` fixture and helpers in `tests/ingestion/conftest.py` (Task 5).
- Produces: no new names. `ingest_email` gains the follow-up branch, checked after step 2 of Task 5: if the position is known, the name is present, and **exactly one** applicant for that position has status `awaiting_documents` and the same `normalize_name`, the email's documents are added to it:
  - Only types the applicant is still missing are stored; others are noted under `ingestion_notes["ignored_on_follow_up"]` (filenames). Existing documents are never replaced.
  - Notes for this email are merged into `ingestion_notes` (lists extended).
  - If nothing is missing any more: remove `missing_documents` from flags, status → `evaluating`, enqueue one `evaluate_applicant`. Otherwise status and jobs are unchanged (HR was already asked).
  - Record `IngestedMessage` (outcome `documents_added`), audit `applicant.documents_added` with the added types. Result: `DOCUMENTS_ADDED` with the existing applicant's id.

- [ ] **Step 1: Write the failing tests**

```python
def subject(env, name="Ana Torres"):
    return f"DOCUMENTOS APLICANTE – {name} – {env.position.code}"

def test_follow_up_completes_the_applicant(db, env):  # Review Focus 1
    first = ingest(db, env, make_email(subject(env), {"cv.pdf": PDF}))
    second = ingest(db, env, make_email(subject(env, "ana  TORRES"), {"tecnico.pdf": PDF, "psicotecnico.pdf": PDF}))
    a = db.get(Applicant, first.applicant_id)
    assert (second.outcome, second.applicant_id) == ("documents_added", a.id)
    assert (a.status, a.flags) == ("evaluating", [])
    assert sorted(t for t, _ in jobs(db)) == ["evaluate_applicant", "request_documents"]
    assert db.scalar(select(func.count()).select_from(Applicant)) == 1

def test_partial_follow_up_keeps_waiting(db, env):
    first = ingest(db, env, make_email(subject(env), {"cv.pdf": PDF}))
    ingest(db, env, make_email(subject(env), {"tecnico.pdf": PDF}))
    a = db.get(Applicant, first.applicant_id)
    assert (a.status, len(jobs(db))) == ("awaiting_documents", 1)

def test_follow_up_never_replaces_a_document(db, env):
    first = ingest(db, env, make_email(subject(env), {"cv.pdf": PDF}))
    ingest(db, env, make_email(subject(env), {"cv_nuevo.pdf": b"%PDF-new", "tecnico.pdf": PDF}))
    a = db.get(Applicant, first.applicant_id)
    assert env.storage.get(f"{env.position.code}/{a.id}/cv.pdf") == PDF
    assert a.ingestion_notes["ignored_on_follow_up"] == ["cv_nuevo.pdf"]

def test_two_waiting_namesakes_create_a_new_applicant(db, env):
    for _ in range(2):
        make_applicant(db, env.position, name="Ana Torres", status=ApplicantStatus.AWAITING_DOCUMENTS)
    assert ingest(db, env, make_email(subject(env), {"tecnico.pdf": PDF})).outcome == "created"

def test_evaluated_applicant_is_not_matched(db, env):
    ingest(db, env, make_email(subject(env), FULL))
    assert ingest(db, env, make_email(subject(env), FULL)).outcome == "created"
```

- [ ] **Step 2: Run to verify they fail**

Run: `uv run pytest tests/ingestion/test_ingest_follow_up.py -q`
Expected: FAIL (follow-ups create new applicants).

- [ ] **Step 3: Implement the follow-up branch.** Lock the matched applicant row (`with_for_update`) before adding documents.

- [ ] **Step 4: Run to verify they pass**

Run: `uv run pytest tests/ingestion -q`
Expected: all ingestion tests pass (32).

- [ ] **Step 5: Commit**

```bash
git add backend/
git commit -m "feat: attach follow-up documents to applicants awaiting them"
```

---

### Task 7: Batch polling, the Gmail adapter and the CLI

**Files:**
- Create: `backend/src/applicant_selection/ingestion/poll.py`, `backend/src/applicant_selection/cli.py`
- Modify: `backend/src/applicant_selection/ingestion/gmail.py`, `backend/pyproject.toml`, `AGENTS.md`
- Test: `backend/tests/ingestion/test_poll.py`

**Interfaces:**
- Consumes: `EmailSource`, `ingest_email`, `parse_gmail_message`, `S3DocumentStorage`, `PostgresJobQueue`, `Settings`.
- Produces:
  - `IngestReport` (frozen dataclass): `counts: dict[str, int]` (by `IngestOutcome` value), `failed: list[str]` (message ids).
  - `ingest_once(source: EmailSource, session_factory: sessionmaker[Session], *, storage: DocumentStorage, queue: JobQueue) -> IngestReport`: one query for the ids already in `ingested_messages`, then for each new id: `source.fetch` and `ingest_email` inside `with session_factory.begin()`. Any exception is logged with the message id (never the subject or attachment contents), the id goes to `failed`, and the loop continues.
  - `GmailEmailSource(service, *, lookback_days: int)`: `list_message_ids` pages through `users.messages.list(userId="me", q=f'subject:"DOCUMENTOS APLICANTE" newer_than:{lookback_days}d')`; `fetch` calls `users.messages.get(format="full")` and `parse_gmail_message` with an attachment loader using `users.messages.attachments.get`.
  - `authorize_gmail(settings: Settings) -> None`: `InstalledAppFlow` with the read-only scope, client config built from `gmail_client_id`/`gmail_client_secret`, `run_local_server(port=0)`, token written to `gmail_token_path` with mode 600.
  - `build_gmail_service(settings: Settings)`: loads and refreshes the token; raises a clear error telling the user to run `applicant-selection gmail-auth` when it is missing.
  - CLI `applicant-selection` (`[project.scripts]` → `applicant_selection.cli:main`): `gmail-auth`; `poll [--once]` (ensure bucket, then `ingest_once` every `gmail_poll_seconds`, logging the report).

- [ ] **Step 1: Write the failing tests**

```python
class ListSource:
    def __init__(self, emails, broken=()):
        self.emails, self.broken, self.fetched = {e.message_id: e for e in emails}, set(broken), []
    def list_message_ids(self):
        return [*self.emails, *self.broken]
    def fetch(self, message_id):
        self.fetched.append(message_id)
        if message_id in self.broken:
            raise RuntimeError("attachment download failed")
        return self.emails[message_id]

def test_one_broken_email_does_not_stop_the_batch(db, env, session_factory):  # Review Focus 3
    good = make_email(f"DOCUMENTOS APLICANTE – Ana Torres – {env.position.code}", FULL, message_id="good")
    db.commit()
    source = ListSource([good], broken=["bad"])
    report = ingest_once(source, session_factory, storage=env.storage, queue=env.queue)
    assert (report.counts, report.failed) == ({"created": 1}, ["bad"])
    retry = ingest_once(source, session_factory, storage=env.storage, queue=env.queue)
    assert retry.failed == ["bad"] and source.fetched.count("good") == 1

def test_known_messages_are_not_fetched_again(db, env, session_factory):
    email = make_email(f"DOCUMENTOS APLICANTE – Ana Torres – {env.position.code}", FULL, message_id="m1")
    db.commit()
    source = ListSource([email])
    ingest_once(source, session_factory, storage=env.storage, queue=env.queue)
    ingest_once(source, session_factory, storage=env.storage, queue=env.queue)
    assert source.fetched == ["m1"]
```

- [ ] **Step 2: Run to verify they fail**

Run: `uv run pytest tests/ingestion/test_poll.py -q`
Expected: FAIL with `ImportError`.

- [ ] **Step 3: Implement `poll.py`, the Gmail adapter functions and `cli.py`**

- [ ] **Step 4: Run to verify they pass**

Run: `uv run pytest -q && uv run ruff check . && uv run ruff format --check .`
Expected: all pass; ruff clean.

- [ ] **Step 5: Update AGENTS.md**

Commands: `docker compose up -d --wait db storage`, `uv run applicant-selection gmail-auth` (once, opens the browser), `uv run applicant-selection poll` / `poll --once`. Layout: add `ingestion/` and `storage/`.

- [ ] **Step 6: Live check with the test Gmail account (the user runs this)**

Needs `GMAIL_CLIENT_ID`/`GMAIL_CLIENT_SECRET` from a Google Cloud OAuth client (Desktop app) in `.env`. The user runs `uv run applicant-selection gmail-auth` and approves the read-only consent screen, sends one synthetic applicant email to the account, then runs `uv run applicant-selection poll --once`.
Expected: the log reports `created: 1`, the applicant row exists, and its PDFs can be read back through the S3 API (for example `aws --endpoint-url http://localhost:8333 s3 ls s3://applicant-documents --recursive`).

- [ ] **Step 7: Commit**

```bash
git add backend/ AGENTS.md
git commit -m "feat: gmail polling cli with per-email failure isolation"
```

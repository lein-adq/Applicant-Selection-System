# Spec: Applicant Selection System

Dec 9, 2026

## Summary

The system receives each applicant's documents by email, analyzes them against the job profile, generates a score per applicant, automatically discards low scorers and presents a ranking so the user can choose who to hire. With every selection, the system learns what a "good profile" looks like.

## Scope

Version 1 runs locally on a developer machine. Cloud deployment, Google SSO and Gmail push notifications come later. The technology choices are in [Spec: Technology Stack (Local-First)](https://claude.ai/artifact/Fuvcp7yhkmCFLazPxtvCLc).

## Components

1. **Email trigger.** Fires when an applicant email arrives in the Gmail account and starts the pipeline for that applicant.
2. **Evaluation agents.** Score each applicant against the vacancy profile using business rules that HR can update, determine and extend. Each agent has one task and does not recover missing data.
3. **Missing-documents agent.** When attachments are missing, drafts an email to the HR member who created the job position asking for them. It only drafts; a human sends.
4. **Frontend.** Shows arrived emails (applicants), their status in the evaluation pipeline and their score. HR configures the score weights, the threshold per job position, the business rules and the responsible HR contact per job position (the creator by default) from settings screens. Missing information is flagged as important.
5. **Learning log.** Stores learned rules about what makes a good or bad profile, reviewed by HR (see Learning system).

## Agents

One evaluator agent per document, because each document has a different format and a different question to answer. Anything deterministic stays as plain code.

| Agent | Input | Output |
| --- | --- | --- |
| CV evaluator | Résumé | CV-fit sub-score with a short justification |
| Technical report evaluator | Technical test report | Technical sub-score with a short justification |
| Psychometric report evaluator | Psychotechnical test report | Psychometric sub-score with a short justification |
| Missing-documents drafter | List of missing attachments and the job position's creator | Email draft to that contact |
| Rule proposer | HR selections and discards | Proposed rules for HR review |

Not agents, plain code: the email trigger, subject parsing, the attachment check, the weighted score, the threshold check and the ranking. Keeping these deterministic means weights and thresholds are applied exactly as HR set them.

## Inputs

**Applicant email** (sent to a Gmail account provided for the test)

- Subject: `DOCUMENTOS APLICANTE – <APPLICANT NAME>` – \<JOB POSITION CODE>
- Attachments: résumé, technical test report and psychotechnical test report.
- The email body does not matter and is not processed.
- Replies and forwards of that subject (`RE:`, `Fwd:` and similar) count too, so an applicant can reply with missing documents.

**Vacancy** (entered by the user as text)

- Title
- Description
- Number of people needed

## Flow

1. **Documents arrive by email.** The system listens to the Gmail account and takes the applicant's name from the subject.
2. **The vacancy is created.** The user enters the title, description and number of people needed.
3. **Documents are processed.** Each applicant's documents are analyzed against the vacancy profile.
4. **A score is generated.** One score per applicant.
5. **Automatic discard.** If the score falls below the job position's threshold (default 70), the applicant is discarded.
6. **Applicant ranking.** All applicants for the vacancy, sorted, with charts and comparisons.
7. **Selection.** The user chooses who moves on to hiring. Maximum: the number defined in the vacancy.
8. **The system learns.** It identifies what the chosen applicants have in common to recognize what a "good profile" looks like.

## Business rules

- Evaluation criteria, weights and the discard threshold are business rules owned by HR. HR can edit and extend them without code changes.
- The discard threshold defaults to 70, is set per job position and is configurable from the frontend.
- Each job position has a code in the format `<AREA>-<YEAR>-<SEQ>`, for example `ENG-2026-007`. The system generates it when the position is created, shows it in the frontend and never reuses it.
- The applicant's name and the job position code come from the email subject; the body is ignored.
- Agents never retrieve missing names or other missing data; the frontend flags it instead.
- The missing-documents draft goes to the HR member who created the job position. HR can change this contact in the frontend settings.
- Discarded applicants are never deleted and cannot be reinstated for now. They stay stored with their score and reason.
- The number of selected applicants cannot exceed the number of people defined in the job position.
- Learned rules take effect only after HR approval.

## Score model

The score runs from 0 to 100 and is the weighted sum of one sub-score per document. Weights add up to 100% and are set by HR per job position. The frontend shows each sub-score next to the total.

| Component | Source | What it measures | Default weight |
| --- | --- | --- | --- |
| CV fit | Résumé | Match of experience, skills and education to the job position profile | 30% |
| Technical | Technical test report | Technical test result, normalized to 0–100 | 50% |
| Psychometric | Psychotechnical test report | Fit of the psychometric profile to the traits the position needs | 20% |

These are the defaults. HR can change them per job position from the frontend.

## Edge cases

| Case | Handling |
| --- | --- |
| Applicant name missing from the subject | Not expected, since the applicant already passed the technical and psychometric rounds. If it happens, the frontend flags it as important missing information. Agents do not try to recover the name. |
| Attachments missing | The frontend flags it, and the missing-documents agent drafts an email to the HR member who created the job position requesting the missing files. |
| Applicant discarded by score | Kept in storage with score and reason. Used as a negative example for learning. |

## Learning system

The system learns from two signals: applicants HR selects and applicants that are discarded. Two options are on the table.

| Option | How it works | Strengths | Risks |
| --- | --- | --- | --- |
| Rule log with HR review | The system proposes plain-language rules (for example, "selected applicants usually score high on X"). HR approves, edits or deletes each one, and approved rules feed the agents. | Explainable, auditable, editable by HR, works with few examples. | Rules are coarse and depend on HR reviewing them. |
| Vector database | Embeds past applicants (selected and discarded) and finds similar profiles as context for the agents. | Captures patterns hard to write as rules. | Opaque, needs volume, can silently encode bias. |

**Decision: rule log with mandatory HR approval. The vector database is out of scope for now.** Automatic approval is not desired: a hiring system that learns from past choices can copy their biases, and every rule that changes scoring should be traceable to a human decision.

## Outputs

- Score per applicant.
- Sorted ranking of applicants per vacancy, with charts and comparisons.
- List of applicants selected for hiring.

## Future work

- Minimum score per component, so a very low result in one document discards an applicant regardless of the total.
- Manual reinstatement of discarded applicants.
- A vector database as a read-only signal next to the score.

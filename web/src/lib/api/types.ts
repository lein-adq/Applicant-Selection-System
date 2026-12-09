// Wire types for the HR frontend. The backend is the source of truth: these mirror
// backend/src/applicant_selection (db/models.py, domain/enums.py) and must follow it
// when it changes. See docs/spec_frontend_api_contract.md.

export type Component = "cv" | "technical" | "psychometric";
export const COMPONENTS: Component[] = ["cv", "technical", "psychometric"];

export type ApplicantStatus =
  | "received"
  | "awaiting_documents"
  | "evaluating"
  | "discarded"
  | "ranked"
  | "selected";

export type ApplicantFlag =
  | "missing_name"
  | "missing_documents"
  | "unknown_position"
  | "non_pdf_attachment"
  | "evaluation_failed";

export type Weights = Record<Component, number>;

export interface User {
  id: string;
  email: string;
  name: string;
}

export interface Position {
  id: string;
  code: string;
  area: string;
  title: string;
  description: string;
  headcount: number;
  threshold: number;
  weights: Weights;
  creatorId: string;
  contactUserId: string;
  createdAt: string;
}

export interface PositionSummary extends Position {
  counts: {
    total: number;
    inProgress: number;
    ranked: number;
    discarded: number;
    selected: number;
    flagged: number;
  };
}

/** A stored document (backend `documents` table): only recognized PDFs are stored. */
export interface ApplicantDocument {
  type: Component;
  filename: string;
  contentType: string;
  sizeBytes: number;
  url: string | null; // short-lived presigned URL
}

/**
 * Backend `Applicant.ingestion_notes`: attachments that were not used, by reason.
 * Keys are left out when empty. A type whose file is not usable counts as missing.
 */
export interface IngestionNotes {
  unrecognized?: string[]; // filename matched no document type
  ambiguous?: string[]; // filename matched more than one type
  duplicates?: Component[]; // two usable files of one type
  non_pdf?: string[]; // matched a type but is not a PDF
  ignored_on_follow_up?: string[]; // later email sent a type already on file
}

export interface Evaluation {
  component: Component;
  status: "pending" | "running" | "ok" | "failed";
  subScore: number | null;
  justification: string | null;
  model: string;
  finishedAt: string | null;
}

export interface ScoreSnapshot {
  total: number;
  subScores: Weights;
  weightsUsed: Weights;
  thresholdUsed: number;
  outcome: "ranked" | "discarded";
  reason: string | null;
  scoredAt: string;
}

export interface ApplicantListItem {
  id: string;
  name: string | null;
  positionId: string | null;
  positionCode: string | null; // as parsed from the subject, even when unknown
  status: ApplicantStatus;
  flags: ApplicantFlag[];
  receivedAt: string;
  total: number | null;
}

export interface MissingDocumentsDraft {
  to: User;
  subject: string;
  body: string;
  missing: Component[];
  createdAt: string;
}

export interface ApplicantDetail extends ApplicantListItem {
  emailSubject: string;
  documents: ApplicantDocument[];
  ingestionNotes: IngestionNotes;
  evaluations: Evaluation[];
  score: ScoreSnapshot | null;
  draft: MissingDocumentsDraft | null;
  selection: { selectedBy: User; selectedAt: string } | null;
}

export interface RankingEntry {
  rank: number;
  applicantId: string;
  name: string | null;
  total: number;
  subScores: Weights;
  status: "ranked" | "selected";
  flags: ApplicantFlag[];
}

export interface Ranking {
  position: Position;
  selectedCount: number;
  entries: RankingEntry[];
  discarded: { applicantId: string; name: string | null; total: number; reason: string | null }[];
}

export type RuleStatus = "proposed" | "approved" | "rejected";

export interface LearnedRule {
  id: string;
  positionId: string | null; // null applies to every position
  text: string;
  rationale: string;
  evidence: { selected: number; discarded: number };
  status: RuleStatus;
  proposedAt: string;
  decidedBy: User | null;
  decidedAt: string | null;
}

export interface AuditEntry {
  id: string;
  actor: string; // user name, or agent name for agent runs
  action: string;
  entity: string;
  entityId: string;
  summary: string;
  at: string;
}

export interface NewPosition {
  area: string;
  title: string;
  description: string;
  headcount: number;
}

export interface PositionSettings {
  threshold: number;
  weights: Weights;
  contactUserId: string;
}

export interface ApplicantFilter {
  positionId?: string;
  status?: ApplicantStatus;
  flagged?: boolean;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message);
  }
}

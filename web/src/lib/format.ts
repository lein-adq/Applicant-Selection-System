import type { ApplicantFlag, ApplicantStatus, Component } from "@/lib/api/types";

export const COMPONENT_LABEL: Record<Component, string> = {
  cv: "Résumé",
  technical: "Technical",
  psychometric: "Psychometric",
};

export const COMPONENT_DOC: Record<Component, string> = {
  cv: "Résumé",
  technical: "Technical test report",
  psychometric: "Psychotechnical test report",
};

export const COMPONENT_COLOR: Record<Component, string> = {
  cv: "var(--chart-1)",
  technical: "var(--chart-2)",
  psychometric: "var(--chart-3)",
};

export const STATUS_LABEL: Record<ApplicantStatus, string> = {
  received: "Received",
  awaiting_documents: "Awaiting documents",
  evaluating: "Evaluating",
  discarded: "Discarded",
  ranked: "Ranked",
  selected: "Selected",
};

export const FLAG_LABEL: Record<ApplicantFlag, string> = {
  missing_name: "Name missing from subject",
  missing_documents: "Documents missing",
  unknown_position: "Unknown position code",
  non_pdf_attachment: "Attachment is not a PDF",
  unmatched_attachment: "Attachment not recognized by filename",
  evaluation_failed: "Evaluation failed",
};

export const FLAG_HELP: Record<ApplicantFlag, string> = {
  missing_name:
    "The email subject had no applicant name. The system does not try to guess it; check the email and the documents.",
  missing_documents:
    "One or more of the three documents did not arrive. A request has been drafted for the position's HR contact.",
  unknown_position:
    "The position code in the subject does not match any position, so the applicant cannot be evaluated.",
  non_pdf_attachment: "A document arrived in a format other than PDF.",
  unmatched_attachment:
    "A filename did not match résumé, technical or psychometric (or matched more than one), so it was not evaluated.",
  evaluation_failed:
    "An evaluator returned a malformed answer three times. The applicant cannot be scored until it is re-run.",
};

const dateTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const dateOnly = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

export const fmtDateTime = (iso: string) => dateTime.format(new Date(iso));
export const fmtDate = (iso: string) => dateOnly.format(new Date(iso));

export function fmtRelative(iso: string, now: number) {
  const diff = Math.round((now - new Date(iso).getTime()) / 1000);
  if (diff < 60) return "just now";
  const m = Math.round(diff / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} d ago`;
  return fmtDate(iso);
}

export const fmtScore = (n: number | null | undefined) => (n == null ? "—" : n.toFixed(1));

export const initials = (name: string | null) =>
  name
    ? name
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0])
        .join("")
        .toUpperCase()
    : "?";

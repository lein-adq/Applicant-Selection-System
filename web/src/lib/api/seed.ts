// Synthetic demo data for mock mode. Every person here is made up.
import type {
  ApplicantDetail,
  Attachment,
  ApplicantFlag,
  AuditEntry,
  Component,
  Evaluation,
  LearnedRule,
  Position,
  User,
  Weights,
} from "./types";

export interface MockState {
  users: User[];
  positions: Position[];
  applicants: ApplicantDetail[];
  rules: LearnedRule[];
  audit: AuditEntry[];
  counters: Record<string, number>;
}

const USERS: User[] = [
  { id: "u-ana", email: "ana.torres@hr.local", name: "Ana Torres" },
  { id: "u-luis", email: "luis.paredes@hr.local", name: "Luis Paredes" },
  { id: "u-mara", email: "mara.quispe@hr.local", name: "Mara Quispe" },
];

const DEFAULT_WEIGHTS: Weights = { cv: 30, technical: 50, psychometric: 20 };

const day = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 9, 15, 0);
const ago = (ms: number) => new Date(NOW - ms).toISOString();

const POSITIONS: Position[] = [
  {
    id: "p-eng-007",
    code: "ENG-2026-007",
    area: "ENG",
    title: "Senior Backend Engineer",
    description:
      "Design and run the Python services behind our payments platform. 5+ years building APIs with FastAPI or Django, strong PostgreSQL, comfortable owning production incidents. Mentors two mid-level engineers.",
    headcount: 2,
    threshold: 70,
    weights: DEFAULT_WEIGHTS,
    creatorId: "u-ana",
    contactUserId: "u-ana",
    createdAt: ago(21 * day),
  },
  {
    id: "p-dat-002",
    code: "DAT-2026-002",
    area: "DAT",
    title: "Data Analyst",
    description:
      "Own weekly business reporting and ad-hoc analysis for the commercial team. SQL fluency, dashboarding (Looker or similar) and clear written communication with non-technical stakeholders.",
    headcount: 1,
    threshold: 72,
    weights: { cv: 40, technical: 40, psychometric: 20 },
    creatorId: "u-luis",
    contactUserId: "u-mara",
    createdAt: ago(14 * day),
  },
  {
    id: "p-ops-001",
    code: "OPS-2026-001",
    area: "OPS",
    title: "Customer Operations Lead",
    description:
      "Lead a team of eight support agents across two shifts. Experience with SLAs, quality reviews and coaching. Calm under pressure; bilingual Spanish/English.",
    headcount: 1,
    threshold: 65,
    weights: { cv: 35, technical: 25, psychometric: 40 },
    creatorId: "u-ana",
    contactUserId: "u-ana",
    createdAt: ago(5 * day),
  },
];

const MODELS: Record<Component, string> = {
  cv: "anthropic/claude-sonnet-5.5",
  technical: "anthropic/claude-sonnet-5.5",
  psychometric: "anthropic/claude-haiku-5.5",
};

const JUSTIFY: Record<Component, [string, string, string]> = {
  cv: [
    "Experience and stack match the profile closely; led comparable systems at a similar scale.",
    "Relevant experience, but fewer years than requested and limited ownership of production systems.",
    "Background is mostly in an adjacent field; few of the required skills appear in the résumé.",
  ],
  technical: [
    "Strong result across all sections; design answers are well reasoned and the code is clean.",
    "Solid on fundamentals, weaker on the system-design section; partial solution to the last task.",
    "Did not complete two of four tasks; answers show gaps in core concepts for this role.",
  ],
  psychometric: [
    "Profile shows high conscientiousness and collaboration, both key traits for this position.",
    "Balanced profile; moderate scores on stress tolerance, which this role tests regularly.",
    "Low fit on the traits the position needs most, particularly teamwork and adaptability.",
  ],
};

function justification(c: Component, score: number) {
  return JUSTIFY[c][score >= 80 ? 0 : score >= 65 ? 1 : 2];
}

function total(s: Weights, w: Weights) {
  return Math.round((s.cv * w.cv + s.technical * w.technical + s.psychometric * w.psychometric)) / 100;
}

const pdf = (kind: Component, filename: string) => ({
  kind,
  filename,
  contentType: "application/pdf",
  url: null,
});

const FILENAMES: Record<Component, string> = {
  cv: "CV",
  technical: "Informe_Tecnico",
  psychometric: "Informe_Psicotecnico",
};

interface SeedApplicant {
  id: string;
  name: string | null;
  position: string | null; // code as written in the subject
  hoursAgo: number;
  scores?: Weights; // absent while evaluating / awaiting documents
  missing?: Component[];
  flags?: ApplicantFlag[];
  evaluating?: Component[]; // components still running
  failed?: Component;
  selectedBy?: string;
}

const SEED: SeedApplicant[] = [
  // ENG-2026-007, headcount 2
  { id: "a-01", name: "Valeria Gómez Ríos", position: "ENG-2026-007", hoursAgo: 240, scores: { cv: 92, technical: 88, psychometric: 85 }, selectedBy: "u-ana" },
  { id: "a-02", name: "Diego Fernández Soto", position: "ENG-2026-007", hoursAgo: 230, scores: { cv: 84, technical: 91, psychometric: 74 } },
  { id: "a-03", name: "Camila Herrera Vidal", position: "ENG-2026-007", hoursAgo: 200, scores: { cv: 78, technical: 82, psychometric: 88 } },
  { id: "a-04", name: "Mateo Salazar Luna", position: "ENG-2026-007", hoursAgo: 190, scores: { cv: 88, technical: 76, psychometric: 70 } },
  { id: "a-05", name: "Lucía Paz Mendoza", position: "ENG-2026-007", hoursAgo: 170, scores: { cv: 70, technical: 74, psychometric: 81 } },
  { id: "a-06", name: "Sebastián Rojas Peña", position: "ENG-2026-007", hoursAgo: 150, scores: { cv: 62, technical: 58, psychometric: 77 } },
  { id: "a-07", name: "Isabella Castro Núñez", position: "ENG-2026-007", hoursAgo: 120, scores: { cv: 55, technical: 61, psychometric: 66 } },
  { id: "a-08", name: "Tomás Vargas Ibáñez", position: "ENG-2026-007", hoursAgo: 60, scores: { cv: 81, technical: 69, psychometric: 72 } },
  { id: "a-09", name: "Renata Flores Aguilar", position: "ENG-2026-007", hoursAgo: 4, missing: ["technical"] },
  { id: "a-10", name: "Joaquín Méndez Cruz", position: "ENG-2026-007", hoursAgo: 1, evaluating: ["technical", "psychometric"], scores: { cv: 79, technical: 0, psychometric: 0 } },
  { id: "a-11", name: null, position: "ENG-2026-007", hoursAgo: 30, scores: { cv: 86, technical: 80, psychometric: 79 }, flags: ["missing_name"] },
  // DAT-2026-002, headcount 1
  { id: "a-12", name: "Sofía Cárdenas León", position: "DAT-2026-002", hoursAgo: 160, scores: { cv: 85, technical: 87, psychometric: 80 } },
  { id: "a-13", name: "Andrés Quiroga Paz", position: "DAT-2026-002", hoursAgo: 140, scores: { cv: 76, technical: 79, psychometric: 83 } },
  { id: "a-14", name: "Martina Ortiz Silva", position: "DAT-2026-002", hoursAgo: 110, scores: { cv: 68, technical: 64, psychometric: 71 } },
  { id: "a-15", name: "Nicolás Aranda Ríos", position: "DAT-2026-002", hoursAgo: 80, scores: { cv: 74, technical: 0, psychometric: 78 }, failed: "technical" },
  { id: "a-16", name: "Emilia Chávez Rocha", position: "DAT-2026-002", hoursAgo: 20, missing: ["psychometric", "technical"] },
  // OPS-2026-001, headcount 1
  { id: "a-17", name: "Gabriel Torres Vega", position: "OPS-2026-001", hoursAgo: 70, scores: { cv: 80, technical: 72, psychometric: 90 } },
  { id: "a-18", name: "Daniela Ruiz Campos", position: "OPS-2026-001", hoursAgo: 50, scores: { cv: 58, technical: 66, psychometric: 61 } },
  { id: "a-19", name: "Fernando Lozano Gil", position: "OPS-2026-001", hoursAgo: 8, scores: { cv: 77, technical: 70, psychometric: 84 }, flags: ["non_pdf_attachment"] },
  // Unknown position code in the subject
  { id: "a-20", name: "Paula Benítez Mora", position: "ENG-2026-070", hoursAgo: 12, flags: ["unknown_position"] },
  { id: "a-21", name: "Hugo Medina Sáenz", position: "DAT-2026-002", hoursAgo: 2, flags: ["unmatched_attachment"], missing: [] },
];

function buildApplicant(s: SeedApplicant, positions: Position[], users: User[]): ApplicantDetail {
  const position = positions.find((p) => p.code === s.position) ?? null;
  const flags = new Set<ApplicantFlag>(s.flags ?? []);
  const receivedAt = ago(s.hoursAgo * 60 * 60 * 1000);
  const missing = s.missing ?? [];
  if (missing.length) flags.add("missing_documents");
  if (s.failed) flags.add("evaluation_failed");

  const attachments: Attachment[] = (["cv", "technical", "psychometric"] as Component[])
    .filter((c) => !missing.includes(c))
    .map((c) => pdf(c, `${FILENAMES[c]}_${(s.name ?? "Aplicante").split(" ")[0]}.pdf`));
  if (flags.has("non_pdf_attachment")) {
    attachments[2] = { kind: "psychometric", filename: "Informe_Psicotecnico.docx", contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", url: null };
  }
  if (flags.has("unmatched_attachment")) {
    attachments[1] = { kind: null, filename: "resultados_final_v2.pdf", contentType: "application/pdf", url: null };
  }

  const subject = `DOCUMENTOS APLICANTE – ${s.name ?? ""} – ${s.position ?? ""}`.replace("–  –", "–");
  const base = {
    id: s.id,
    name: s.name,
    positionId: position?.id ?? null,
    positionCode: s.position,
    receivedAt,
    emailSubject: subject,
    attachments,
    selection: null,
    draft: null,
  };

  // Not evaluable: unknown position, missing or unidentified documents.
  if (!position || missing.length || flags.has("unmatched_attachment") || (flags.has("non_pdf_attachment") && !s.scores)) {
    const contact = position ? users.find((u) => u.id === position.contactUserId)! : null;
    return {
      ...base,
      status: !position ? "received" : "awaiting_documents",
      flags: [...flags],
      total: null,
      evaluations: [],
      score: null,
      draft:
        missing.length && contact
          ? {
              to: contact,
              subject: `Missing documents: ${s.name ?? "unnamed applicant"} (${position!.code})`,
              body: `Hi ${contact.name.split(" ")[0]},\n\nThe application from ${s.name ?? "an applicant whose name was not in the subject"} for ${position!.title} (${position!.code}) arrived without the following documents:\n\n${missing.map((m) => `• ${LABEL[m]}`).join("\n")}\n\nCould you request them from the applicant? The evaluation will start as soon as they arrive.\n\nThanks`,
              missing,
              createdAt: receivedAt,
            }
          : null,
    };
  }

  const evaluations: Evaluation[] = (["cv", "technical", "psychometric"] as Component[]).map((c) => {
    const running = s.evaluating?.includes(c);
    const failed = s.failed === c;
    const score = s.scores![c];
    return {
      component: c,
      status: running ? "running" : failed ? "failed" : "ok",
      subScore: running || failed ? null : score,
      justification: running ? null : failed ? "The model returned a malformed answer three times." : justification(c, score),
      model: MODELS[c],
      finishedAt: running ? null : receivedAt,
    };
  });

  if (s.evaluating?.length || s.failed) {
    return { ...base, status: "evaluating", flags: [...flags], total: null, evaluations, score: null };
  }

  const t = total(s.scores!, position.weights);
  const outcome = t < position.threshold ? "discarded" : "ranked";
  const selector = s.selectedBy ? users.find((u) => u.id === s.selectedBy)! : null;
  return {
    ...base,
    status: selector ? "selected" : outcome,
    flags: [...flags],
    total: t,
    evaluations,
    score: {
      total: t,
      subScores: s.scores!,
      weightsUsed: position.weights,
      thresholdUsed: position.threshold,
      outcome,
      reason: outcome === "discarded" ? `Total ${t.toFixed(2)} is below the threshold of ${position.threshold}.` : null,
      scoredAt: receivedAt,
    },
    selection: selector ? { selectedBy: selector, selectedAt: ago(2 * day) } : null,
  };
}

export const LABEL: Record<Component, string> = {
  cv: "Résumé",
  technical: "Technical test report",
  psychometric: "Psychotechnical test report",
};

export function seedState(): MockState {
  const applicants = SEED.map((s) => buildApplicant(s, POSITIONS, USERS));
  const rules: LearnedRule[] = [
    {
      id: "r-1",
      positionId: "p-eng-007",
      text: "Selected backend applicants scored 85 or more on the technical report.",
      rationale: "The one selected applicant scored 88 on the technical report; both discarded applicants scored 61 or less.",
      evidence: { selected: 1, discarded: 2 },
      status: "proposed",
      proposedAt: ago(2 * day),
      decidedBy: null,
      decidedAt: null,
    },
    {
      id: "r-2",
      positionId: null,
      text: "Applicants who describe owning production systems end to end tend to be selected.",
      rationale: "Mentioned in the CV justification of every selected applicant across positions, and in none of the discarded ones.",
      evidence: { selected: 1, discarded: 4 },
      status: "proposed",
      proposedAt: ago(2 * day),
      decidedBy: null,
      decidedAt: null,
    },
    {
      id: "r-3",
      positionId: "p-eng-007",
      text: "Prefer applicants with hands-on PostgreSQL performance tuning.",
      rationale: "Approved after review of the first selection round.",
      evidence: { selected: 1, discarded: 2 },
      status: "approved",
      proposedAt: ago(6 * day),
      decidedBy: USERS[0],
      decidedAt: ago(5 * day),
    },
    {
      id: "r-4",
      positionId: null,
      text: "Applicants from large companies are a better fit.",
      rationale: "Two of the higher-ranked applicants listed large employers.",
      evidence: { selected: 1, discarded: 1 },
      status: "rejected",
      proposedAt: ago(6 * day),
      decidedBy: USERS[1],
      decidedAt: ago(5 * day),
    },
  ];

  const audit: AuditEntry[] = [];
  let n = 0;
  const log = (actor: string, action: string, entity: string, entityId: string, summary: string, at: string) =>
    audit.push({ id: `e-${++n}`, actor, action, entity, entityId, summary, at });
  for (const p of POSITIONS) {
    log(USERS.find((u) => u.id === p.creatorId)!.name, "position.created", "position", p.id, `Created ${p.code} · ${p.title}`, p.createdAt);
  }
  for (const a of applicants) {
    log("email-trigger", "applicant.received", "applicant", a.id, `Email received for ${a.name ?? "unnamed applicant"} (${a.positionCode ?? "no code"})`, a.receivedAt);
    for (const e of a.evaluations.filter((e) => e.status !== "running")) {
      log(`${e.component}-evaluator`, e.status === "failed" ? "evaluation.failed" : "evaluation.completed", "applicant", a.id, e.status === "failed" ? `${LABEL[e.component]} evaluation failed after 3 attempts` : `${LABEL[e.component]} scored ${e.subScore}`, a.receivedAt);
    }
    if (a.draft) log("missing-documents-drafter", "draft.created", "applicant", a.id, `Drafted a request to ${a.draft.to.name} for ${a.draft.missing.length} missing document(s)`, a.receivedAt);
    if (a.selection) log(a.selection.selectedBy.name, "applicant.selected", "applicant", a.id, `Selected ${a.name}`, a.selection.selectedAt);
  }
  for (const r of rules) {
    log("rule-proposer", "rule.proposed", "rule", r.id, `Proposed: “${r.text}”`, r.proposedAt);
    if (r.decidedBy) log(r.decidedBy.name, `rule.${r.status}`, "rule", r.id, `${r.status === "approved" ? "Approved" : "Rejected"}: “${r.text}”`, r.decidedAt!);
  }
  audit.sort((a, b) => b.at.localeCompare(a.at));

  return {
    users: USERS,
    positions: POSITIONS,
    applicants,
    rules,
    audit,
    counters: { "ENG-2026": 7, "DAT-2026": 2, "OPS-2026": 1 },
  };
}

"use client";

import Link from "next/link";
import { use, useState } from "react";
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  CheckIcon,
  CopyIcon,
  FileTextIcon,
  FileWarningIcon,
  Loader2Icon,
  MailIcon,
  XCircleIcon,
} from "lucide-react";
import { useApplicant, usePosition, useRanking, useSelectApplicant } from "@/lib/queries";
import { COMPONENTS, type ApplicantDetail, type Component, type Position } from "@/lib/api/types";
import {
  COMPONENT_COLOR,
  COMPONENT_DOC,
  COMPONENT_LABEL,
  FLAG_HELP,
  FLAG_LABEL,
  fmtDateTime,
  fmtScore,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import { ApplicantName, StatusBadge } from "@/components/app/status";
import { ComponentLegend, ContributionBar } from "@/components/app/score";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmSelectDialog } from "@/components/app/confirm-select-dialog";

export function ApplicantView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const applicant = useApplicant(id);

  if (applicant.isLoading) return <Skeleton className="h-96 rounded-xl" />;
  if (applicant.error || !applicant.data) {
    return <p className="text-sm text-danger">{applicant.error?.message ?? "Applicant not found"}</p>;
  }
  return <Detail a={applicant.data} />;
}

function Detail({ a }: { a: ApplicantDetail }) {
  const position = usePosition(a.positionId ?? "");
  const p = a.positionId ? position.data : undefined;

  return (
    <div className="space-y-6">
      <Link
        href={p ? `/positions/${p.id}` : "/"}
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" />
        {p ? `${p.code} · ${p.title}` : "Inbox"}
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            <ApplicantName name={a.name} />
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <StatusBadge status={a.status} />
            <span>Received {fmtDateTime(a.receivedAt)}</span>
          </div>
        </div>
        {p && <SelectAction a={a} position={p} />}
      </div>

      {a.flags.length > 0 && (
        <div className="space-y-2">
          {a.flags.map((f) => (
            <div
              key={f}
              className="flex gap-3 rounded-xl border border-warn/30 bg-warn-soft px-4 py-3 text-sm"
            >
              <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-warn" />
              <div>
                <div className="font-medium text-warn">{FLAG_LABEL[f]}</div>
                <div className="text-foreground/80">
                  {f === "unknown_position"
                    ? `The subject says “${a.positionCode ?? ""}”, which matches no position. ${FLAG_HELP[f]}`
                    : FLAG_HELP[f]}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          {a.score && <ScoreCard a={a} />}
          <Evaluations a={a} />
          {a.draft && <Draft a={a} />}
        </div>
        <aside className="space-y-6">
          <Section title="Email">
            <div className="text-xs text-muted-foreground">Subject</div>
            <div className="mt-0.5 font-mono text-xs break-words">{a.emailSubject}</div>
            <div className="mt-3 text-xs text-muted-foreground">
              Name and position code come from the subject only. The body is not read.
            </div>
          </Section>
          <Attachments a={a} />
          {a.selection && (
            <Section title="Selection">
              <div className="flex items-center gap-2 text-sm">
                <CheckIcon className="size-4 text-ok" />
                Selected by {a.selection.selectedBy.name}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">{fmtDateTime(a.selection.selectedAt)}</div>
            </Section>
          )}
        </aside>
      </div>
    </div>
  );
}

function Section({
  title,
  action,
  children,
  className,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-xl bg-card p-5 ring-1 ring-foreground/10", className)}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function ScoreCard({ a }: { a: ApplicantDetail }) {
  const s = a.score!;
  const discarded = s.outcome === "discarded";
  return (
    <Section
      title="Score"
      action={<span className="text-xs text-muted-foreground">Scored {fmtDateTime(s.scoredAt)}</span>}
    >
      <div className="flex items-end gap-6">
        <div>
          <div className={cn("text-5xl font-semibold tracking-tight tabular", discarded ? "text-danger" : "text-foreground")}>
            {fmtScore(s.total)}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            out of 100 · threshold <span className="tabular font-medium text-foreground">{s.thresholdUsed}</span>
          </div>
        </div>
        <div className="flex-1 pb-2">
          <ContributionBar subScores={s.subScores} weights={s.weightsUsed} threshold={s.thresholdUsed} height="h-4" />
          <ComponentLegend weights={s.weightsUsed} className="mt-3" />
        </div>
      </div>

      {discarded && (
        <div className="mt-4 flex gap-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          <XCircleIcon className="mt-0.5 size-4 shrink-0" />
          <span>
            Discarded. {s.reason} Discarded applicants stay on record and cannot be reinstated.
          </span>
        </div>
      )}

      <table className="mt-5 w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th className="pb-2 font-normal">Component</th>
            <th className="pb-2 text-right font-normal">Sub-score</th>
            <th className="pb-2 text-right font-normal">Weight</th>
            <th className="pb-2 text-right font-normal">Points</th>
          </tr>
        </thead>
        <tbody className="tabular">
          {COMPONENTS.map((c) => (
            <tr key={c} className="border-t">
              <td className="py-2">
                <span className="inline-flex items-center gap-2">
                  <span className="size-2.5 rounded-[3px]" style={{ background: COMPONENT_COLOR[c] }} />
                  {COMPONENT_LABEL[c]}
                </span>
              </td>
              <td className="py-2 text-right">{s.subScores[c]}</td>
              <td className="py-2 text-right text-muted-foreground">× {s.weightsUsed[c]}%</td>
              <td className="py-2 text-right font-medium">{((s.subScores[c] * s.weightsUsed[c]) / 100).toFixed(1)}</td>
            </tr>
          ))}
          <tr className="border-t font-semibold">
            <td className="py-2" colSpan={3}>
              Total
            </td>
            <td className="py-2 text-right">{fmtScore(s.total)}</td>
          </tr>
        </tbody>
      </table>
      <p className="mt-3 text-xs text-muted-foreground">
        These are the weights and threshold in force when this applicant was scored. Later changes to the position do
        not rewrite this score.
      </p>
    </Section>
  );
}

function Evaluations({ a }: { a: ApplicantDetail }) {
  const byComponent = new Map(a.evaluations.map((e) => [e.component, e]));
  return (
    <Section title="Evaluator justifications">
      {a.evaluations.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {a.positionId
            ? "Evaluation starts once all three documents have arrived and been recognized."
            : "This applicant cannot be evaluated until the position code is resolved."}
        </p>
      ) : (
        <div className="divide-y">
          {COMPONENTS.map((c) => {
            const e = byComponent.get(c);
            return (
              <div key={c} className="flex gap-4 py-3 first:pt-0 last:pb-0">
                <div
                  className="flex size-11 shrink-0 items-center justify-center rounded-lg text-base font-semibold tabular"
                  style={{
                    background: `color-mix(in oklch, ${COMPONENT_COLOR[c]} 14%, transparent)`,
                    color: `color-mix(in oklch, ${COMPONENT_COLOR[c]} 75%, black)`,
                  }}
                >
                  {e?.status === "running" ? (
                    <Loader2Icon className="size-4 animate-spin" />
                  ) : e?.status === "failed" ? (
                    <XCircleIcon className="size-4 text-danger" />
                  ) : (
                    (e?.subScore ?? "—")
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-medium">{COMPONENT_DOC[c]}</div>
                  <p
                    className={cn(
                      "mt-0.5 text-sm",
                      e?.status === "failed" ? "text-danger" : "text-foreground/80",
                    )}
                  >
                    {e?.status === "running" ? "Evaluating…" : (e?.justification ?? "Not evaluated.")}
                  </p>
                  {e && <div className="mt-1 font-mono text-[11px] text-muted-foreground">{e.model}</div>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}

function Attachments({ a }: { a: ApplicantDetail }) {
  const present = new Set(a.attachments.map((x) => x.kind).filter(Boolean) as Component[]);
  const missing = COMPONENTS.filter((c) => !present.has(c));
  return (
    <Section title="Documents">
      <ul className="space-y-2">
        {a.attachments.map((x) => {
          const problem = x.kind === null || x.contentType !== "application/pdf";
          return (
            <li key={x.filename} className="flex items-start gap-2.5">
              {problem ? (
                <FileWarningIcon className="mt-0.5 size-4 shrink-0 text-warn" />
              ) : (
                <FileTextIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              )}
              <div className="min-w-0">
                {x.url ? (
                  <a href={x.url} target="_blank" rel="noreferrer" className="block truncate text-sm hover:underline">
                    {x.filename}
                  </a>
                ) : (
                  <div className="truncate text-sm">{x.filename}</div>
                )}
                <div className={cn("text-xs", problem ? "text-warn" : "text-muted-foreground")}>
                  {x.kind === null
                    ? "Not recognized by filename"
                    : x.contentType !== "application/pdf"
                      ? `${COMPONENT_DOC[x.kind]} · not a PDF`
                      : COMPONENT_DOC[x.kind]}
                </div>
              </div>
            </li>
          );
        })}
        {missing.map((c) => (
          <li key={c} className="flex items-start gap-2.5">
            <FileWarningIcon className="mt-0.5 size-4 shrink-0 text-danger" />
            <div>
              <div className="text-sm text-danger">Missing</div>
              <div className="text-xs text-muted-foreground">{COMPONENT_DOC[c]}</div>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Draft({ a }: { a: ApplicantDetail }) {
  const d = a.draft!;
  const [copied, setCopied] = useState(false);
  async function copy() {
    await navigator.clipboard.writeText(`To: ${d.to.email}\nSubject: ${d.subject}\n\n${d.body}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }
  return (
    <Section
      title="Missing-documents request (draft)"
      action={
        <Button variant="outline" size="sm" onClick={copy}>
          {copied ? <CheckIcon /> : <CopyIcon />}
          {copied ? "Copied" : "Copy"}
        </Button>
      }
    >
      <div className="rounded-lg border bg-muted/40">
        <div className="space-y-1 border-b px-4 py-2.5 text-xs">
          <div className="flex gap-2">
            <span className="w-14 text-muted-foreground">To</span>
            <span>
              {d.to.name} &lt;{d.to.email}&gt;
            </span>
          </div>
          <div className="flex gap-2">
            <span className="w-14 text-muted-foreground">Subject</span>
            <span>{d.subject}</span>
          </div>
        </div>
        <pre className="px-4 py-3 font-sans text-sm whitespace-pre-wrap text-foreground/90">{d.body}</pre>
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
        <MailIcon className="size-3.5" />
        Drafted by the missing-documents agent. This system never sends email. Copy it and send it yourself.
      </p>
    </Section>
  );
}

function SelectAction({ a, position }: { a: ApplicantDetail; position: Position }) {
  const ranking = useRanking(position.id);
  const select = useSelectApplicant();
  if (a.status === "selected") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg bg-ok-soft px-3 py-1.5 text-sm font-medium text-ok">
        <CheckIcon className="size-4" /> Selected for hiring
      </span>
    );
  }
  if (a.status !== "ranked") return null;
  const taken = ranking.data?.selectedCount ?? 0;
  const full = taken >= position.headcount;
  const rank = ranking.data?.entries.find((e) => e.applicantId === a.id)?.rank;
  return (
    <div className="flex items-center gap-3">
      <div className="text-right text-xs text-muted-foreground">
        {rank && (
          <div>
            Rank <span className="font-medium text-foreground tabular">#{rank}</span> of {ranking.data?.entries.length}
          </div>
        )}
        <div className="tabular">
          {taken} of {position.headcount} selected
        </div>
      </div>
      <ConfirmSelectDialog
        name={a.name}
        position={position}
        taken={taken}
        disabled={full || select.isPending}
        onConfirm={() => select.mutate(a.id)}
      />
    </div>
  );
}

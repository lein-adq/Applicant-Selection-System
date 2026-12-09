"use client";

import { useState } from "react";
import { CheckIcon, PencilIcon, ShieldCheckIcon, XIcon } from "lucide-react";
import { usePositions, useRuleActions, useRules } from "@/lib/queries";
import type { LearnedRule, RuleStatus } from "@/lib/api/types";
import { fmtDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { EmptyState, PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";

const TABS: { id: RuleStatus; label: string; help: string }[] = [
  { id: "proposed", label: "Awaiting review", help: "Proposed by the system from past selections and discards. None of these affect scoring until approved." },
  { id: "approved", label: "Approved", help: "In effect. The evaluators use these when scoring new applicants. Editing one sends it back for review." },
  { id: "rejected", label: "Rejected", help: "Kept for the record. Rejected rules never affect scoring." },
];

export default function RulesPage() {
  const [tab, setTab] = useState<RuleStatus>("proposed");
  const all = useRules();
  const rules = (all.data ?? []).filter((r) => r.status === tab);
  const count = (s: RuleStatus) => all.data?.filter((r) => r.status === s).length ?? 0;
  const current = TABS.find((t) => t.id === tab)!;

  return (
    <>
      <PageHeader
        title="Learned rules"
        description="With every selection and discard, the system proposes plain-language rules about what a good profile looks like. A rule changes scoring only after someone in HR approves it."
      />

      <div className="mb-4 flex gap-6 border-b">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "-mb-px border-b-2 pb-2.5 text-sm transition-colors",
              tab === t.id
                ? "border-primary font-medium text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
            <span
              className={cn(
                "ml-1.5 rounded-full px-1.5 text-xs tabular",
                t.id === "proposed" && count(t.id) ? "bg-primary text-primary-foreground" : "text-muted-foreground",
              )}
            >
              {count(t.id)}
            </span>
          </button>
        ))}
      </div>
      <p className="mb-5 text-sm text-muted-foreground">{current.help}</p>

      {all.isLoading && <Skeleton className="h-40 rounded-xl" />}
      {!all.isLoading && rules.length === 0 && (
        <EmptyState title={tab === "proposed" ? "Nothing to review" : "No rules here yet"}>
          {tab === "proposed" ? "New proposals appear after HR selects applicants." : undefined}
        </EmptyState>
      )}
      <div className="space-y-3">
        {rules.map((r) => (
          <RuleCard key={r.id} rule={r} />
        ))}
      </div>
    </>
  );
}

function RuleCard({ rule }: { rule: LearnedRule }) {
  const positions = usePositions();
  const { approve, reject, edit } = useRuleActions();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(rule.text);
  const position = positions.data?.find((p) => p.id === rule.positionId);
  const busy = approve.isPending || reject.isPending || edit.isPending;

  return (
    <div
      className={cn(
        "rounded-xl bg-card p-5 ring-1 ring-foreground/10",
        rule.status === "rejected" && "opacity-70",
      )}
    >
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-secondary-foreground">
          {position ? position.code : "All positions"}
        </span>
        <span>Proposed {fmtDate(rule.proposedAt)}</span>
        <span>·</span>
        <span className="tabular">
          Based on {rule.evidence.selected} selected and {rule.evidence.discarded} discarded
        </span>
      </div>

      {editing ? (
        <div className="mt-3 space-y-2">
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} autoFocus />
          {rule.status === "approved" && (
            <p className="text-xs text-warn">Saving an edit moves this rule back to review until it is approved again.</p>
          )}
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={!text.trim() || text.trim() === rule.text || busy}
              onClick={() => edit.mutate({ id: rule.id, text }, { onSuccess: () => setEditing(false) })}
            >
              Save edit
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setText(rule.text);
                setEditing(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <p className={cn("mt-3 text-base font-medium", rule.status === "rejected" && "line-through decoration-muted-foreground/50")}>
          {rule.text}
        </p>
      )}
      <p className="mt-1.5 text-sm text-muted-foreground">{rule.rationale}</p>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-3">
        <div className="text-xs text-muted-foreground">
          {rule.decidedBy && rule.decidedAt && (
            <span className="inline-flex items-center gap-1.5">
              {rule.status === "approved" ? (
                <ShieldCheckIcon className="size-3.5 text-ok" />
              ) : (
                <XIcon className="size-3.5" />
              )}
              {rule.status === "approved" ? "Approved" : "Rejected"} by {rule.decidedBy.name} on {fmtDate(rule.decidedAt)}
            </span>
          )}
        </div>
        {!editing && rule.status !== "rejected" && (
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => setEditing(true)} disabled={busy}>
              <PencilIcon /> Edit
            </Button>
            <Button size="sm" variant="destructive" onClick={() => reject.mutate(rule.id)} disabled={busy}>
              <XIcon /> {rule.status === "approved" ? "Withdraw" : "Reject"}
            </Button>
            {rule.status === "proposed" && (
              <Button size="sm" onClick={() => approve.mutate(rule.id)} disabled={busy}>
                <CheckIcon /> Approve
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import { useApplicants, usePositions } from "@/lib/queries";
import { useNow } from "@/lib/use-hydrated";
import { PageHeader, Stat } from "@/components/app/page-header";
import { ApplicantTable, type InboxFilter, filterApplicants } from "@/components/app/applicant-table";
import { cn } from "@/lib/utils";

const TABS: { id: InboxFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "attention", label: "Needs attention" },
  { id: "progress", label: "In progress" },
  { id: "ranked", label: "Ranked" },
  { id: "selected", label: "Selected" },
  { id: "discarded", label: "Discarded" },
];

export default function InboxPage() {
  const applicants = useApplicants();
  const positions = usePositions();
  const [tab, setTab] = useState<InboxFilter>("all");
  const [positionId, setPositionId] = useState<string>("any");

  const scoped = useMemo(
    () => (applicants.data ?? []).filter((a) => positionId === "any" || a.positionId === positionId),
    [applicants.data, positionId],
  );
  const counts = useMemo(
    () => Object.fromEntries(TABS.map((t) => [t.id, filterApplicants(scoped, t.id).length])) as Record<InboxFilter, number>,
    [scoped],
  );
  const rows = filterApplicants(scoped, tab);
  const all = applicants.data ?? [];
  const now = useNow();
  const dayAgo = now == null ? null : now - 24 * 60 * 60 * 1000;

  return (
    <>
      <PageHeader
        title="Inbox"
        description="Every applicant email the system has read, newest first. Flags mark missing or unrecognized information. The system never fills it in by guessing."
      />

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Received, last 24 h" value={dayAgo == null ? "—" : all.filter((a) => new Date(a.receivedAt).getTime() > dayAgo).length} hint={`${all.length} in total`} />
        <Stat label="In progress" value={filterApplicants(all, "progress").length} hint="Awaiting documents or evaluating" />
        <Stat
          label="Needs attention"
          value={filterApplicants(all, "attention").length}
          tone={filterApplicants(all, "attention").length ? "warn" : undefined}
          hint="Flagged for HR"
        />
        <Stat label="Ranked, not yet selected" value={filterApplicants(all, "ranked").length} hint="Across all positions" />
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "rounded-md px-2.5 py-1 text-sm transition-colors",
                tab === t.id ? "bg-card font-medium shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
              <span
                className={cn(
                  "ml-1.5 text-xs tabular",
                  t.id === "attention" && counts[t.id] ? "text-warn" : "text-muted-foreground",
                )}
              >
                {counts[t.id] ?? 0}
              </span>
            </button>
          ))}
        </div>
        <select
          value={positionId}
          onChange={(e) => setPositionId(e.target.value)}
          className="h-8 rounded-lg border border-input bg-card px-2.5 text-sm"
          aria-label="Filter by position"
        >
          <option value="any">All positions</option>
          {positions.data?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.code} · {p.title}
            </option>
          ))}
        </select>
      </div>

      <ApplicantTable rows={rows} positions={positions.data ?? []} loading={applicants.isLoading} />
    </>
  );
}

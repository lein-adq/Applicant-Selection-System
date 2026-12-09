"use client";

import { use, useState } from "react";
import { useApplicants, usePosition, usePositions, useUsers } from "@/lib/queries";
import { fmtDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { ApplicantTable } from "@/components/app/applicant-table";
import { RankingPanel } from "./ranking-panel";
import { SettingsPanel } from "./settings-panel";

type Tab = "ranking" | "applicants" | "settings" | "profile";

export function PositionView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const position = usePosition(id);
  const users = useUsers();
  const applicants = useApplicants({ positionId: id });
  const positions = usePositions();
  const [tab, setTab] = useState<Tab>("ranking");

  if (position.isLoading) return <Skeleton className="h-96 rounded-xl" />;
  if (!position.data) return <p className="text-sm text-danger">{position.error?.message ?? "Position not found"}</p>;
  const p = position.data;
  const contact = users.data?.find((u) => u.id === p.contactUserId);
  const flagged = applicants.data?.filter((a) => a.flags.length).length ?? 0;

  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: "ranking", label: "Ranking" },
    { id: "applicants", label: "All applicants", badge: applicants.data?.length },
    { id: "settings", label: "Scoring settings" },
    { id: "profile", label: "Job profile" },
  ];

  return (
    <>
      <div className="mb-6">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-secondary px-2 py-0.5 font-mono text-xs font-medium text-secondary-foreground">
            {p.code}
          </span>
          <span className="text-xs text-muted-foreground">
            Created {fmtDate(p.createdAt)} · HR contact {contact?.name ?? "…"}
          </span>
        </div>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{p.title}</h1>
        <div className="mt-1 text-sm text-muted-foreground">
          {p.headcount} {p.headcount === 1 ? "person" : "people"} needed · discard below{" "}
          <span className="tabular font-medium text-foreground">{p.threshold}</span> · weights Résumé {p.weights.cv}%,
          Technical {p.weights.technical}%, Psychometric {p.weights.psychometric}%
        </div>
      </div>

      <div className="mb-6 flex gap-6 border-b">
        {tabs.map((t) => (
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
            {t.badge != null && <span className="ml-1.5 text-xs text-muted-foreground tabular">{t.badge}</span>}
            {t.id === "applicants" && flagged > 0 && (
              <span className="ml-1.5 inline-block size-1.5 -translate-y-0.5 rounded-full bg-warn" />
            )}
          </button>
        ))}
      </div>

      {tab === "ranking" && <RankingPanel position={p} />}
      {tab === "applicants" && (
        <ApplicantTable
          rows={applicants.data ?? []}
          positions={positions.data ?? []}
          loading={applicants.isLoading}
          hidePosition
        />
      )}
      {tab === "settings" && <SettingsPanel position={p} />}
      {tab === "profile" && (
        <div className="max-w-3xl rounded-xl bg-card p-6 ring-1 ring-foreground/10">
          <h2 className="text-sm font-semibold">Description</h2>
          <p className="mt-2 text-sm leading-relaxed whitespace-pre-wrap text-foreground/85">{p.description}</p>
          <p className="mt-4 text-xs text-muted-foreground">
            The three evaluators score each applicant against this text, together with the learned rules HR has
            approved.
          </p>
        </div>
      )}
    </>
  );
}

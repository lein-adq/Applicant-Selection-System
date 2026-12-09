"use client";

import Link from "next/link";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from "recharts";
import { CheckIcon } from "lucide-react";
import { useRanking, useSelectApplicant } from "@/lib/queries";
import { COMPONENTS, type Position, type RankingEntry } from "@/lib/api/types";
import { COMPONENT_COLOR, COMPONENT_LABEL, fmtScore } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { ApplicantName, Flags } from "@/components/app/status";
import { ComponentLegend, SubScore } from "@/components/app/score";
import { EmptyState } from "@/components/app/page-header";
import { ConfirmSelectDialog } from "@/components/app/confirm-select-dialog";

// Distinct from the component colours so applicants are never mistaken for documents.
const COMPARE_COLORS = ["oklch(0.35 0.03 250)", "oklch(0.55 0.17 300)", "oklch(0.68 0.15 35)"];
const MAX_COMPARE = 3;

const contributionConfig = {
  cv: { label: COMPONENT_LABEL.cv, color: COMPONENT_COLOR.cv },
  technical: { label: COMPONENT_LABEL.technical, color: COMPONENT_COLOR.technical },
  psychometric: { label: COMPONENT_LABEL.psychometric, color: COMPONENT_COLOR.psychometric },
} satisfies ChartConfig;

export function RankingPanel({ position }: { position: Position }) {
  const ranking = useRanking(position.id);
  const select = useSelectApplicant();
  const [compare, setCompare] = useState<string[]>([]);

  if (ranking.isLoading) return <Skeleton className="h-96 rounded-xl" />;
  if (!ranking.data) return null;
  const { entries, discarded, selectedCount } = ranking.data;
  const full = selectedCount >= position.headcount;

  if (!entries.length && !discarded.length) {
    return (
      <EmptyState title="No scored applicants yet">
        Applicants appear here once all three documents have been evaluated.
      </EmptyState>
    );
  }

  const toggle = (id: string) =>
    setCompare((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length < MAX_COMPARE ? [...c, id] : c));

  return (
    <div className="space-y-6">
      <SelectionBar position={position} selected={selectedCount} />

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <ContributionChart position={position} entries={entries} discarded={discarded} />
        <ComparePanel entries={entries.filter((e) => compare.includes(e.applicantId))} />
      </div>

      <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold">Ranking</h2>
            <p className="text-xs text-muted-foreground">
              Highest total first; ties go to whoever applied first. Tick up to {MAX_COMPARE} applicants to compare.
            </p>
          </div>
          <ComponentLegend weights={position.weights} />
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="w-10 py-2 pl-4" />
              <th className="w-10 py-2 font-normal">#</th>
              <th className="py-2 font-normal">Applicant</th>
              {COMPONENTS.map((c) => (
                <th key={c} className="w-24 py-2 text-right font-normal">
                  {COMPONENT_LABEL[c]}
                </th>
              ))}
              <th className="w-20 py-2 text-right font-normal">Total</th>
              <th className="w-36 py-2 pr-4 text-right font-normal" />
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr
                key={e.applicantId}
                className={cn("border-b last:border-0", e.status === "selected" && "bg-ok-soft/50")}
              >
                <td className="py-3 pl-4">
                  <Checkbox
                    checked={compare.includes(e.applicantId)}
                    onCheckedChange={() => toggle(e.applicantId)}
                    disabled={!compare.includes(e.applicantId) && compare.length >= MAX_COMPARE}
                    aria-label="Compare"
                  />
                </td>
                <td className="py-3 font-mono text-xs text-muted-foreground tabular">{e.rank}</td>
                <td className="py-3">
                  <Link href={`/applicants/${e.applicantId}`} className="font-medium hover:underline">
                    <ApplicantName name={e.name} />
                  </Link>
                  <Flags flags={e.flags} className="mt-1" />
                </td>
                {COMPONENTS.map((c) => (
                  <td key={c} className="py-3 text-right">
                    <SubScore value={e.subScores[c]} component={c} />
                  </td>
                ))}
                <td className="py-3 text-right text-base font-semibold tabular">{fmtScore(e.total)}</td>
                <td className="py-3 pr-4 text-right">
                  {e.status === "selected" ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-ok">
                      <CheckIcon className="size-3.5" /> Selected
                    </span>
                  ) : (
                    <ConfirmSelectDialog
                      size="sm"
                      name={e.name}
                      position={position}
                      taken={selectedCount}
                      disabled={full || select.isPending}
                      onConfirm={() => select.mutate(e.applicantId)}
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!entries.length && (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground">
            Nobody has passed the threshold of {position.threshold} yet.
          </p>
        )}
      </div>

      {discarded.length > 0 && (
        <div className="rounded-xl bg-card ring-1 ring-foreground/10">
          <div className="border-b px-4 py-3">
            <h2 className="text-sm font-semibold">Discarded</h2>
            <p className="text-xs text-muted-foreground">
              Scored below the threshold in force at the time. They stay on record and cannot be reinstated.
            </p>
          </div>
          <ul>
            {discarded.map((d) => (
              <li key={d.applicantId} className="flex items-center justify-between border-b px-4 py-2.5 text-sm last:border-0">
                <Link href={`/applicants/${d.applicantId}`} className="text-muted-foreground hover:text-foreground hover:underline">
                  <ApplicantName name={d.name} />
                </Link>
                <span className="font-semibold text-danger tabular">{fmtScore(d.total)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function SelectionBar({ position, selected }: { position: Position; selected: number }) {
  const full = selected >= position.headcount;
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-xl bg-card px-5 py-4 ring-1 ring-foreground/10">
      <div className="text-sm">
        <span className="font-semibold tabular">
          {selected} of {position.headcount}
        </span>{" "}
        <span className="text-muted-foreground">selected for hiring</span>
      </div>
      <div className="flex min-w-40 flex-1 gap-1.5">
        {Array.from({ length: position.headcount }, (_, i) => (
          <div key={i} className={cn("h-2 flex-1 rounded-full", i < selected ? "bg-ok" : "bg-muted")} />
        ))}
      </div>
      <div className={cn("text-xs", full ? "font-medium text-ok" : "text-muted-foreground")}>
        {full ? "All places filled. Selection is closed." : `${position.headcount - selected} left`}
      </div>
    </div>
  );
}

function ContributionChart({
  position,
  entries,
  discarded,
}: {
  position: Position;
  entries: RankingEntry[];
  discarded: { applicantId: string; name: string | null; total: number }[];
}) {
  const data = entries.map((e) => ({
    name: e.name ?? "Name missing",
    ...Object.fromEntries(COMPONENTS.map((c) => [c, +((e.subScores[c] * position.weights[c]) / 100).toFixed(2)])),
    total: e.total,
  }));
  const height = Math.max(180, data.length * 34 + 40);
  return (
    <div className="rounded-xl bg-card p-5 ring-1 ring-foreground/10">
      <div className="mb-1 flex items-baseline justify-between">
        <h2 className="text-sm font-semibold">What makes up each score</h2>
        <span className="text-xs text-muted-foreground">
          {discarded.length} discarded below {position.threshold}
        </span>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">Points each document contributes to the total. The dashed line is the threshold.</p>
      <ChartContainer config={contributionConfig} className="aspect-auto w-full" style={{ height }}>
        <BarChart data={data} layout="vertical" margin={{ left: 0, right: 12, top: 4, bottom: 0 }} barCategoryGap={8}>
          <CartesianGrid horizontal={false} />
          <XAxis type="number" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickLine={false} axisLine={false} />
          <YAxis type="category" dataKey="name" width={150} tickLine={false} axisLine={false} tick={{ fontSize: 12 }} />
          <ChartTooltip cursor={{ fill: "var(--muted)" }} content={<ChartTooltipContent />} />
          {COMPONENTS.map((c, i) => (
            <Bar
              key={c}
              dataKey={c}
              stackId="s"
              fill={`var(--color-${c})`}
              radius={i === COMPONENTS.length - 1 ? [0, 4, 4, 0] : 0}
            />
          ))}
          <ReferenceLine
            x={position.threshold}
            stroke="var(--foreground)"
            strokeDasharray="4 3"
            strokeOpacity={0.6}
            label={{ value: `${position.threshold}`, position: "top", fontSize: 11, fill: "var(--muted-foreground)" }}
          />
        </BarChart>
      </ChartContainer>
    </div>
  );
}

function ComparePanel({ entries }: { entries: RankingEntry[] }) {
  const data = COMPONENTS.map((c) => ({
    component: COMPONENT_LABEL[c],
    ...Object.fromEntries(entries.map((e) => [e.applicantId, e.subScores[c]])),
  }));
  const config = Object.fromEntries(
    entries.map((e, i) => [e.applicantId, { label: e.name ?? "Name missing", color: COMPARE_COLORS[i] }]),
  ) satisfies ChartConfig;

  return (
    <div className="flex flex-col rounded-xl bg-card p-5 ring-1 ring-foreground/10">
      <h2 className="text-sm font-semibold">Compare sub-scores</h2>
      <p className="mb-3 text-xs text-muted-foreground">Raw sub-scores (0–100), before weighting.</p>
      {entries.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          Tick applicants in the ranking below to compare them here.
        </div>
      ) : (
        <>
          <ChartContainer config={config} className="aspect-auto h-56 w-full">
            <BarChart data={data} margin={{ left: -16, right: 4, top: 8, bottom: 0 }} barCategoryGap="22%" barGap={3}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="component" tickLine={false} axisLine={false} />
              <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tickLine={false} axisLine={false} />
              <ChartTooltip cursor={{ fill: "var(--muted)" }} content={<ChartTooltipContent />} />
              {entries.map((e) => (
                <Bar key={e.applicantId} dataKey={e.applicantId} fill={`var(--color-${e.applicantId})`} radius={[3, 3, 0, 0]} />
              ))}
            </BarChart>
          </ChartContainer>
          <div className="mt-2 space-y-1.5">
            {entries.map((e, i) => (
              <div key={e.applicantId} className="flex items-center justify-between text-sm">
                <span className="inline-flex items-center gap-2">
                  <span className="size-2.5 rounded-full" style={{ background: COMPARE_COLORS[i] }} />
                  <ApplicantName name={e.name} />
                </span>
                <span className="text-xs text-muted-foreground tabular">
                  {COMPONENTS.map((c) => e.subScores[c]).join(" / ")} → <span className="font-semibold text-foreground">{fmtScore(e.total)}</span>
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

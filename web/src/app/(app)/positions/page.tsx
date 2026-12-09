"use client";

import Link from "next/link";
import { AlertTriangleIcon, ArrowRightIcon } from "lucide-react";
import { usePositions } from "@/lib/queries";
import { fmtDate } from "@/lib/format";
import { EmptyState, PageHeader } from "@/components/app/page-header";
import { NewPositionDialog } from "@/components/app/new-position-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export default function PositionsPage() {
  const positions = usePositions();

  return (
    <>
      <PageHeader
        title="Positions"
        description="Each position has its own threshold, score weights and HR contact. Selections are capped at the number of people needed."
        actions={<NewPositionDialog />}
      />

      {positions.isLoading && (
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-48 rounded-xl" />
          ))}
        </div>
      )}

      {positions.data?.length === 0 && (
        <EmptyState title="No positions yet">Create one to start receiving applicants.</EmptyState>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {positions.data?.map((p) => {
          const { counts } = p;
          const full = counts.selected >= p.headcount;
          return (
            <Link
              key={p.id}
              href={`/positions/${p.id}`}
              className="group flex flex-col rounded-xl bg-card p-5 ring-1 ring-foreground/10 transition-shadow hover:shadow-md hover:ring-primary/30"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-mono text-xs text-muted-foreground">{p.code}</div>
                  <div className="mt-0.5 truncate text-base font-semibold">{p.title}</div>
                </div>
                <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
              </div>
              <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{p.description}</p>

              <div className="mt-4">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="text-muted-foreground">Selected</span>
                  <span className={cn("tabular font-medium", full && "text-ok")}>
                    {counts.selected} of {p.headcount}
                  </span>
                </div>
                <div className="mt-1.5 flex gap-1">
                  {Array.from({ length: p.headcount }, (_, i) => (
                    <div
                      key={i}
                      className={cn("h-1.5 flex-1 rounded-full", i < counts.selected ? "bg-ok" : "bg-muted")}
                    />
                  ))}
                </div>
              </div>

              <div className="mt-4 grid grid-cols-4 gap-2 border-t pt-3 text-center">
                <Count label="Applicants" value={counts.total} />
                <Count label="In progress" value={counts.inProgress} />
                <Count label="Ranked" value={counts.ranked + counts.selected} />
                <Count label="Discarded" value={counts.discarded} muted />
              </div>

              <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  Threshold <span className="tabular font-medium text-foreground">{p.threshold}</span> · created{" "}
                  {fmtDate(p.createdAt)}
                </span>
                {counts.flagged > 0 && (
                  <span className="inline-flex items-center gap-1 font-medium text-warn">
                    <AlertTriangleIcon className="size-3.5" />
                    {counts.flagged} need attention
                  </span>
                )}
              </div>
            </Link>
          );
        })}
      </div>
    </>
  );
}

function Count({ label, value, muted }: { label: string; value: number; muted?: boolean }) {
  return (
    <div>
      <div className={cn("text-lg font-semibold tabular", muted && "text-muted-foreground")}>{value}</div>
      <div className="text-[11px] text-muted-foreground">{label}</div>
    </div>
  );
}

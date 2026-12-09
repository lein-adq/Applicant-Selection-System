"use client";

import { useRouter } from "next/navigation";
import type { ApplicantListItem, Position } from "@/lib/api/types";
import { fmtDateTime, fmtRelative, fmtScore } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useNow } from "@/lib/use-hydrated";
import { ApplicantName, Flags, StatusBadge } from "./status";
import { EmptyState } from "./page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type InboxFilter = "all" | "attention" | "progress" | "ranked" | "selected" | "discarded";

export function filterApplicants(rows: ApplicantListItem[], f: InboxFilter) {
  switch (f) {
    case "attention":
      return rows.filter((a) => a.flags.length > 0);
    case "progress":
      return rows.filter((a) => ["received", "awaiting_documents", "evaluating"].includes(a.status));
    case "ranked":
      return rows.filter((a) => a.status === "ranked");
    case "selected":
      return rows.filter((a) => a.status === "selected");
    case "discarded":
      return rows.filter((a) => a.status === "discarded");
    default:
      return rows;
  }
}

export function ApplicantTable({
  rows,
  positions,
  loading,
  hidePosition,
}: {
  rows: ApplicantListItem[];
  positions: Position[];
  loading?: boolean;
  hidePosition?: boolean;
}) {
  const router = useRouter();
  const now = useNow();
  const byId = new Map(positions.map((p) => [p.id, p]));

  if (loading) {
    return (
      <div className="space-y-2">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-12 rounded-lg" />
        ))}
      </div>
    );
  }
  if (!rows.length) return <EmptyState title="No applicants here" />;

  return (
    <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-4">Applicant</TableHead>
            {!hidePosition && <TableHead>Position</TableHead>}
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Score</TableHead>
            <TableHead className="pr-4 text-right">Received</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((a) => {
            const position = a.positionId ? byId.get(a.positionId) : undefined;
            const below = a.total != null && position && a.total < position.threshold;
            return (
              <TableRow
                key={a.id}
                className={cn("cursor-pointer", a.flags.length > 0 && "bg-warn-soft/40 hover:bg-warn-soft/70")}
                onClick={() => router.push(`/applicants/${a.id}`)}
              >
                <TableCell className="py-3 pl-4">
                  <ApplicantName name={a.name} className="font-medium" />
                  <Flags flags={a.flags} className="mt-1" />
                </TableCell>
                {!hidePosition && (
                  <TableCell>
                    {position ? (
                      <div className="leading-tight">
                        <div className="text-sm">{position.title}</div>
                        <div className="font-mono text-[11px] text-muted-foreground">{position.code}</div>
                      </div>
                    ) : (
                      <div className="leading-tight">
                        <div className="text-sm text-warn">No matching position</div>
                        <div className="font-mono text-[11px] text-muted-foreground">{a.positionCode ?? "no code"}</div>
                      </div>
                    )}
                  </TableCell>
                )}
                <TableCell>
                  <StatusBadge status={a.status} />
                </TableCell>
                <TableCell className={cn("text-right font-semibold tabular", below && "text-danger")}>
                  {fmtScore(a.total)}
                </TableCell>
                <TableCell className="pr-4 text-right text-xs text-muted-foreground" title={fmtDateTime(a.receivedAt)}>
                  {now == null ? "" : fmtRelative(a.receivedAt, now)}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

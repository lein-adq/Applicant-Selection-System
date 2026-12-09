"use client";

import Link from "next/link";
import { BotIcon, UserIcon } from "lucide-react";
import { useAudit } from "@/lib/queries";
import { fmtDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";

// Agent and system actors are written as kebab-case identifiers; people have names.
const isSystem = (actor: string) => /^[a-z]+(-[a-z]+)+$/.test(actor);

export default function ActivityPage() {
  const audit = useAudit();

  const byDay = new Map<string, NonNullable<typeof audit.data>>();
  for (const e of audit.data ?? []) {
    const day = new Date(e.at).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
    byDay.set(day, [...(byDay.get(day) ?? []), e]);
  }

  return (
    <>
      <PageHeader
        title="Activity"
        description="The append-only audit log: every HR action and every agent run, newest first. Entries are never edited or removed."
      />
      {audit.isLoading && <Skeleton className="h-96 rounded-xl" />}
      <div className="space-y-8">
        {[...byDay.entries()].map(([day, entries]) => (
          <section key={day}>
            <h2 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{day}</h2>
            <ol className="rounded-xl bg-card ring-1 ring-foreground/10">
              {entries.map((e) => {
                const system = isSystem(e.actor);
                return (
                  <li key={e.id} className="flex items-start gap-3 border-b px-4 py-3 last:border-0">
                    <div
                      className={cn(
                        "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full",
                        system ? "bg-info-soft text-info" : "bg-secondary text-secondary-foreground",
                      )}
                    >
                      {system ? <BotIcon className="size-3.5" /> : <UserIcon className="size-3.5" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm">
                        <span className={cn("font-medium", system && "font-mono text-xs")}>{e.actor}</span>{" "}
                        <span className="text-foreground/80">
                          {e.entity === "applicant" ? (
                            <Link href={`/applicants/${e.entityId}`} className="hover:underline">
                              {e.summary}
                            </Link>
                          ) : e.entity === "position" ? (
                            <Link href={`/positions/${e.entityId}`} className="hover:underline">
                              {e.summary}
                            </Link>
                          ) : (
                            e.summary
                          )}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">{e.action}</div>
                    </div>
                    <time className="shrink-0 text-xs text-muted-foreground tabular">{fmtDateTime(e.at)}</time>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>
    </>
  );
}

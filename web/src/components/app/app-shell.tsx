"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  BriefcaseIcon,
  HistoryIcon,
  InboxIcon,
  LogOutIcon,
  RotateCcwIcon,
  SparklesIcon,
} from "lucide-react";
import { api, API_MODE } from "@/lib/api";
import { resetMockData } from "@/lib/api/mock";
import { useMe, usePositions, useRules } from "@/lib/queries";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useHydrated } from "@/lib/use-hydrated";
import { Logo } from "./logo";

const NAV = [
  { href: "/", label: "Inbox", icon: InboxIcon, match: (p: string) => p === "/" || p.startsWith("/applicants") },
  { href: "/positions", label: "Positions", icon: BriefcaseIcon, match: (p: string) => p.startsWith("/positions") },
  { href: "/rules", label: "Learned rules", icon: SparklesIcon, match: (p: string) => p.startsWith("/rules") },
  { href: "/activity", label: "Activity", icon: HistoryIcon, match: (p: string) => p.startsWith("/activity") },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const me = useMe();

  useEffect(() => {
    if (me.isSuccess && !me.data) router.replace("/login");
  }, [me.isSuccess, me.data, router]);

  // Always render children (Next validates every segment for instant navigation);
  // signed-out visitors are sent to /login by the effect above.
  return (
    <div className="flex min-h-screen flex-1">
      <Suspense fallback={<aside className="sticky top-0 h-screen w-60 shrink-0 border-r border-sidebar-border bg-sidebar" />}>
        <Sidebar />
      </Suspense>
      <main className="min-w-0 flex-1">
        <div className="mx-auto w-full max-w-6xl px-8 py-8">{children}</div>
      </main>
    </div>
  );
}

function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const hydrated = useHydrated();
  const meQuery = useMe();
  const proposed = useRules("proposed");
  const positionsQuery = usePositions();
  // This boundary can hydrate after the queries resolve; match the server HTML first.
  const me = { data: hydrated ? meQuery.data : undefined };
  const positions = { data: hydrated ? positionsQuery.data : undefined };
  const pending = hydrated ? (proposed.data?.length ?? 0) : 0;

  async function signOut() {
    await api.logout();
    qc.clear();
    router.replace("/login");
  }

  return (
    <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar">
      <div className="flex items-center gap-2.5 px-5 py-5">
        <Logo className="size-7" />
        <div className="leading-tight">
          <div className="text-sm font-semibold text-foreground">Applicant</div>
          <div className="text-sm font-semibold text-foreground">Selection</div>
        </div>
      </div>

      <nav className="flex flex-col gap-0.5 px-3">
        {NAV.map(({ href, label, icon: Icon, match }) => {
          const active = match(pathname);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors",
                active
                  ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                  : "text-sidebar-foreground hover:bg-sidebar-accent/60",
              )}
            >
              <Icon className="size-4" />
              <span className="flex-1">{label}</span>
              {href === "/rules" && pending > 0 && (
                <span className="rounded-full bg-primary px-1.5 text-[11px] font-medium text-primary-foreground tabular">
                  {pending}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {positions.data && positions.data.length > 0 && (
        <div className="mt-6 px-3">
          <div className="px-2.5 pb-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            Open positions
          </div>
          <div className="flex flex-col gap-0.5">
            {positions.data.map((p) => {
              const active = pathname === `/positions/${p.id}`;
              return (
                <Link
                  key={p.id}
                  href={`/positions/${p.id}`}
                  className={cn(
                    "group flex flex-col rounded-md px-2.5 py-1.5 transition-colors",
                    active ? "bg-sidebar-accent" : "hover:bg-sidebar-accent/60",
                  )}
                >
                  <span className="truncate text-sm text-sidebar-foreground">{p.title}</span>
                  <span className="font-mono text-[11px] text-muted-foreground">{p.code}</span>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      <div className="mt-auto border-t border-sidebar-border p-3">
        {API_MODE === "mock" && (
          <button
            onClick={() => {
              resetMockData();
              qc.invalidateQueries();
            }}
            className="mb-2 flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-sidebar-accent/60"
            title="Mock mode: restore the synthetic demo data"
          >
            <RotateCcwIcon className="size-3.5" />
            Reset demo data
          </button>
        )}
        <div className="flex items-center gap-2.5 px-1">
          <div className="flex size-8 items-center justify-center rounded-full bg-secondary text-xs font-medium text-secondary-foreground">
            {initials(me.data?.name ?? null)}
          </div>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-sm font-medium">{me.data?.name}</div>
            <div className="truncate text-xs text-muted-foreground">{me.data?.email}</div>
          </div>
          <button
            onClick={signOut}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOutIcon className="size-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}

"use client";

import { useMemo, useState } from "react";
import { InfoIcon } from "lucide-react";
import { useRanking, useUpdateSettings, useUsers } from "@/lib/queries";
import { COMPONENTS, type Position, type Weights } from "@/lib/api/types";
import { COMPONENT_COLOR, COMPONENT_DOC, COMPONENT_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";

export function SettingsPanel({ position }: { position: Position }) {
  const users = useUsers();
  const ranking = useRanking(position.id);
  const save = useUpdateSettings(position.id);
  const [weights, setWeights] = useState<Weights>(position.weights);
  const [threshold, setThreshold] = useState(position.threshold);
  const [contact, setContact] = useState(position.contactUserId);

  const sum = weights.cv + weights.technical + weights.psychometric;
  const dirty =
    threshold !== position.threshold ||
    contact !== position.contactUserId ||
    COMPONENTS.some((c) => weights[c] !== position.weights[c]);
  const valid = sum === 100 && threshold >= 0 && threshold <= 100;

  // What-if over applicants already scored. Their stored scores never change.
  const whatIf = useMemo(() => {
    if (!ranking.data) return null;
    const all = ranking.data.entries.map((e) => e.subScores);
    const passing = all.filter(
      (s) => COMPONENTS.reduce((t, c) => t + s[c] * weights[c], 0) / 100 >= threshold,
    ).length;
    return { total: all.length, passing };
  }, [ranking.data, weights, threshold]);

  const setWeight = (c: keyof Weights, v: number) =>
    setWeights((w) => ({ ...w, [c]: Math.max(0, Math.min(100, Math.round(v))) }));

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
      <div className="space-y-6">
        <section className="rounded-xl bg-card p-5 ring-1 ring-foreground/10">
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-semibold">Score weights</h2>
            <span className={cn("text-sm font-medium tabular", sum === 100 ? "text-muted-foreground" : "text-danger")}>
              {sum}% of 100%
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            How much each document counts towards the total. They must add up to exactly 100%.
          </p>

          <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-muted">
            {COMPONENTS.map((c) => (
              <div key={c} style={{ width: `${Math.min(weights[c], 100)}%`, background: COMPONENT_COLOR[c] }} />
            ))}
          </div>

          <div className="mt-5 space-y-5">
            {COMPONENTS.map((c) => (
              <div key={c} className="grid grid-cols-[10rem_1fr_5.5rem] items-center gap-4">
                <div>
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <span className="size-2.5 rounded-[3px]" style={{ background: COMPONENT_COLOR[c] }} />
                    {COMPONENT_LABEL[c]}
                  </div>
                  <div className="text-xs text-muted-foreground">{COMPONENT_DOC[c]}</div>
                </div>
                <Slider
                  value={[weights[c]]}
                  min={0}
                  max={100}
                  step={5}
                  onValueChange={(v) => setWeight(c, Array.isArray(v) ? v[0] : v)}
                  aria-label={`${COMPONENT_LABEL[c]} weight`}
                />
                <div className="relative">
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={weights[c]}
                    onChange={(e) => setWeight(c, Number(e.target.value) || 0)}
                    className="pr-7 text-right tabular"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground">
                    %
                  </span>
                </div>
              </div>
            ))}
          </div>
          {sum !== 100 && (
            <p className="mt-4 text-sm text-danger">
              {sum > 100 ? `Remove ${sum - 100}%` : `Add ${100 - sum}%`} so the weights add up to 100%.
            </p>
          )}
        </section>

        <section className="rounded-xl bg-card p-5 ring-1 ring-foreground/10">
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-semibold">Discard threshold</h2>
            <span className="text-2xl font-semibold tabular">{threshold}</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Applicants whose total falls below this are discarded automatically. A total equal to the threshold passes.
          </p>
          <div className="mt-4 grid grid-cols-[1fr_5.5rem] items-center gap-4">
            <Slider
              value={[threshold]}
              min={0}
              max={100}
              step={1}
              onValueChange={(v) => setThreshold(Array.isArray(v) ? v[0] : v)}
              aria-label="Threshold"
            />
            <Input
              type="number"
              min={0}
              max={100}
              value={threshold}
              onChange={(e) => setThreshold(Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))))}
              className="text-right tabular"
            />
          </div>
        </section>

        <section className="rounded-xl bg-card p-5 ring-1 ring-foreground/10">
          <h2 className="text-sm font-semibold">HR contact</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Missing-documents requests for this position are drafted to this person. Defaults to whoever created the
            position.
          </p>
          <select
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            className="mt-3 h-9 w-full max-w-sm rounded-lg border border-input bg-card px-2.5 text-sm"
          >
            {users.data?.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.email}){u.id === position.creatorId ? " · creator" : ""}
              </option>
            ))}
          </select>
        </section>
      </div>

      <aside className="space-y-4">
        <div className="sticky top-8 space-y-4">
          <div className="rounded-xl bg-card p-5 ring-1 ring-foreground/10">
            <Button
              className="w-full"
              disabled={!dirty || !valid || save.isPending}
              onClick={() => save.mutate({ weights, threshold, contactUserId: contact })}
            >
              {save.isPending ? "Saving…" : "Save settings"}
            </Button>
            <Button
              variant="ghost"
              className="mt-2 w-full"
              disabled={!dirty || save.isPending}
              onClick={() => {
                setWeights(position.weights);
                setThreshold(position.threshold);
                setContact(position.contactUserId);
              }}
            >
              Discard changes
            </Button>
          </div>

          <div className="rounded-xl border border-info/20 bg-info-soft p-4 text-sm">
            <div className="flex items-center gap-2 font-medium text-info">
              <InfoIcon className="size-4" /> Existing scores stay as they are
            </div>
            <p className="mt-1.5 text-foreground/80">
              New weights and thresholds apply to applicants scored from now on. Each stored score keeps the weights and
              threshold it was calculated with.
            </p>
            {whatIf && whatIf.total > 0 && valid && (
              <p className="mt-3 border-t border-info/20 pt-3 text-foreground/80">
                For comparison: with these settings,{" "}
                <span className="font-semibold tabular">
                  {whatIf.passing} of {whatIf.total}
                </span>{" "}
                currently ranked applicants would pass.
              </p>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}

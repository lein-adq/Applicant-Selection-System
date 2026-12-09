import { cn } from "@/lib/utils";
import { COMPONENT_COLOR, COMPONENT_LABEL, fmtScore } from "@/lib/format";
import { COMPONENTS, type Weights } from "@/lib/api/types";

/**
 * A 0–100 track where each segment is one component's contribution
 * (sub-score × weight), with a tick at the threshold. Segments add up to the total.
 */
export function ContributionBar({
  subScores,
  weights,
  threshold,
  className,
  height = "h-2.5",
}: {
  subScores: Weights;
  weights: Weights;
  threshold?: number;
  className?: string;
  height?: string;
}) {
  return (
    <div className={cn("relative w-full", className)}>
      <div className={cn("flex w-full overflow-hidden rounded-full bg-muted", height)}>
        {COMPONENTS.map((c) => (
          <div
            key={c}
            style={{ width: `${(subScores[c] * weights[c]) / 100}%`, background: COMPONENT_COLOR[c] }}
            className="h-full first:rounded-l-full"
            title={`${COMPONENT_LABEL[c]}: ${subScores[c]} × ${weights[c]}% = ${((subScores[c] * weights[c]) / 100).toFixed(1)}`}
          />
        ))}
      </div>
      {threshold != null && (
        <div
          className="absolute -top-1 -bottom-1 w-px bg-foreground/60"
          style={{ left: `${threshold}%` }}
          title={`Threshold ${threshold}`}
        />
      )}
    </div>
  );
}

export function ScorePill({ value, threshold }: { value: number | null; threshold?: number }) {
  if (value == null) return <span className="text-muted-foreground">—</span>;
  const below = threshold != null && value < threshold;
  return (
    <span className={cn("font-semibold tabular", below ? "text-danger" : "text-foreground")}>{fmtScore(value)}</span>
  );
}

export function ComponentLegend({ weights, className }: { weights?: Weights; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground", className)}>
      {COMPONENTS.map((c) => (
        <span key={c} className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px]" style={{ background: COMPONENT_COLOR[c] }} />
          {COMPONENT_LABEL[c]}
          {weights && <span className="tabular">· {weights[c]}%</span>}
        </span>
      ))}
    </div>
  );
}

/** Small sub-score number with a coloured underline, for table cells. */
export function SubScore({ value, component }: { value: number | null; component: keyof Weights }) {
  return (
    <span className="inline-flex flex-col items-end">
      <span className="tabular">{value ?? "—"}</span>
      <span className="mt-0.5 h-0.5 w-full rounded-full" style={{ background: COMPONENT_COLOR[component], opacity: 0.6 }} />
    </span>
  );
}

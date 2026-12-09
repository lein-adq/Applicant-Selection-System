import { AlertTriangleIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { FLAG_HELP, FLAG_LABEL, STATUS_LABEL } from "@/lib/format";
import type { ApplicantFlag, ApplicantStatus } from "@/lib/api/types";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const STATUS_STYLE: Record<ApplicantStatus, string> = {
  received: "bg-muted text-muted-foreground",
  awaiting_documents: "bg-warn-soft text-warn",
  evaluating: "bg-info-soft text-info",
  discarded: "bg-danger-soft text-danger",
  ranked: "bg-secondary text-secondary-foreground",
  selected: "bg-ok-soft text-ok",
};

export function StatusBadge({ status, className }: { status: ApplicantStatus; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        STATUS_STYLE[status],
        className,
      )}
    >
      <span
        className={cn("size-1.5 rounded-full bg-current", status === "evaluating" && "animate-pulse")}
      />
      {STATUS_LABEL[status]}
    </span>
  );
}

export function FlagChip({ flag }: { flag: ApplicantFlag }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span className="inline-flex items-center gap-1 rounded-md border border-warn/30 bg-warn-soft px-1.5 py-0.5 text-[11px] font-medium text-warn whitespace-nowrap" />
        }
      >
        <AlertTriangleIcon className="size-3" />
        {FLAG_LABEL[flag]}
      </TooltipTrigger>
      <TooltipContent className="max-w-64">{FLAG_HELP[flag]}</TooltipContent>
    </Tooltip>
  );
}

export function Flags({ flags, className }: { flags: ApplicantFlag[]; className?: string }) {
  if (!flags.length) return null;
  return (
    <div className={cn("flex flex-wrap gap-1", className)}>
      {flags.map((f) => (
        <FlagChip key={f} flag={f} />
      ))}
    </div>
  );
}

/** Shown in place of a name the email subject did not carry. Never guessed. */
export function ApplicantName({ name, className }: { name: string | null; className?: string }) {
  if (name) return <span className={className}>{name}</span>;
  return <span className={cn("italic text-warn", className)}>Name missing</span>;
}

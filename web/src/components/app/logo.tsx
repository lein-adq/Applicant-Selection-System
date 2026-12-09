export function Logo({ className }: { className?: string }) {
  // Three bars of rising height: three documents, one score.
  return (
    <svg viewBox="0 0 28 28" className={className} aria-hidden>
      <rect width="28" height="28" rx="7" fill="var(--primary)" />
      <rect x="7" y="14" width="3.5" height="7" rx="1.2" fill="var(--chart-1)" />
      <rect x="12.25" y="10" width="3.5" height="11" rx="1.2" fill="oklch(0.85 0.08 178)" />
      <rect x="17.5" y="7" width="3.5" height="14" rx="1.2" fill="var(--chart-3)" />
    </svg>
  );
}

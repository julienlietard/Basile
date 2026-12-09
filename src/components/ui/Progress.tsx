import { cn } from "@/core/utils/cn";

interface ProgressProps {
  /** Ratio in [0, 1]. */
  value: number;
  label: string;
  className?: string;
  tone?: "primary" | "success";
}

export function Progress({ value, label, className, tone = "primary" }: ProgressProps) {
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-surface-hover", className)}
    >
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-300 ease-bn",
          tone === "success" ? "bg-success" : "bg-primary",
        )}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

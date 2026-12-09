import { cn } from "@/core/utils/cn";

/** On/off toggle; the knob springs across. Label it with `aria-labelledby` or `aria-label`. */
export function Switch({
  checked,
  onCheckedChange,
  id,
  className,
  ...aria
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  id?: string;
  className?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border transition-colors duration-(--bn-duration) ease-bn",
        checked ? "border-primary-fill bg-primary-fill" : "border-line bg-surface-hover",
        className,
      )}
      {...aria}
    >
      <span
        aria-hidden
        className={cn(
          "absolute left-0.5 size-[18px] rounded-full bg-knob shadow-panel transition-transform duration-(--bn-duration-slow) ease-spring",
          checked ? "translate-x-4" : "translate-x-0",
        )}
      />
    </button>
  );
}

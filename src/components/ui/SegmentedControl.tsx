import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/core/utils/cn";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

/** Few exclusive choices side by side; the selection glides between them. */
export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: readonly SegmentOption<T>[];
  onChange: (value: T) => void;
  className?: string;
}) {
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const move = (e: KeyboardEvent, from: number) => {
    const step =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? 1
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? -1
          : 0;
    if (!step) return;
    e.preventDefault();
    const next = (from + step + options.length) % options.length;
    onChange(options[next]!.value);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "relative grid auto-cols-fr grid-flow-col rounded-control border border-line-subtle bg-bg p-[3px]",
        className,
      )}
    >
      <span
        aria-hidden
        data-squircle
        className="absolute top-[3px] bottom-[3px] left-[3px] rounded-[calc(var(--bn-radius-control)-3px)] border border-line-subtle bg-surface-raised shadow-panel transition-transform duration-(--bn-duration-slow) ease-spring"
        style={{
          width: `calc((100% - 6px) / ${options.length})`,
          transform: `translateX(${index * 100}%)`,
        }}
      />
      {options.map((option, i) => {
        const selected = i === index;
        return (
          <button
            key={option.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(e) => move(e, i)}
            className={cn(
              "relative z-10 flex h-8 items-center justify-center gap-1.5 rounded-control px-3 text-[13px] transition-colors duration-(--bn-duration) [&_svg]:size-3.5",
              selected ? "text-fg" : "text-fg-secondary hover:text-fg",
            )}
          >
            {option.icon}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

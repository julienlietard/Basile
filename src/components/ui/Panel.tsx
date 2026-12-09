import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/core/utils/cn";

export function Panel({ className, ...props }: HTMLAttributes<HTMLElement>) {
  return (
    <section
      className={cn("rounded-panel border border-line-subtle bg-surface shadow-panel", className)}
      {...props}
    />
  );
}

interface PanelHeaderProps {
  title: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function PanelHeader({ title, icon, actions, className }: PanelHeaderProps) {
  return (
    <header className={cn("flex items-center gap-2.5 px-5 pt-4 pb-3", className)}>
      {icon && <span className="text-fg-muted [&_svg]:size-4">{icon}</span>}
      <h2 className="text-[13px] font-semibold text-fg-secondary">{title}</h2>
      {actions && <div className="ml-auto flex items-center gap-1">{actions}</div>}
    </header>
  );
}

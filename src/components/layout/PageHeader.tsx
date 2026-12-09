import type { ReactNode } from "react";

interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}

export function PageHeader({ title, subtitle, actions }: PageHeaderProps) {
  return (
    <header className="flex flex-wrap items-end gap-x-6 gap-y-4 pb-7">
      <div className="min-w-0 flex-1">
        <h1 className="font-display text-[30px] leading-[1.15] font-medium text-fg">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-[68ch] text-sm text-fg-secondary">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Page({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-(--bn-content-max) px-10 pt-[calc(var(--bn-scenery-height)-36px)] pb-14">
      {children}
    </div>
  );
}

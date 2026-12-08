import * as Dropdown from "@radix-ui/react-dropdown-menu";
import type { ReactNode } from "react";
import { cn } from "@/core/utils/cn";

export const MenuRoot = Dropdown.Root;
export const MenuTrigger = Dropdown.Trigger;

export function MenuContent({
  children,
  align = "end",
  className,
}: {
  children: ReactNode;
  align?: "start" | "end";
  className?: string;
}) {
  return (
    <Dropdown.Portal>
      <Dropdown.Content
        align={align}
        sideOffset={6}
        className={cn(
          "z-50 min-w-48 rounded-[8px] border border-line bg-surface-raised p-1 shadow-[0_16px_40px_-12px_rgb(0_0_0/0.6)]",
          "data-[state=open]:animate-fade-in",
          className,
        )}
      >
        {children}
      </Dropdown.Content>
    </Dropdown.Portal>
  );
}

export function MenuItem({
  children,
  onSelect,
  tone = "default",
  icon,
}: {
  children: ReactNode;
  onSelect: () => void;
  tone?: "default" | "danger";
  icon?: ReactNode;
}) {
  return (
    <Dropdown.Item
      onSelect={onSelect}
      className={cn(
        "flex h-8 cursor-default items-center gap-2.5 rounded-[5px] px-2 text-[13px] outline-none select-none",
        "data-highlighted:bg-surface-hover [&_svg]:size-4",
        tone === "danger" ? "text-danger" : "text-fg",
      )}
    >
      {icon && <span className={tone === "danger" ? "" : "text-fg-muted"}>{icon}</span>}
      {children}
    </Dropdown.Item>
  );
}

export function MenuSeparator() {
  return <Dropdown.Separator className="my-1 h-px bg-line-subtle" />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return (
    <Dropdown.Label className="px-2 pt-1.5 pb-1 text-[12px] text-fg-muted">
      {children}
    </Dropdown.Label>
  );
}

import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/core/utils/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "icon";

const variants: Record<Variant, string> = {
  primary: "bg-primary-fill text-on-primary hover:bg-primary-fill-hover font-medium",
  secondary:
    "bg-surface-raised text-fg border border-line-subtle shadow-panel hover:bg-surface-hover",
  ghost: "text-fg-secondary hover:text-fg hover:bg-surface-hover",
  danger: "bg-danger-soft text-danger border border-danger/30 hover:bg-danger/20",
};

const sizes: Record<Size, string> = {
  sm: "h-7.5 px-3 text-[13px] gap-1.5",
  md: "h-9 px-3.5 text-sm gap-2",
  icon: "size-8.5 justify-center",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", className, type = "button", ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex shrink-0 items-center rounded-control whitespace-nowrap select-none",
        "transition-[color,background-color,border-color,box-shadow,transform] duration-(--bn-duration) ease-bn active:scale-[0.97]",
        "disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  );
});

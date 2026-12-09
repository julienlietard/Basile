import { AlertTriangle, Check, Info, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useToastStore } from "@/core/stores/toast";
import { cn } from "@/core/utils/cn";

const icons = { success: Check, error: AlertTriangle, info: Info };

export function Toaster() {
  const { t } = useTranslation();
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-5 bottom-5 z-[60] flex w-[min(360px,calc(100vw-40px))] flex-col gap-2"
    >
      {toasts.map((toast) => {
        const Icon = icons[toast.tone];
        return (
          <div
            key={toast.id}
            role={toast.tone === "error" ? "alert" : "status"}
            className="pointer-events-auto flex animate-fade-in items-start gap-2.5 rounded-control border border-line-subtle bg-surface-raised px-3.5 py-3 shadow-[0_16px_40px_-12px_rgb(0_0_0/0.6)] shadow-float"
          >
            <Icon
              aria-hidden
              className={cn(
                "mt-0.5 size-4 shrink-0",
                toast.tone === "success" && "text-success",
                toast.tone === "error" && "text-danger",
                toast.tone === "info" && "text-info",
              )}
            />
            <p className="flex-1 text-[13px] text-fg">{toast.message}</p>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              aria-label={t("common.close")}
              className="rounded-chip text-fg-muted hover:text-fg"
            >
              <X className="size-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

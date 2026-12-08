import { AlertTriangle, LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useErrorMessage } from "./useErrorMessage";
import { cn } from "@/core/utils/cn";
import { Button } from "@/components/ui/Button";

export function LoadingState({ className }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      className={cn("flex items-center gap-2 py-6 text-[13px] text-fg-muted", className)}
    >
      <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
      {t("common.loading")}
    </div>
  );
}

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  body?: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon, title, body, action, className }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-start gap-2 py-8", className)}>
      {icon && <div className="mb-1 text-fg-muted [&_svg]:size-5">{icon}</div>}
      <p className="text-[15px] font-medium text-fg">{title}</p>
      {body && <p className="max-w-[52ch] text-[13px] text-fg-secondary">{body}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  className,
}: {
  error: unknown;
  onRetry?: () => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const message = useErrorMessage();
  return (
    <div role="alert" className={cn("flex items-start gap-3 py-6", className)}>
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
      <div className="flex flex-col items-start gap-1">
        <p className="text-sm font-medium text-fg">{t("errors.loadFailed")}</p>
        <p className="text-[13px] text-fg-secondary">{message(error)}</p>
        {onRetry && (
          <Button size="sm" className="mt-2" onClick={onRetry}>
            {t("common.retry")}
          </Button>
        )}
      </div>
    </div>
  );
}

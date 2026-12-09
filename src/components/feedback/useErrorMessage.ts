import { useTranslation } from "react-i18next";
import { toAppError } from "@/core/ipc/invoke";

/** Human-readable, translated message for any error thrown by the IPC layer. */
export function useErrorMessage() {
  const { t } = useTranslation();
  return (error: unknown) => {
    const e = toAppError(error);
    if (e.code === "rate_limited") {
      return t("errors.rate_limited", { seconds: e.retryAfterSecs ?? 60 });
    }
    return t(`errors.${e.code}`);
  };
}

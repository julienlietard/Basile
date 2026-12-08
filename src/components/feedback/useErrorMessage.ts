import { useTranslation } from "react-i18next";
import { toAppError } from "@/core/ipc/invoke";

/** Human-readable, translated message for any error thrown by the IPC layer. */
export function useErrorMessage() {
  const { t } = useTranslation();
  return (error: unknown) => t(`errors.${toAppError(error).code}`);
}

import { ShieldAlert, ShieldCheck, ShieldQuestion } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/Badge";
import { formatCalendarDate } from "@/core/utils/format";
import { STALE_DAYS, verification } from "./logic";

/** "Checked 12 days ago" / "To check again" / "Never checked", for lists. */
export function VerificationBadge({
  verifiedOn,
  compact = false,
}: {
  verifiedOn: string | null;
  compact?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const v = verification(verifiedOn);
  const date = formatCalendarDate(verifiedOn, i18n.language) ?? "";
  if (v.state === "never")
    return <Badge title={t("activities.verify.neverHint")}>{t("activities.verify.never")}</Badge>;
  if (v.state === "stale")
    return (
      <Badge tone="warning" title={t("activities.verify.checkedOn", { date })}>
        {t("activities.verify.stale")}
      </Badge>
    );
  return (
    <Badge tone="success" title={t("activities.verify.checkedOn", { date })}>
      {compact ? t("activities.verify.ok") : t("activities.verify.ago", { count: v.days })}
    </Badge>
  );
}

/** The verification line under a guide's title: when it was last checked in game. */
export function VerificationLine({ verifiedOn }: { verifiedOn: string | null }) {
  const { t, i18n } = useTranslation();
  const v = verification(verifiedOn);
  const date = formatCalendarDate(verifiedOn, i18n.language) ?? "";
  const Icon =
    v.state === "fresh" ? ShieldCheck : v.state === "stale" ? ShieldAlert : ShieldQuestion;
  const tone =
    v.state === "fresh" ? "text-success" : v.state === "stale" ? "text-warning" : "text-fg-muted";
  return (
    <p className="flex items-start gap-2 text-[13.5px] text-fg-secondary">
      <Icon aria-hidden className={`mt-px size-4.5 shrink-0 ${tone}`} />
      <span>
        {v.state === "never" ? (
          t("activities.verify.neverLong")
        ) : (
          <>
            <span className="text-fg">
              {t("activities.verify.checkedOnLong", { date, count: v.days })}
            </span>
            {v.state === "stale" && <> {t("activities.verify.staleLong", { days: STALE_DAYS })}</>}
          </>
        )}
      </span>
    </p>
  );
}

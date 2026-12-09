import { useTranslation } from "react-i18next";
import type { GameSession } from "@/core/contracts";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/core/utils/cn";
import { formatNumber } from "@/core/utils/format";
import { ItemIcon } from "@/modules/market/ItemIcon";
import { itemName } from "@/modules/market/items";
import { durationMs, famePerHour, hoursMinutes, isOngoing } from "./stats";

function Figure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-fg-muted">{label}</dt>
      <dd className="tabular truncate text-[15px] text-fg">{children}</dd>
    </div>
  );
}

/** Signed silver, green when the purse grew. */
function Silver({ value }: { value: number }) {
  const { i18n } = useTranslation();
  const text = formatNumber(Math.abs(value), i18n.language) ?? "";
  if (value === 0) return <span>{text}</span>;
  return (
    <span className={value > 0 ? "text-success" : "text-danger"}>
      {value > 0 ? "+" : "−"}
      {text}
    </span>
  );
}

/** What one play session brought: time played, fame, silver and what was picked up. */
export function SessionCard({
  session,
  compact = false,
}: {
  session: GameSession;
  compact?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const num = (n: number) => formatNumber(n, i18n.language) ?? "";
  const { h, m } = hoursMinutes(durationMs(session));
  const rate = famePerHour(session);
  const shownLoot = compact ? session.loot.slice(0, 8) : session.loot;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {isOngoing(session) && <Badge tone="success">{t("sessions.ongoing")}</Badge>}
        <span className="text-[13px] text-fg-secondary">
          {new Intl.DateTimeFormat(i18n.language, {
            weekday: "long",
            day: "numeric",
            month: "long",
            hour: "2-digit",
            minute: "2-digit",
          }).format(new Date(session.startedAt))}
        </span>
      </div>
      <dl
        className={cn(
          "mt-3 grid gap-x-6 gap-y-3",
          compact ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6",
        )}
      >
        <Figure label={t("sessions.duration")}>
          {h > 0 ? t("sessions.hoursMinutes", { h, m }) : t("sessions.minutes", { m })}
        </Figure>
        <Figure label={t("sessions.fame")}>
          {session.fameGained === null ? (
            <span className="text-fg-muted">{t("common.noData")}</span>
          ) : (
            `+${num(session.fameGained)}`
          )}
        </Figure>
        <Figure label={t("sessions.famePerHour")}>
          {rate === null ? (
            <span className="text-fg-muted">{t("sessions.tooShort")}</span>
          ) : (
            num(rate)
          )}
        </Figure>
        <Figure label={t("sessions.silverLooted")}>
          {session.silverLooted > 0 ? `+${num(session.silverLooted)}` : num(0)}
        </Figure>
        <Figure label={t("sessions.silverNet")}>
          <Silver value={session.silverNet} />
        </Figure>
        <Figure label={t("sessions.lootValue")}>
          {num(session.lootValue)}
          {session.lootUnknown > 0 && (
            <span className="ml-1.5 text-[12px] text-fg-muted">
              {t("sessions.lootUnknown", { count: session.lootUnknown })}
            </span>
          )}
        </Figure>
      </dl>
      <div className="mt-4">
        <p className="text-[12px] text-fg-muted">{t("sessions.loot")}</p>
        {session.loot.length === 0 ? (
          <p className="mt-1 text-[13px] text-fg-muted">{t("sessions.noLoot")}</p>
        ) : (
          <ul aria-label={t("sessions.loot")} className="mt-2 flex flex-wrap gap-2">
            {shownLoot.map((stack, i) => {
              const name = stack.item
                ? itemName(stack.item, i18n.language)
                : t("netWorth.game.unknownItem");
              const value =
                stack.totalValue === null ? t("netWorth.game.noValue") : num(stack.totalValue);
              const label = t("sessions.lootItem", {
                name,
                quantity: num(stack.quantity),
                value,
              });
              return (
                <li
                  key={i}
                  title={label}
                  className="relative flex size-12 items-center justify-center rounded-control border border-line-subtle bg-surface-raised/70"
                >
                  <span className="sr-only">{label}</span>
                  {stack.item ? (
                    <ItemIcon itemId={stack.item.itemId} quality={stack.quality ?? 1} size={44} />
                  ) : (
                    <span aria-hidden className="text-[11px] text-fg-muted">
                      ?
                    </span>
                  )}
                  {stack.quantity > 1 && (
                    <span
                      aria-hidden
                      className="tabular absolute right-0.5 bottom-0 text-[10.5px] font-semibold text-fg"
                    >
                      {stack.quantity}
                    </span>
                  )}
                </li>
              );
            })}
            {compact && session.loot.length > shownLoot.length && (
              <li className="flex h-12 items-center px-1 text-[12px] text-fg-muted">
                {t("sessions.moreLoot", { count: session.loot.length - shownLoot.length })}
              </li>
            )}
          </ul>
        )}
      </div>
    </div>
  );
}

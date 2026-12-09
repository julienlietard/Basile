import { NavLink } from "react-router";
import { useTranslation } from "react-i18next";
import type { LucideIcon } from "lucide-react";
import {
  adventureNav,
  characterNav,
  economyNav,
  plannedModules,
  settingsNav,
} from "@/app/navigation";
import { cn } from "@/core/utils/cn";
import { ProfileSwitcher } from "./ProfileSwitcher";

function NavEntry({
  to,
  label,
  icon: Icon,
  trailing,
}: {
  to: string;
  label: string;
  icon: LucideIcon;
  trailing?: string;
}) {
  return (
    <NavLink
      to={to}
      end={to === "/"}
      className={({ isActive }) =>
        cn(
          "group relative flex h-8 items-center gap-2.5 rounded-[6px] px-2.5 text-[13.5px] transition-colors duration-(--bn-duration)",
          isActive
            ? "bg-surface-raised text-fg"
            : "text-fg-secondary hover:bg-surface hover:text-fg",
        )
      }
    >
      {({ isActive }) => (
        <>
          <span
            aria-hidden
            className={cn(
              "absolute top-1.5 bottom-1.5 left-0 w-[2px] rounded-full bg-accent transition-opacity",
              isActive ? "opacity-100" : "opacity-0",
            )}
          />
          <Icon
            aria-hidden
            className={cn(
              "size-4 shrink-0",
              isActive ? "text-accent" : "text-fg-muted group-hover:text-fg-secondary",
            )}
          />
          <span className="truncate">{label}</span>
          {trailing && <span className="ml-auto text-[11.5px] text-fg-muted">{trailing}</span>}
        </>
      )}
    </NavLink>
  );
}

export function Sidebar() {
  const { t } = useTranslation();
  return (
    <aside className="flex w-(--bn-sidebar-width) shrink-0 flex-col border-r border-line-subtle bg-[color-mix(in_srgb,var(--bn-bg)_70%,var(--bn-surface))]">
      <div className="flex items-center gap-2.5 px-5 pt-5 pb-4">
        <img src="/basile.svg" alt="" className="size-7" draggable={false} />
        <div className="leading-tight">
          <p className="font-display text-[19px] font-medium text-fg">{t("common.appName")}</p>
          <p className="text-[11.5px] text-fg-muted">{t("common.tagline")}</p>
        </div>
      </div>

      <div className="px-3 pb-4">
        <ProfileSwitcher />
      </div>

      <nav
        aria-label={t("nav.mainLabel")}
        className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-3 pb-3"
      >
        <div className="flex flex-col gap-0.5">
          <p className="px-2.5 pb-1.5 text-[12px] text-fg-muted">{t("nav.groupAdventure")}</p>
          {adventureNav.map((item) => (
            <NavEntry key={item.to} to={item.to} label={t(item.labelKey)} icon={item.icon} />
          ))}
        </div>
        <div className="flex flex-col gap-0.5">
          <p className="px-2.5 pb-1.5 text-[12px] text-fg-muted">{t("nav.groupCharacter")}</p>
          {characterNav.map((item) => (
            <NavEntry key={item.to} to={item.to} label={t(item.labelKey)} icon={item.icon} />
          ))}
        </div>
        <div className="flex flex-col gap-0.5">
          <p className="px-2.5 pb-1.5 text-[12px] text-fg-muted">{t("nav.groupEconomy")}</p>
          {economyNav.map((item) => (
            <NavEntry key={item.to} to={item.to} label={t(item.labelKey)} icon={item.icon} />
          ))}
        </div>
        <div className="flex flex-col gap-0.5">
          <p className="px-2.5 pb-1.5 text-[12px] text-fg-muted">{t("nav.groupPlanned")}</p>
          {plannedModules.map((m) => (
            <NavEntry
              key={m.key}
              to={`/${m.key}`}
              label={t(`nav.${m.key}`)}
              icon={m.icon}
              trailing={t("nav.planned")}
            />
          ))}
        </div>
      </nav>

      <div className="border-t border-line-subtle px-3 py-3">
        <NavEntry to={settingsNav.to} label={t(settingsNav.labelKey)} icon={settingsNav.icon} />
      </div>
    </aside>
  );
}

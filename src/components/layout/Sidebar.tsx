import { useLayoutEffect, useRef } from "react";
import { NavLink, useLocation } from "react-router";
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
  floating = false,
}: {
  to: string;
  label: string;
  icon: LucideIcon;
  trailing?: string;
  /** Inside the main list, the active background is the shared sliding pill. */
  floating?: boolean;
}) {
  return (
    <NavLink
      to={to}
      end={to === "/"}
      className={({ isActive }) =>
        cn(
          "group relative z-10 flex h-8.5 items-center gap-2.5 rounded-control px-2.5 text-[13.5px] transition-colors duration-(--bn-duration) ease-bn",
          isActive
            ? cn("text-fg", !floating && "bg-surface-raised shadow-panel")
            : "text-fg-secondary hover:bg-fg/[0.045] hover:text-fg",
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon
            aria-hidden
            className={cn(
              "size-4 shrink-0",
              isActive ? "text-primary" : "text-fg-muted group-hover:text-fg-secondary",
            )}
          />
          <span className="truncate">{label}</span>
          {trailing && <span className="ml-auto text-[11.5px] text-fg-muted">{trailing}</span>}
        </>
      )}
    </NavLink>
  );
}

/**
 * One pill behind the active entry that glides from item to item on navigation, with the
 * same spring as everything that moves in Basile. Positioned on the DOM (it follows layout).
 */
function ActivePill() {
  const { pathname } = useLocation();
  const pill = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const element = pill.current;
    if (!element) return;
    // Found from the pill itself: on the first render the list's own ref is not attached yet.
    const active = element.parentElement?.querySelector<HTMLElement>('a[aria-current="page"]');
    if (!active) {
      element.style.opacity = "0";
      return;
    }
    const place = () => {
      element.style.opacity = "1";
      element.style.height = `${active.offsetHeight}px`;
      element.style.transform = `translateY(${active.offsetTop}px)`;
    };
    place();
    // No glide from nowhere on the first paint: the transition starts once it is placed.
    const frame = requestAnimationFrame(() => (element.dataset.settled = ""));
    const observer = new ResizeObserver(place);
    observer.observe(active);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [pathname]);

  return (
    <span
      ref={pill}
      aria-hidden
      data-squircle
      style={{ opacity: 0 }}
      className="pointer-events-none absolute top-0 right-3 left-3 rounded-control border border-primary/15 bg-primary-soft data-settled:transition-[transform,height,opacity] data-settled:duration-(--bn-duration-slow) data-settled:ease-spring"
    />
  );
}

export function Sidebar() {
  const { t } = useTranslation();
  return (
    <aside className="flex w-(--bn-sidebar-width) shrink-0 flex-col border-r border-line-subtle bg-sidebar">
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
        className="relative flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-3 pb-3"
      >
        <ActivePill />
        <div className="flex flex-col gap-0.5">
          <p className="px-2.5 pb-1.5 text-[12px] text-fg-muted">{t("nav.groupAdventure")}</p>
          {adventureNav.map((item) => (
            <NavEntry
              key={item.to}
              to={item.to}
              label={t(item.labelKey)}
              icon={item.icon}
              floating
            />
          ))}
        </div>
        <div className="flex flex-col gap-0.5">
          <p className="px-2.5 pb-1.5 text-[12px] text-fg-muted">{t("nav.groupCharacter")}</p>
          {characterNav.map((item) => (
            <NavEntry
              key={item.to}
              to={item.to}
              label={t(item.labelKey)}
              icon={item.icon}
              floating
            />
          ))}
        </div>
        <div className="flex flex-col gap-0.5">
          <p className="px-2.5 pb-1.5 text-[12px] text-fg-muted">{t("nav.groupEconomy")}</p>
          {economyNav.map((item) => (
            <NavEntry
              key={item.to}
              to={item.to}
              label={t(item.labelKey)}
              icon={item.icon}
              floating
            />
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
              floating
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

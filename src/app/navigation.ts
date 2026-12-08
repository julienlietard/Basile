import {
  Flag,
  Hammer,
  LayoutDashboard,
  type LucideIcon,
  Map as MapIcon,
  ScrollText,
  Settings,
  Sprout,
  Swords,
  TrendingUp,
  Users,
} from "lucide-react";

export type PlannedModuleKey =
  "economy" | "builds" | "character" | "island" | "world" | "activities";

export interface NavItem {
  to: string;
  labelKey:
    "nav.dashboard" | "nav.profiles" | "nav.goals" | "nav.settings" | `nav.${PlannedModuleKey}`;
  icon: LucideIcon;
}

export const adventureNav: NavItem[] = [
  { to: "/", labelKey: "nav.dashboard", icon: LayoutDashboard },
  { to: "/goals", labelKey: "nav.goals", icon: Flag },
  { to: "/profiles", labelKey: "nav.profiles", icon: Users },
];

export const plannedModules: { key: PlannedModuleKey; icon: LucideIcon }[] = [
  { key: "economy", icon: TrendingUp },
  { key: "builds", icon: Swords },
  { key: "character", icon: Hammer },
  { key: "island", icon: Sprout },
  { key: "world", icon: MapIcon },
  { key: "activities", icon: ScrollText },
];

export const settingsNav: NavItem = { to: "/settings", labelKey: "nav.settings", icon: Settings };

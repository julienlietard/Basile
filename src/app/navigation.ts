import {
  Calculator,
  Coins,
  Flag,
  LayoutDashboard,
  type LucideIcon,
  Map as MapIcon,
  ScrollText,
  Settings,
  Sprout,
  Store,
  Swords,
  TrendingUp,
  Users,
} from "lucide-react";

export type PlannedModuleKey = "island" | "world" | "activities";

export interface NavItem {
  to: string;
  labelKey:
    | "nav.dashboard"
    | "nav.profiles"
    | "nav.goals"
    | "nav.settings"
    | "nav.market"
    | "nav.calculator"
    | "nav.netWorth"
    | "nav.builds"
    | "nav.character"
    | `nav.${PlannedModuleKey}`;
  icon: LucideIcon;
}

export const adventureNav: NavItem[] = [
  { to: "/", labelKey: "nav.dashboard", icon: LayoutDashboard },
  { to: "/goals", labelKey: "nav.goals", icon: Flag },
  { to: "/profiles", labelKey: "nav.profiles", icon: Users },
];

export const economyNav: NavItem[] = [
  { to: "/market", labelKey: "nav.market", icon: Store },
  { to: "/calculator", labelKey: "nav.calculator", icon: Calculator },
  { to: "/net-worth", labelKey: "nav.netWorth", icon: Coins },
];

export const characterNav: NavItem[] = [
  { to: "/builds", labelKey: "nav.builds", icon: Swords },
  { to: "/progression", labelKey: "nav.character", icon: TrendingUp },
];

export const plannedModules: { key: PlannedModuleKey; icon: LucideIcon }[] = [
  { key: "island", icon: Sprout },
  { key: "world", icon: MapIcon },
  { key: "activities", icon: ScrollText },
];

export const settingsNav: NavItem = { to: "/settings", labelKey: "nav.settings", icon: Settings };

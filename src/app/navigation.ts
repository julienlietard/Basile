import {
  Calculator,
  Coins,
  Flag,
  Hammer,
  LayoutDashboard,
  type LucideIcon,
  Map as MapIcon,
  ScrollText,
  Settings,
  Sprout,
  Store,
  Swords,
  Timer,
  TrendingUp,
  Trophy,
  Users,
} from "lucide-react";

export type PlannedModuleKey = "activities";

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
    | "nav.meta"
    | "nav.world"
    | "nav.character"
    | "nav.sessions"
    | "nav.crafting"
    | "nav.island"
    | `nav.${PlannedModuleKey}`;
  icon: LucideIcon;
}

export const adventureNav: NavItem[] = [
  { to: "/", labelKey: "nav.dashboard", icon: LayoutDashboard },
  { to: "/goals", labelKey: "nav.goals", icon: Flag },
  { to: "/world", labelKey: "nav.world", icon: MapIcon },
  { to: "/profiles", labelKey: "nav.profiles", icon: Users },
];

export const economyNav: NavItem[] = [
  { to: "/market", labelKey: "nav.market", icon: Store },
  { to: "/calculator", labelKey: "nav.calculator", icon: Calculator },
  { to: "/crafting", labelKey: "nav.crafting", icon: Hammer },
  { to: "/island", labelKey: "nav.island", icon: Sprout },
  { to: "/net-worth", labelKey: "nav.netWorth", icon: Coins },
];

export const characterNav: NavItem[] = [
  { to: "/builds", labelKey: "nav.builds", icon: Swords },
  { to: "/meta", labelKey: "nav.meta", icon: Trophy },
  { to: "/progression", labelKey: "nav.character", icon: TrendingUp },
  { to: "/sessions", labelKey: "nav.sessions", icon: Timer },
];

export const plannedModules: { key: PlannedModuleKey; icon: LucideIcon }[] = [
  { key: "activities", icon: ScrollText },
];

export const settingsNav: NavItem = { to: "/settings", labelKey: "nav.settings", icon: Settings };

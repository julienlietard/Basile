import { createHashRouter, Navigate, type RouteObject } from "react-router";
import { BuildCreatePage, BuildEditPage } from "@/modules/builds/BuildEditorPage";
import { BuildPage } from "@/modules/builds/BuildPage";
import { BuildsPage } from "@/modules/builds/BuildsPage";
import { ComparePage } from "@/modules/builds/ComparePage";
import { DashboardPage } from "@/modules/dashboard/DashboardPage";
import { CalculatorPage } from "@/modules/calculator/CalculatorPage";
import { GoalsPage } from "@/modules/goals/GoalsPage";
import { ItemPage } from "@/modules/market/ItemPage";
import { MarketPage } from "@/modules/market/MarketPage";
import { NetWorthPage } from "@/modules/networth/NetWorthPage";
import { ProfilesPage } from "@/modules/profile/ProfilesPage";
import { ProgressionPage } from "@/modules/progression/ProgressionPage";
import { MetaPage } from "@/modules/meta/MetaPage";
import { WorldPage } from "@/modules/world/WorldPage";
import { GuidesPage } from "@/modules/activities/GuidesPage";
import { GuidePage } from "@/modules/activities/GuidePage";
import { GuideCreatePage, GuideEditPage } from "@/modules/activities/GuideEditorPage";
import { SessionsPage } from "@/modules/sessions/SessionsPage";
import { CraftingPage } from "@/modules/crafting/CraftingPage";
import { IslandPage } from "@/modules/island/IslandPage";
import { SettingsPage } from "@/modules/settings/SettingsPage";
import { AppShell } from "./layouts/AppShell";

export const routes: RouteObject[] = [
  {
    path: "/",
    element: <AppShell />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: "profiles", element: <ProfilesPage /> },
      { path: "goals", element: <GoalsPage /> },
      { path: "market", element: <MarketPage /> },
      { path: "market/:itemId", element: <ItemPage /> },
      { path: "calculator", element: <CalculatorPage /> },
      { path: "net-worth", element: <NetWorthPage /> },
      { path: "builds", element: <BuildsPage /> },
      { path: "builds/new", element: <BuildCreatePage /> },
      { path: "builds/compare", element: <ComparePage /> },
      { path: "builds/:buildId", element: <BuildPage /> },
      { path: "builds/:buildId/edit", element: <BuildEditPage /> },
      { path: "progression", element: <ProgressionPage /> },
      { path: "meta", element: <MetaPage /> },
      { path: "sessions", element: <SessionsPage /> },
      { path: "crafting", element: <CraftingPage /> },
      { path: "crafting/:itemId", element: <CraftingPage /> },
      { path: "island", element: <IslandPage /> },
      { path: "world", element: <WorldPage /> },
      { path: "activities", element: <GuidesPage /> },
      { path: "activities/new", element: <GuideCreatePage /> },
      { path: "activities/:guideId", element: <GuidePage /> },
      { path: "activities/:guideId/edit", element: <GuideEditPage /> },
      { path: "settings", element: <SettingsPage /> },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
];

/** Hash history: robust inside the Tauri webview (reloads never hit a missing asset path). */
export function createAppRouter() {
  return createHashRouter(routes);
}

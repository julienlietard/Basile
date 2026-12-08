import { createHashRouter, Navigate, type RouteObject } from "react-router";
import { DashboardPage } from "@/modules/dashboard/DashboardPage";
import { GoalsPage } from "@/modules/goals/GoalsPage";
import { PlannedModulePage } from "@/modules/planned/PlannedModulePage";
import { ProfilesPage } from "@/modules/profile/ProfilesPage";
import { SettingsPage } from "@/modules/settings/SettingsPage";
import { AppShell } from "./layouts/AppShell";
import { plannedModules } from "./navigation";

export const routes: RouteObject[] = [
  {
    path: "/",
    element: <AppShell />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: "profiles", element: <ProfilesPage /> },
      { path: "goals", element: <GoalsPage /> },
      { path: "settings", element: <SettingsPage /> },
      ...plannedModules.map((m) => ({
        path: m.key,
        element: <PlannedModulePage moduleKey={m.key} />,
      })),
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
];

/** Hash history: robust inside the Tauri webview (reloads never hit a missing asset path). */
export function createAppRouter() {
  return createHashRouter(routes);
}

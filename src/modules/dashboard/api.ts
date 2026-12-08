import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { WIDGET_KEYS, type DashboardWidget, type WidgetLayoutEntry } from "@/core/contracts";
import { command } from "@/core/ipc/invoke";
import { queryKeys } from "@/core/query/client";

export const dashboardApi = {
  widgets: () => command("get_dashboard_widgets"),
  saveLayout: (layout: WidgetLayoutEntry[]) => command("save_dashboard_layout", { layout }),
  dataSources: () => command("list_data_sources"),
};

/** Ignores widget keys unknown to this version of the UI (forward compatibility). */
function knownWidgets(widgets: DashboardWidget[]): DashboardWidget[] {
  return widgets.filter((w) => (WIDGET_KEYS as readonly string[]).includes(w.key));
}

export function useDashboardWidgets() {
  return useQuery({
    queryKey: queryKeys.dashboardWidgets,
    queryFn: async () => knownWidgets(await dashboardApi.widgets()),
  });
}

export function useSaveDashboardLayout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: dashboardApi.saveLayout,
    onSuccess: (widgets) => client.setQueryData(queryKeys.dashboardWidgets, knownWidgets(widgets)),
  });
}

export function useDataSources() {
  return useQuery({ queryKey: queryKeys.dataSources, queryFn: dashboardApi.dataSources });
}

/** Moves the item at `index` by `delta` positions. Returns a new array. */
export function moveItem<T>(items: readonly T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  if (target < 0 || target >= items.length) return [...items];
  const next = [...items];
  const [item] = next.splice(index, 1);
  if (item !== undefined) next.splice(target, 0, item);
  return next;
}

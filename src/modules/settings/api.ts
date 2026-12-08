import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AppSettings, SettingsPatch } from "@/core/contracts";
import { command } from "@/core/ipc/invoke";
import { queryKeys } from "@/core/query/client";

export const settingsApi = {
  get: () => command("get_settings"),
  update: (patch: SettingsPatch) => command("update_settings", { patch }),
  setActiveProfile: (profileId: string | null) => command("set_active_profile", { profileId }),
  systemInfo: () => command("get_system_info"),
  exportBackup: (path: string) => command("export_backup", { path }),
  importBackup: (path: string) => command("import_backup", { path }),
};

export function useSettings() {
  return useQuery({ queryKey: queryKeys.settings, queryFn: settingsApi.get });
}

export function useUpdateSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: settingsApi.update,
    onSuccess: (settings: AppSettings) => client.setQueryData(queryKeys.settings, settings),
  });
}

export function useSetActiveProfile() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: settingsApi.setActiveProfile,
    onSuccess: (settings: AppSettings) => client.setQueryData(queryKeys.settings, settings),
  });
}

export function useSystemInfo() {
  return useQuery({ queryKey: queryKeys.systemInfo, queryFn: settingsApi.systemInfo });
}

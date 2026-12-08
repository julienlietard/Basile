import { create } from "zustand";
import type { Goal, Profile } from "@/core/contracts";

export type ProfileDialogState = { mode: "create" } | { mode: "edit"; profile: Profile } | null;
export type GoalDialogState = { mode: "create" } | { mode: "edit"; goal: Goal } | null;

/** Shared client-only UI state: dialogs that can be opened from several screens. */
interface UiState {
  profileDialog: ProfileDialogState;
  goalDialog: GoalDialogState;
  openProfileDialog: (state: ProfileDialogState) => void;
  openGoalDialog: (state: GoalDialogState) => void;
}

export const useUiStore = create<UiState>((set) => ({
  profileDialog: null,
  goalDialog: null,
  openProfileDialog: (profileDialog) => set({ profileDialog }),
  openGoalDialog: (goalDialog) => set({ goalDialog }),
}));

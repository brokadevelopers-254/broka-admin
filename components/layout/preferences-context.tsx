"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

import type { UiPreferences } from "@/lib/api/governance-schemas";

export const DEFAULT_UI_PREFERENCES: UiPreferences = {
  density: "comfortable",
  reduce_motion: false,
  show_assistant_prompts: true,
};

type UiPreferencesContextValue = {
  preferences: UiPreferences;
  setPreferences: (next: UiPreferences) => void;
};

const UiPreferencesContext = createContext<UiPreferencesContextValue>({
  preferences: DEFAULT_UI_PREFERENCES,
  setPreferences: () => undefined,
});

export function UiPreferencesProvider({
  initialPreferences,
  children,
}: {
  initialPreferences?: UiPreferences;
  children: ReactNode;
}) {
  const [preferences, setPreferences] = useState<UiPreferences>(initialPreferences ?? DEFAULT_UI_PREFERENCES);
  const value = useMemo(() => ({ preferences, setPreferences }), [preferences]);
  return <UiPreferencesContext.Provider value={value}>{children}</UiPreferencesContext.Provider>;
}

export function useUiPreferences(): UiPreferencesContextValue {
  return useContext(UiPreferencesContext);
}

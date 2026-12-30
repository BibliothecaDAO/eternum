import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { TerrainFogStyle } from "@/three/terrain/terrain-fog-style";

interface WorldAppearanceState {
  fogStyle: TerrainFogStyle;
  reducedMotion: boolean;
  /** Vibration on big moments where the device supports it (Android); in the iOS app, a tap on a confirmed action. */
  haptics: boolean;
  minimap: boolean;
  setFogStyle: (fogStyle: TerrainFogStyle) => void;
  setReducedMotion: (reducedMotion: boolean) => void;
  setHaptics: (haptics: boolean) => void;
  setMinimap: (minimap: boolean) => void;
}

/** Presentation preferences only (persisted); explored cells continue to come from the world snapshot. */
export const useWorldAppearanceStore = create<WorldAppearanceState>()(
  persist(
    (set) => ({
      fogStyle: "clear",
      reducedMotion: typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches,
      setFogStyle: (fogStyle) => set({ fogStyle }),
      haptics: true,
      setReducedMotion: (reducedMotion) => set({ reducedMotion }),
      setHaptics: (haptics) => set({ haptics }),
      minimap: true,
      setMinimap: (minimap) => set({ minimap }),
    }),
    {
      name: "eternum-world-appearance",
      storage: createJSONStorage(() => localStorage),
      partialize: ({ fogStyle, reducedMotion, haptics, minimap }) => ({ fogStyle, reducedMotion, haptics, minimap }),
    },
  ),
);

export const wantsLessMotion = (): boolean => useWorldAppearanceStore.getState().reducedMotion;

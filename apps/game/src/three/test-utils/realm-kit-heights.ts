import type { RealmLevels } from "@bibliothecadao/types";

export const REALM_KIT_HEIGHT_BAND = {
  0: { min: 0.65, max: 0.85 },
  1: { min: 1.05, max: 1.32 },
  2: { min: 1.8, max: 2.25 },
  3: { min: 2.65, max: 3.15 },
} as const satisfies Record<RealmLevels, { min: number; max: number }>;

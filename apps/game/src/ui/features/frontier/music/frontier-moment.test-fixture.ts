import type { FrontierMoment } from "./frontier-pool";

export const frontierMoment = (overrides: Partial<FrontierMoment> = {}): FrontierMoment => ({
  onMap: false,
  layer: 0,
  day: 3,
  hour: null,
  baneActive: false,
  questDone: false,
  questProgress: 1,
  phase: "day",
  sound: "day",
  ...overrides,
});

export const AREA_MOMENTS = {
  realm: frontierMoment(),
  surface: frontierMoment({ onMap: true, layer: 0 }),
  veil: frontierMoment({ onMap: true, layer: 1 }),
  hollow: frontierMoment({ onMap: true, layer: 2 }),
  deep: frontierMoment({ onMap: true, layer: 3 }),
};

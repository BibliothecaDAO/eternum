import type { FrontierMoment } from "./frontier-pool";

/** A moment of play on day 3, mid-day, on the Realm board, with nothing happening. */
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

/** The same moment in each of the five areas a Frontier player can be in. */
export const AREA_MOMENTS = {
  realm: frontierMoment(),
  surface: frontierMoment({ onMap: true, layer: 0 }),
  veil: frontierMoment({ onMap: true, layer: 1 }),
  hollow: frontierMoment({ onMap: true, layer: 2 }),
  deep: frontierMoment({ onMap: true, layer: 3 }),
};

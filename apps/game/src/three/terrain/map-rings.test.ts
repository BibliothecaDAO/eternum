import { configManager } from "@bibliothecadao/eternum";
import { Mesh } from "three";
import { afterEach, expect, it, vi } from "vitest";

import { underworldLight } from "../materials/figure-light";
import { setWorldOrigin } from "../world-origin";
import { MAP_RINGS, placeMapRings } from "./map-rings";

afterEach(() => {
  vi.restoreAllMocks();
  setWorldOrigin({ col: 0, row: 0 });
});

it("keeps Surface lighting and outward danger rings on ordinary and off-land rows", () => {
  vi.spyOn(configManager, "getMapCenter").mockReturnValue(0);
  const rules = { dayUnitSeconds: 14_400, spacing: 256, startMainAt: 0, scheduledEndAt: 1e9, endAt: 1e9, seed: 1n };
  const lines = new Mesh();
  const view = (row: number) => {
    setWorldOrigin({ col: 128, row });
    placeMapRings(MAP_RINGS, lines, rules);
    return { light: underworldLight.value, rings: MAP_RINGS.on.value, lines: lines.visible };
  };
  const surface = { light: 0, rings: 1, lines: true };
  expect(view(128)).toEqual(surface);
  expect(view(384)).toEqual({ light: 1, rings: 1, lines: true });
  expect(view(640)).toEqual({ light: 1, rings: 1, lines: true });
  expect(view(896)).toEqual({ light: 1, rings: 0, lines: false });
  expect(view(-128)).toEqual(surface);
});

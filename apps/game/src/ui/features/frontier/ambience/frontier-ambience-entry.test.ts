import { afterEach, expect, it, vi } from "vitest";
import { AudioManager } from "@/audio/core/AudioManager";
import { hearAmbience } from "./ambience-heard.test-fixture";
import { frontierAmbience } from "./frontier-ambience";

// Its own file: the world's first view, once up, stays up for the life of the page, as it does for this file's tests.

afterEach(() => {
  frontierAmbience.setPlace(null);
  frontierAmbience.stop();
  AudioManager.getInstance().dispose();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("waits for the first view to be up before any bed loads", async () => {
  const hear = await hearAmbience();
  frontierAmbience.setPlace({ area: "surface", hour: null, realmLevel: null });
  for (let frame = 0; frame < 3; frame += 1) frontierAmbience.update(1, { rainIntensity: 1, stormIntensity: 1 });
  await hear.loaded();
  expect(hear.loadsOf("ambient.frontier.surface")).toBe(0);
  expect(hear.sources()).toEqual([]);
});

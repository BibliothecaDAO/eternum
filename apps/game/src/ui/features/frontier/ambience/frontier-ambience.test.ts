import { RealmLevels } from "@bibliothecadao/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SoundId } from "@/audio/config/registry";
import { AudioManager } from "@/audio/core/AudioManager";
import { markWorldInteractive } from "@/game-entry/world-interactive";
import { nonEmpty } from "@/testing/non-empty";
import { type HeardAmbience, type HeardSource, hearAmbience } from "./ambience-heard.test-fixture";
import { frontierAmbience } from "./frontier-ambience";
import type { AmbiencePlace, AmbienceWeather } from "./frontier-ambience-rule";

const SUNNY = { rainIntensity: 0, stormIntensity: 0 };
const RAINING = { rainIntensity: 0.7, stormIntensity: 0 };
const STORM = { rainIntensity: 1, stormIntensity: 1 };
const on = (area: AmbiencePlace["area"]): AmbiencePlace => ({ area, hour: null, realmLevel: null });
const realm = (realmLevel: RealmLevels): AmbiencePlace => ({ area: "realm", hour: null, realmLevel });

// Which layer each bed sounds in, written out here: two a layer at most, five in all.
const AREA_BEDS: SoundId[] = [
  "ambient.frontier.realm.settlement",
  "ambient.frontier.realm.city",
  "ambient.frontier.realm.kingdom",
  "ambient.frontier.realm.empire",
  "ambient.frontier.surface",
  "ambient.frontier.veil",
  "ambient.frontier.hollow",
  "ambient.frontier.deep",
  "ambient.frontier.deep.last_hour",
];
const STORM_BEDS: SoundId[] = ["ambient.frontier.storm", "ambient.frontier.deep.storm"];

let hear: HeardAmbience;

/** Frames of `seconds` each: the frame, every bed's load answered, then audio time passes; what sounds after each. */
const frames = async (count: number, seconds: number, frame: () => void) => {
  const heard: HeardSource[][] = [];
  for (let n = 0; n < count; n += 1) {
    frame();
    await hear.loaded();
    hear.advance(seconds);
    heard.push(hear.sounding());
  }
  return heard;
};
/** Frames of the living world, in the weather given. */
const play = (count: number, seconds: number, weather: AmbienceWeather = SUNNY) =>
  frames(count, seconds, () => frontierAmbience.update(seconds, weather));
/** Frames after the season's end, the world standing still. */
const fade = (count: number, seconds: number) => frames(count, seconds, () => frontierAmbience.fadeOut(seconds));
/** Audio time passes in 5 ms steps, through and past a 40 ms release; the sources sounding after each step. */
const listenThroughRelease = async () => {
  const heard: HeardSource[][] = [];
  for (let step = 0; step < 12; step += 1) {
    await hear.loaded();
    heard.push(hear.sounding());
    hear.advance(0.005);
  }
  return heard;
};
/** Every level the bed was heard at, across the samples. */
const levelsOf = (bed: SoundId, heard: HeardSource[][]) =>
  heard.flat().filter((source) => source.bed === bed && source.share > 0);
const shareOf = (bed: SoundId) => hear.sounding().find((source) => source.bed === bed)?.share;
const bedsSounding = () => hear.sounding().map(({ bed }) => bed);

/** The page's listeners for its next press, key or return of the network, as the player leaves them. */
const pageWaits = () => {
  const added = vi.spyOn(window, "addEventListener");
  const removed = vi.spyOn(window, "removeEventListener");
  const count = (spy: typeof added) => spy.mock.calls.filter(([event]) => String(event) === "pointerdown").length;
  return () => count(added) - count(removed);
};

beforeEach(async () => {
  localStorage.clear();
  markWorldInteractive();
  hear = await hearAmbience();
});

afterEach(() => {
  frontierAmbience.setPlace(null);
  frontierAmbience.setPhase("day");
  frontierAmbience.stop();
  AudioManager.getInstance().dispose();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Frontier's ambience player", () => {
  it("finishes the rain fade at an early veil, holds Deep Hum alone through a storm and fades it over nightfall", async () => {
    frontierAmbience.setPlace(on("surface"));
    await play(40, 0.1, STORM);
    frontierAmbience.setPhase("closing");
    await play(10, 0.1, STORM);
    expect(shareOf("ambient.frontier.rain")).toBeCloseTo(2 / 3);
    frontierAmbience.setPhase("dayEnd");
    expect(bedsSounding()).toEqual([]);
    await play(40, 0.1, STORM);
    expect(bedsSounding()).toEqual(["ambient.frontier.deep"]);
    frontierAmbience.setPhase("dark");
    await play(3, 0.1, STORM);
    expect(shareOf("ambient.frontier.deep")).toBeCloseTo(0.5);
    await play(3, 0.1, STORM);
    expect(bedsSounding()).toEqual([]);
  });
  it("waits while the audio is quiet: muted, or the page hidden", async () => {
    hear.manager.setMuted(true);
    frontierAmbience.setPlace(on("surface"));
    await play(3, 1);
    expect(hear.loadsOf("ambient.frontier.surface")).toBe(0);
  });

  it("loops the area's bed once, and brings it in from silence over 3 s", async () => {
    frontierAmbience.setPlace(on("surface"));
    const heard = await play(6, 0.5);
    expect(hear.loadsOf("ambient.frontier.surface")).toBe(1);
    expect(heard.map((frame) => (frame[0]?.share ?? 0).toFixed(3))).toEqual([
      "0.000",
      "0.333",
      "0.500",
      "0.667",
      "0.833",
      "1.000",
    ]);
    await play(5, 0.5);
    expect(hear.sources()).toHaveLength(1);
  });

  it("crossfades to a new area and stops the old bed once it is silent", async () => {
    frontierAmbience.setPlace(on("surface"));
    await play(4, 1);
    frontierAmbience.setPlace(on("veil"));
    await play(1, 1.5);
    expect(shareOf("ambient.frontier.surface")).toBeCloseTo(0.5, 10);
    expect(hear.loadsOf("ambient.frontier.veil")).toBe(1);
    await play(3, 1);
    expect(hear.sources()).toEqual([{ bed: "ambient.frontier.veil", share: expect.closeTo(1, 10) }]);
  });

  it("plays the Realm board's bed for the level it is given, and changes with it", async () => {
    frontierAmbience.setPlace(realm(RealmLevels.City));
    await play(4, 1);
    frontierAmbience.setPlace(realm(RealmLevels.Kingdom));
    await play(4, 1);
    expect(bedsSounding()).toEqual(["ambient.frontier.realm.kingdom"]);
    expect(hear.sources()).toHaveLength(1);
  });

  it("brings rain in with the weather and takes it out again", async () => {
    frontierAmbience.setPlace(on("surface"));
    await play(4, 1, RAINING);
    expect(shareOf("ambient.frontier.rain")).toBeCloseTo(1, 10);
    await play(4, 1, SUNNY);
    expect(hear.sources().map(({ bed }) => bed)).toEqual(["ambient.frontier.surface"]);
  });

  it("sounds two sources a layer at most, five in all, through Hollow to the Deep in a storm and on to Veil before that fade ends", async () => {
    frontierAmbience.setPlace(on("hollow"));
    await play(40, 0.1, STORM);
    frontierAmbience.setPlace(on("deep"));
    const intoDeep = await play(10, 0.1, STORM);
    frontierAmbience.setPlace(on("veil"));
    const intoVeil = await play(40, 0.1, STORM);

    for (const frame of nonEmpty([...intoDeep, ...intoVeil])) {
      expect(frame.filter(({ bed }) => AREA_BEDS.includes(bed)).length).toBeLessThanOrEqual(2);
      expect(frame.filter(({ bed }) => STORM_BEDS.includes(bed)).length).toBeLessThanOrEqual(2);
      expect(frame.length).toBeLessThanOrEqual(5);
    }
    expect(intoDeep.at(-1)).toHaveLength(5);
    expect(hear.sources().map(({ bed }) => bed)).toEqual(
      expect.arrayContaining(["ambient.frontier.veil", "ambient.frontier.rain", "ambient.frontier.storm"]),
    );
    expect(hear.sources()).toHaveLength(3);
    frontierAmbience.stop();
    hear.advance(0.05);
    expect(hear.sources()).toEqual([]);
  });

  it("tries a bed whose load failed once more when the page acts again, and it sounds", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    hear.fail("ambient.frontier.surface");
    frontierAmbience.setPlace(on("surface"));
    await play(10, 0.5);
    hear.heal();
    await play(10, 0.5);
    expect(hear.loadsOf("ambient.frontier.surface")).toBe(1);
    expect(hear.sounding()).toEqual([]);

    window.dispatchEvent(new Event("pointerdown"));
    await play(7, 0.5);
    expect(hear.loadsOf("ambient.frontier.surface")).toBe(2);
    expect(shareOf("ambient.frontier.surface")).toBeCloseTo(1, 10);
    expect(warned).toHaveBeenCalledTimes(1);
  });

  it("waits for the page once per failure, and lets that wait go when the bed is no longer wanted or the scene stops", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const waiting = pageWaits();
    hear.fail("ambient.frontier.surface");
    frontierAmbience.setPlace(on("surface"));
    await play(10, 0.5);
    expect(waiting()).toBe(1);
    frontierAmbience.setPlace(on("veil"));
    await play(7, 0.5);
    expect(waiting()).toBe(0);

    hear.fail("ambient.frontier.veil");
    frontierAmbience.setPlace(on("hollow"));
    await play(7, 0.5);
    frontierAmbience.setPlace(on("veil"));
    await play(2, 0.5);
    expect(waiting()).toBe(1);
    frontierAmbience.stop();
    expect(waiting()).toBe(0);
  });

  it("fades every bed out over 3 s after the season's end, and stops them", async () => {
    frontierAmbience.setPlace(on("deep"));
    await play(4, 1, STORM);
    const fading = await fade(2, 1.5);
    expect(fading[0].map(({ share }) => share.toFixed(2))).toEqual(["0.50", "0.50", "0.50"]);
    expect(hear.sources()).toEqual([]);
  });

  it("stops every bed at once when the season ends while the audio is quiet, so unmuting brings none back", async () => {
    frontierAmbience.setPlace(on("deep"));
    await play(40, 0.1, STORM);
    expect(bedsSounding()).toHaveLength(3);
    hear.manager.setMuted(true);
    await fade(40, 0.1);
    hear.manager.setMuted(false);
    expect(hear.sources()).toEqual([]);
    const after = await fade(10, 0.01);
    expect(after.flat()).toEqual([]);
    expect(hear.loadsOf("ambient.frontier.deep")).toBe(1);
  });

  it("lets a failed bed go when the player leaves its area: the page acting again neither fetches nor sounds it", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    hear.fail("ambient.frontier.surface");
    frontierAmbience.setPlace(on("surface"));
    await play(40, 0.1);
    frontierAmbience.setPlace(on("veil"));
    await play(1, 0.1);
    hear.heal();
    window.dispatchEvent(new Event("online"));
    const after = await play(40, 0.1);
    expect(hear.loadsOf("ambient.frontier.surface")).toBe(1);
    expect(nonEmpty(after.flat()).map(({ bed }) => bed)).not.toContain("ambient.frontier.surface");
    expect(bedsSounding()).toEqual(["ambient.frontier.veil"]);
  });

  it("never sounds a bed whose file arrived just before the first frame in another area, inside its release or after", async () => {
    hear.hold("ambient.frontier.surface");
    frontierAmbience.setPlace(on("surface"));
    await play(40, 0.1);
    hear.arrive("ambient.frontier.surface");
    await hear.loaded();
    expect(hear.sources().map(({ bed }) => bed)).toEqual(["ambient.frontier.surface"]);
    expect(hear.sounding()).toEqual([]);

    frontierAmbience.setPlace(on("veil"));
    frontierAmbience.update(0.1, SUNNY);
    const throughRelease = await listenThroughRelease();
    const after = await play(40, 0.1);
    expect(levelsOf("ambient.frontier.surface", nonEmpty([...throughRelease, ...after]))).toEqual([]);
    expect(hear.sources().map(({ bed }) => bed)).toEqual(["ambient.frontier.veil"]);
  });

  it("never sounds a bed whose file arrived just after the first frame in another area, inside its release or after", async () => {
    hear.hold("ambient.frontier.surface");
    frontierAmbience.setPlace(on("surface"));
    await play(40, 0.1);
    frontierAmbience.setPlace(on("veil"));
    frontierAmbience.update(0.1, SUNNY);
    hear.arrive("ambient.frontier.surface");
    const throughRelease = await listenThroughRelease();
    const after = await play(40, 0.1);
    expect(levelsOf("ambient.frontier.surface", nonEmpty([...throughRelease, ...after]))).toEqual([]);
    expect(hear.sources().map(({ bed }) => bed)).toEqual(["ambient.frontier.veil"]);
  });

  it("stops a bed ramping out at once too when the season ends while the audio is quiet: unmuting brings none back", async () => {
    frontierAmbience.setPlace(on("surface"));
    await play(40, 0.1);
    frontierAmbience.setPlace(on("veil"));
    await play(10, 0.1);
    // Surface at 2/3 and Veil at 1/3: turning to the Hollow lets the quieter, the Veil, go at once with its 40 ms ramp.
    frontierAmbience.setPlace(on("hollow"));
    frontierAmbience.update(0.1, SUNNY);
    await hear.loaded();
    hear.advance(0.005);
    expect(shareOf("ambient.frontier.veil")).toBeGreaterThan(0);

    hear.manager.setMuted(true);
    await fade(40, 0.1);
    hear.manager.setMuted(false);
    const afterUnmute = await listenThroughRelease();
    expect(nonEmpty(afterUnmute).flat()).toEqual([]);
    expect(hear.sources()).toEqual([]);
  });

  it("lets a bed still loading go when the player leaves its area: it never sounds once its file arrives", async () => {
    hear.hold("ambient.frontier.surface");
    frontierAmbience.setPlace(on("surface"));
    await play(10, 0.1);
    frontierAmbience.setPlace(on("veil"));
    await play(1, 0.1);
    hear.arrive("ambient.frontier.surface");
    const after = await play(40, 0.1);
    expect(nonEmpty(after.flat()).map(({ bed }) => bed)).not.toContain("ambient.frontier.surface");
    expect(hear.sources().map(({ bed }) => bed)).toEqual(["ambient.frontier.veil"]);
  });

  it("fades every bed out once there is no place: Frontier's music is gone", async () => {
    frontierAmbience.setPlace(on("surface"));
    await play(4, 1, RAINING);
    frontierAmbience.setPlace(null);
    await play(1, 1.5, RAINING);
    expect(shareOf("ambient.frontier.surface")).toBeCloseTo(0.5, 10);
    await play(2, 1, RAINING);
    expect(hear.sources()).toEqual([]);
  });

  it("stops every bed within its release when its renderer goes, a bed still loading as soon as it loads", async () => {
    frontierAmbience.setPlace(on("surface"));
    await play(4, 1);
    frontierAmbience.update(1, RAINING);
    frontierAmbience.stop();
    await hear.loaded();
    hear.advance(0.05);
    expect(hear.sources()).toEqual([]);
  });
});

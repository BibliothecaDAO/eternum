import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { nonEmpty } from "@/testing/non-empty";
import { AudioManager } from "@/audio/core/AudioManager";
import { FakeAudio, FakeAudioContext } from "@/audio/core/media-doubles.test-fixture";
import { getAllAssets } from "@/audio/config/registry";
import { useDayEndStore } from "@/hooks/store/use-day-end-store";
import { frontierAmbience } from "../ambience/frontier-ambience";
import { FrontierDayEndSound } from "./frontier-day-end-sound";

let audio: AudioManager;
let clock: FakeAudioContext;
let sound: FrontierDayEndSound;
let stop: () => void;
const screens = useDayEndStore.getState;
const starts: { id: string; time: number }[] = [];
const changes = vi.fn();
const response = (file: string) => ({ arrayBuffer: async () => new TextEncoder().encode(file).buffer });
const head = (second: number, extra: Partial<Parameters<FrontierDayEndSound["observe"]>[0]> = {}) =>
  sound.observe({
    head: second,
    endsAt: second < 100 ? 100 : 200,
    player: true,
    final: false,
    over: false,
    winner: null,
    aspect: 2,
    ...extra,
  });
const advance = async (seconds = 0) => {
  await vi.advanceTimersByTimeAsync(0);
  clock.advance(seconds);
  await vi.advanceTimersByTimeAsync(seconds * 1000);
};
const lastPhase = () => changes.mock.calls.at(-1)?.[0] ?? "day";
const live = () => clock.sources.filter((s) => !s.ended && s.startTime <= clock.currentTime);
beforeEach(async () => {
  vi.useFakeTimers();
  FakeAudio.reset();
  changes.mockClear();
  starts.length = 0;
  localStorage.clear();
  clock = new FakeAudioContext();
  vi.stubGlobal(
    "AudioContext",
    class {
      constructor() {
        return clock;
      }
    },
  );
  vi.stubGlobal("Audio", FakeAudio);
  Object.assign(window, { __eternumAudioStarts: starts });
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (file: string) => response(file)),
  );
  vi.spyOn(clock, "decodeAudioData").mockImplementation(
    async (bytes?: ArrayBuffer) =>
      ({ duration: new TextDecoder().decode(bytes).includes("day/ending") ? 29.1427 : 2 }) as AudioBuffer,
  );
  audio = AudioManager.getInstance();
  await audio.initialize();
  getAllAssets().forEach((a) => audio.registerAsset(a));
  audio.mountFrontier();
  sound = new FrontierDayEndSound(changes);
  stop = sound.listen();
});
afterEach(() => {
  stop();
  screens().rest();
  screens().showSummary("none");
  frontierAmbience.setPlace(null);
  audio.dispose();
  Reflect.deleteProperty(window, "__eternumAudioStarts");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it("joins the two recordings on the audio clock through skipped and drifting whole heads and three busy UI sounds", async () => {
  head(60);
  await advance();
  expect(clock.sources[0].startTime).toBeCloseTo(10.8573, 5);
  expect(clock.sources[1].startTime).toBe(40);
  await advance(5.05);
  head(65);
  await advance();
  expect(clock.sources).toHaveLength(2);
  await advance(5.8073);
  expect(live()).toEqual([clock.sources[0]]);
  await advance(19.1427);
  head(90);
  await advance(7.001);
  expect(lastPhase()).toBe("closing");
  await advance(2.499);
  head(99);
  for (const id of ["ui.click", "ui.cancel", "ui.select"]) await audio.play(id);
  expect(live()).toHaveLength(4);
  await advance(1);
  head(100);
  expect(lastPhase()).toBe("dayEnd");
  expect(live()).toContain(clock.sources[1]);
  expect(starts.filter((s) => s.id === "day.ended").map((s) => s.time)).toEqual([40]);
  await advance(5);
  expect(lastPhase()).toBe("day");
});
it("moves an unheard recording more than a tenth of a second and never restarts a playing one", async () => {
  head(60);
  await advance(5.3);
  head(65);
  await advance();
  expect(nonEmpty(clock.sources.slice(0, 2)).every((s) => s.ended)).toBe(true);
  expect(clock.sources[3].startTime).toBeCloseTo(40.3);
  await advance(10);
  head(76);
  await advance();
  expect(clock.sources).toHaveLength(4);
});
it.each([2, 10.5])("decodes %s seconds late and skips elapsed samples", async (delay) => {
  const pending = Promise.withResolvers<void>();
  vi.stubGlobal("fetch", async (file: string) => {
    await pending.promise;
    return response(file);
  });
  head(90);
  await advance(delay);
  pending.resolve();
  await advance();
  if (delay < 10) {
    expect(clock.sources[0].offset).toBeCloseTo(21.1427);
    expect(clock.sources[1].startTime).toBe(10);
  } else {
    expect(starts.map((s) => s.id)).toEqual(["day.ended"]);
    expect(clock.sources[0].offset).toBeCloseTo(0.5);
  }
});
it.each(["muted", "hidden"])("reanchors after %s and never catches up a missed boundary", async (kind) => {
  const quiet = (value: boolean) => {
    if (kind === "muted") audio.setMuted(value);
    else {
      vi.mocked(Object.getOwnPropertyDescriptor(document, "hidden")!.get!).mockReturnValue(value);
      document.dispatchEvent(new Event("visibilitychange"));
    }
  };
  head(80);
  await advance(1);
  quiet(true);
  head(90);
  await advance(9);
  expect(live()).toHaveLength(0);
  quiet(false);
  await advance();
  expect(clock.sources[2].offset).toBeCloseTo(19.1427);
  quiet(true);
  head(101);
  await advance(11);
  quiet(false);
  await advance();
  expect(live()).toHaveLength(0);
  expect(clock.sources).toHaveLength(4);
});
it("cuts off the music fade and strike at an early veil, skips to the summary and silences pending effects through black", async () => {
  head(96);
  const stream = audio.streamMusic("music.happy_realm", {
    fadeInMs: 0,
    startSeconds: 0,
    endingMs: 0,
    onEnded: vi.fn(),
    onFailed: vi.fn(),
    onRefused: vi.fn(),
  });
  await advance(1);
  void stream?.fadeOut(3000);
  frontierAmbience.setPlace({ area: "surface", realmLevel: null, hour: null });
  frontierAmbience.thunder();
  await advance(1);
  expect(starts.some((s) => s.id === "weather.thunder.strike")).toBe(true);
  screens().showSummary("shown");
  screens().begin("live", 100);
  await advance();
  expect(lastPhase()).toBe("dayEnd");
  expect(clock.sources[0].stopTime).toBeCloseTo(2.04);
  expect(clock.sources[1].ended).toBe(true);
  expect(starts.at(-1)).toMatchObject({ id: "day.ended", time: 2 });
  expect(stream).toBeTruthy();
  expect(FakeAudio.last?.paused).toBe(true);
  screens().skip();
  expect(screens().phase).toBe("summary");
  frontierAmbience.thunder();
  const pending = Promise.withResolvers<void>();
  vi.stubGlobal("fetch", async (file: string) => {
    await pending.promise;
    return response(file);
  });
  const request = audio.play("ui.click");
  await advance();
  screens().continueDay();
  pending.resolve();
  expect(await request).toBeNull();
  await advance(0.6);
  expect(screens().phase).toBe("black");
  expect(await audio.play("map.layer.up")).toBeNull();
  await audio.playCue("army", [{ id: "voice.knight.select" }]);
  screens().markLandReady();
  expect(live()).toHaveLength(0);
  expect(starts.at(-1)?.id).toBe("day.ended");
  expect(nonEmpty(starts).some((s) => s.id.endsWith("roll"))).toBe(false);
  await advance(0.4);
  expect(screens().phase).toBe("dawn");
  expect(lastPhase()).toBe("day");
  expect(await audio.play("day.new")).toBeTruthy();
});
it("drops a strike whose decode crosses the summary, including its roll", async () => {
  const pending = Promise.withResolvers<void>();
  vi.stubGlobal("fetch", async (file: string) => {
    await pending.promise;
    return response(file);
  });
  frontierAmbience.setPlace({ area: "surface", realmLevel: null, hour: null });
  frontierAmbience.thunder();
  await advance();
  screens().showSummary("shown");
  screens().begin("later");
  pending.resolve();
  await advance(3);
  expect(starts).toEqual([]);
  expect(lastPhase()).toBe("dayEnd");
});
it("passes a day not played from the veil straight to dark", async () => {
  head(99);
  await advance(1);
  screens().begin("live", 100);
  await advance(3);
  expect(screens().phase).toBe("nightfall");
  expect(lastPhase()).toBe("dark");
  expect(starts.map((s) => s.id)).toEqual(["day.ending", "day.ended"]);
});
it("reopens missed history without replaying either moment", async () => {
  head(101);
  screens().showSummary("waiting");
  screens().begin("later");
  expect(lastPhase()).toBe("dayEnd");
  await advance(10);
  expect(screens().summaryMissed).toBe(true);
  screens().markLandReady();
  await advance(2.4);
  screens().showSummary("shown");
  screens().begin("later");
  await advance();
  expect(lastPhase()).toBe("dayEnd");
  expect(starts).toEqual([]);
});
it("returns a viewer to the new day immediately", async () => {
  head(98, { player: false });
  await advance(2);
  expect(changes.mock.calls).toEqual([
    ["closing", 0],
    ["day", 100],
  ]);
  expect(starts.map((s) => s.id)).toEqual(["day.ending", "day.ended"]);
});
it.each([
  [true, 2, "season.victory"],
  [true, 1, "season.ends"],
  [false, 2, "season.ends"],
  [true, null, "season.ends"],
] as const)("settles for player %s and winner %s with %s", async (player, winner, id) => {
  head(90, { player });
  await advance(2);
  head(92, { player, winner, over: true });
  await advance(0.05);
  expect(lastPhase()).toBe("seasonOver");
  expect(live()).toHaveLength(1);
  expect(starts.at(-1)).toMatchObject({ id, time: 2 });
  expect(await audio.play("day.new")).toBeNull();
  await audio.playCue("army", [{ id: "voice.knight.select" }]);
  await advance(10);
  expect(live()).toEqual([]);
  expect(starts.at(-1)?.id).toBe(id);
});
it("ends the final day with the season in place of Day Ended", async () => {
  head(98, { final: true });
  await advance(2);
  head(100, { over: true });
  await advance();
  expect(lastPhase()).toBe("seasonOver");
  expect(starts.map((s) => s.id)).toEqual(["day.ending", "season.ends"]);
  expect(live()).toHaveLength(1);
});

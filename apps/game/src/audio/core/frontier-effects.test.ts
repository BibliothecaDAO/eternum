// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getAllAssets } from "../config/registry";
import { categoriesOf } from "../config/sliders";
import { FRONTIER_SOUNDS } from "../config/frontier-sounds";
import { AudioCategory } from "../types";
import { frontierAmbience } from "@/ui/features/frontier/ambience/frontier-ambience";
import { nonEmpty } from "@/testing/non-empty";
import { AudioManager } from "./AudioManager";
import { createStorage, FakeAudioContext } from "./media-doubles.test-fixture";

const response = { arrayBuffer: async () => new ArrayBuffer(8) };
let clock: FakeAudioContext;
const starts: { id: string; file: string; time: number }[] = [];
let audio: AudioManager;
beforeEach(async () => {
  clock = new FakeAudioContext();
  vi.stubGlobal(
    "AudioContext",
    class {
      constructor() {
        return clock;
      }
    },
  );
  vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false }));
  vi.stubGlobal("window", { __eternumAudioStarts: starts });
  starts.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => response),
  );
  vi.stubGlobal("localStorage", createStorage());
  audio = AudioManager.getInstance();
  await audio.initialize();
  getAllAssets().forEach((asset) => audio.registerAsset(asset));
});
afterEach(() => {
  frontierAmbience.setPlace(null);
  frontierAmbience.stop();
  audio.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("uses the chosen take's own gain in Frontier, including takes above unity, and keeps new ids quiet outside", async () => {
  const warn = vi.spyOn(console, "warn");
  const now = vi.spyOn(performance, "now");
  const pick = vi.spyOn(Math, "random");
  let ms = 0;
  for (const [id, sound] of nonEmpty(Object.entries(FRONTIER_SOUNDS))) {
    if (!getAllAssets().some((a) => a.id === id)) expect(await audio.play(id)).toBeNull();
    const leave = audio.mountFrontier();
    for (const [index, file] of nonEmpty([...sound.files].entries())) {
      pick.mockReturnValue(index === 0 ? 0 : (index - 1) / (sound.files.length - 1));
      now.mockReturnValue((ms += 1000));
      const source = await audio.play(id);
      expect(starts.at(-1)).toEqual({ id, file: file.url, time: clock.currentTime });
      expect((audio as any).sourceGainNodes.get(source).gain.value).toBe(file.volume);
      audio.stop(source!);
    }
    leave();
  }
  expect(warn).not.toHaveBeenCalled();
});

it("drops three reserved decodes, giving the next game all three places and its own click cooldown", async () => {
  const now = vi.spyOn(performance, "now").mockReturnValue(0);
  const leave = audio.mountFrontier();
  const pending = Promise.withResolvers<typeof response>();
  const fetches = vi.fn(() => pending.promise);
  vi.stubGlobal("fetch", fetches);
  const requested = ["ui.click", "ui.tab", "ui.modal_open"].map((id) => audio.play(id));
  await vi.waitFor(() => expect(fetches).toHaveBeenCalledTimes(3));
  now.mockReturnValue(50);
  expect(await audio.play("ui.click")).toBeNull();
  leave();
  pending.resolve(response);
  expect(await Promise.all(requested)).toEqual([null, null, null]);
  expect(await audio.play("ui.click")).not.toBeNull();
  now.mockReturnValue(100);
  expect(await audio.play(audio.soundFor({ frontier: "ui.cancel", other: "ui.click" }))).toBeNull();
  now.mockReturnValue(150);
  expect(await audio.play("ui.click")).not.toBeNull();
  expect(await audio.play("ui.modal_open")).not.toBeNull();
  expect(starts.map((s) => s.id)).toEqual(["ui.click", "ui.click", "ui.modal_open"]);
  expect(starts[0].file).not.toEqual(starts[1].file);
  expect(nonEmpty(starts).every((s) => s.file.startsWith("/sound/cb/"))).toBe(true);
});

it("starts a cached take on each accepted press, and logs only while observed", async () => {
  const leave = audio.mountFrontier();
  const now = vi.spyOn(performance, "now");
  for (const t of [0, 50, 100, 200, 300]) {
    now.mockReturnValue(t);
    if (t === 300) vi.stubGlobal("window", {});
    const source = await audio.play("ui.click");
    if (source) audio.stop(source);
  }
  expect(starts.map((s) => s.id)).toEqual(["ui.click", "ui.click", "ui.click"]);
  expect(starts[0].file).toEqual(starts[2].file);
  expect(fetch).toHaveBeenCalledTimes(2);
  leave();
});

it("scales live Frontier gains from Effects while retaining the same saved levels for other games", async () => {
  const levels = () => categoriesOf("effects").map((cat) => (audio as any).categoryGainNodes.get(cat).gain.value);
  const defaults = [0.2, 0.25, 0.2, 0.1];
  expect(levels()).toEqual(defaults);
  const leave = audio.mountFrontier();
  expect(levels()).toEqual(defaults);
  const set = (level: number) => categoriesOf("effects").forEach((cat) => audio.setCategoryVolume(cat, level));
  set(1);
  expect(levels()).toEqual([1, 1.25, 1, 0.5]);
  set(0.4);
  expect(levels()).toEqual([0.4, 0.5, 0.4, 0.2]);
  leave();
  expect(levels()).toEqual([0.4, 0.4, 0.4, 0.4]);
  const saved = localStorage.getItem("ETERNUM_AUDIO_SETTINGS");
  audio.dispose();
  audio = AudioManager.getInstance();
  const unmount = audio.mountFrontier();
  await audio.initialize();
  expect(levels()).toEqual([0.4, 0.5, 0.4, 0.2]);
  unmount();
  expect(levels()).toEqual([0.4, 0.4, 0.4, 0.4]);
  expect(localStorage.getItem("ETERNUM_AUDIO_SETTINGS")).toEqual(saved);
  const returnToLanding = audio.mountFrontier();
  expect(levels()).toEqual([0.4, 0.5, 0.4, 0.2]);
  returnToLanding();
  expect(audio.getState().categoryVolumes[AudioCategory.AMBIENT]).toBe(0.15);
});

it.each(["strike", "roll"])("ends a Deep %s on exit and leaves only the next game's click", async (part) => {
  const leave = audio.mountFrontier();
  const requests = vi.spyOn(audio, "play");
  frontierAmbience.setPlace({ area: "deep", hour: null, realmLevel: null });
  frontierAmbience.thunder();
  await requests.mock.results[0].value;
  if (part === "roll") {
    clock.advance(2);
    await requests.mock.results[1].value;
  }
  expect(starts.at(-1)?.id).toBe("weather.thunder.deep_" + part);
  const outgoing = clock.sources.at(-1)!;
  expect(outgoing.ended).toBe(false);
  const disconnected = vi.spyOn(outgoing.gain!, "disconnect");
  frontierAmbience.setPlace(null);
  frontierAmbience.stop();
  leave();
  const click = await audio.play("ui.click");
  expect(click).not.toBeNull();
  expect(starts.at(-1)?.file).toMatch(/^\/sound\/cb\//);
  expect(audio.getMetrics().activeInstances).toBe(1);
  expect(outgoing.ended).toBe(true);
  expect(disconnected).toHaveBeenCalledOnce();
  clock.advance(2);
  expect(requests.mock.calls.map(([id]) => id)).toEqual([
    "weather.thunder.deep_strike",
    ...(part === "roll" ? ["weather.thunder.deep_roll"] : []),
    "ui.click",
  ]);
});

it.each(["strike", "roll"])(
  "drops a Deep %s still loading at exit without disturbing shared playback",
  async (part) => {
    const leave = audio.mountFrontier();
    const pending = Promise.withResolvers<typeof response>();
    const requests = vi.spyOn(audio, "play");
    const fetches = vi.fn(async () => response);
    if (part === "roll") fetches.mockResolvedValueOnce(response);
    fetches.mockImplementationOnce(() => pending.promise);
    vi.stubGlobal("fetch", fetches);
    frontierAmbience.setPlace({ area: "deep", hour: null, realmLevel: null });
    frontierAmbience.thunder();
    if (part === "roll") {
      await requests.mock.results[0].value;
      clock.advance(2);
    }
    await vi.waitFor(() => expect(fetches).toHaveBeenCalledTimes(part === "roll" ? 2 : 1));
    const late = requests.mock.results.at(-1)!.value;
    frontierAmbience.setPlace(null);
    frontierAmbience.stop();
    leave();
    const click = await audio.play("ui.click");
    expect(click).not.toBeNull();
    pending.resolve(response);
    expect(await late).toBeNull();
    expect(audio.getMetrics().activeInstances).toBe(1);
    expect(starts.map((s) => s.id)).toEqual(
      part === "roll" ? ["weather.thunder.deep_strike", "ui.click"] : ["ui.click"],
    );
    expect(await audio.play("ui.tab")).not.toBeNull();
    expect(await audio.play("ui.modal_open")).not.toBeNull();
    expect(await audio.play("ui.modal_close")).toBeNull();
  },
);

// @vitest-environment node
import { TroopType } from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getAllAssets } from "../config/registry";
import { FRONTIER_SOUNDS } from "../config/frontier-sounds";
import { playUnitCommandSound } from "../unit-command-audio";
import { nonEmpty } from "@/testing/non-empty";
import { AudioManager } from "./AudioManager";
import { FakeAudioContext, createStorage } from "./media-doubles.test-fixture";

const response = (file: string) => ({ arrayBuffer: async () => new TextEncoder().encode(file).buffer });
const starts: { id: string; file: string; time: number }[] = [];
let clock: FakeAudioContext;
let leave: () => void;
beforeEach(async () => {
  starts.length = 0;
  clock = new FakeAudioContext();
  vi.stubGlobal(
    "AudioContext",
    class {
      constructor() {
        return clock;
      }
    },
  );
  vi.stubGlobal("window", { __eternumAudioStarts: starts });
  vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false }));
  vi.stubGlobal("localStorage", createStorage());
  vi.stubGlobal(
    "fetch",
    vi.fn(async (file: string) => response(file)),
  );
  vi.spyOn(clock, "decodeAudioData").mockImplementation(async (bytes?: ArrayBuffer) => {
    const file = new TextDecoder().decode(bytes);
    const duration =
      file.includes("knight-attack") && file.includes("movement") ? 1.59 : file.includes("battlecry") ? 1.75 : 2;
    return { duration } as AudioBuffer;
  });
  const audio = AudioManager.getInstance();
  await audio.initialize();
  getAllAssets().forEach((asset) => audio.registerAsset(asset));
  leave = audio.mountFrontier();
});
afterEach(() => {
  AudioManager.getInstance().dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const troops = [
  [TroopType.Knight, "knight", 0.12, 4],
  [TroopType.Archer, "archer", 0, 0],
  [TroopType.Paladin, "scout", 0.25, 7],
] as const;
it.each(troops)("plays each order in the voice of %s with its movement and cry", async (troop, name, delay, db) => {
  for (const intent of ["select", "explore", "move", "attack"] as const) {
    starts.length = 0;
    const base = clock.currentTime;
    await playUnitCommandSound(intent, troop);
    const ids = ["voice." + name + "." + intent];
    if (intent === "move" || intent === "attack") ids.push("unit.movement." + name + "." + intent);
    if (intent === "attack" && delay) ids.push("unit.movement." + name + ".battlecry");
    expect(starts.map((s) => s.id)).toEqual(ids);
    for (const [index, start] of nonEmpty(starts.entries())) {
      expect(start.time).toBe(base + (index === 2 ? delay : 0));
      const take = FRONTIER_SOUNDS[start.id as keyof typeof FRONTIER_SOUNDS].files.find((t) => t.url === start.file)!;
      const source = clock.sources.at(index - ids.length)!;
      const schedule = (source.gain!.gain as unknown as { schedule: [string, number, number][] }).schedule;
      expect(schedule[0][1]).toBeCloseTo(take.volume * 10 ** (-(index === 2 ? db : 0) / 20), 9);
      if (index !== 2) continue;
      if (name === "knight") {
        expect(schedule[1][2]).toBeCloseTo(base + 1.42);
        expect(schedule.at(-1)).toEqual(["ramp", 0, base + 1.59]);
        expect(source.stopTime).toBe(base + 1.59);
      } else expect(schedule).toHaveLength(1);
    }
    clock.advance(3);
  }
  leave();
  await playUnitCommandSound("attack", troop);
  expect(starts.at(-1)?.id).toBe("unit.command.attack");
});

it.each([TroopType.Knight, TroopType.Paladin])(
  "cancels the pending cry at 50ms while a replacement for %s loads until 300ms",
  async (troop) => {
    await playUnitCommandSound("attack", troop);
    clock.advance(0.05);
    const held = Promise.withResolvers<ReturnType<typeof response>>();
    vi.stubGlobal("fetch", () => held.promise);
    const next = playUnitCommandSound("select", troop);
    const cry = clock.sources[2];
    expect(cry.stopTime).toBe(0.05);
    expect(cry.stopTime).toBeLessThan(cry.startTime);
    clock.advance(0.25);
    held.resolve(response("select"));
    await next;
    expect(clock.sources.filter((s) => !s.ended).map((s) => s.startTime)).toEqual([0.3]);
  },
);

it("drops an earlier cue when its layers arrive last", async () => {
  const held = Promise.withResolvers<ReturnType<typeof response>>();
  vi.stubGlobal("fetch", (file: string) => (file.includes("knight") ? held.promise : Promise.resolve(response(file))));
  const first = playUnitCommandSound("attack", TroopType.Knight);
  await playUnitCommandSound("explore", TroopType.Archer);
  held.resolve(response("late"));
  await first;
  expect(starts.map((s) => s.id)).toEqual(["voice.archer.explore"]);
});

it("admits complete cues under load and retires the previous release on the third press", async () => {
  const audio = AudioManager.getInstance();
  for (const id of ["ui.tab", "ui.modal_open", "ui.hex_select", "combat.victory"])
    expect(await audio.play(id)).not.toBeNull();
  for (let i = 0; i < 3; i++) {
    await playUnitCommandSound("attack", TroopType.Knight);
    expect(clock.sources.slice(-3).map((s) => s.startTime)).toEqual([i / 100, i / 100, i / 100 + 0.12]);
    clock.advance(0.01);
  }
  expect(nonEmpty(clock.sources.slice(4, 7)).every((s) => s.ended)).toBe(true);
  clock.advance(0.04);
  expect(clock.sources.slice(4).filter((s) => !s.ended)).toHaveLength(3);
  expect(starts[4].file).not.toEqual(starts[7].file);
});

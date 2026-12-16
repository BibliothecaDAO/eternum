import { describe, it, expect, vi, beforeEach } from "vitest";
import { AudioManager } from "@/audio/core/AudioManager";
import { FakeAudioContext, createStorage } from "@/audio/core/media-doubles.test-fixture";
import { frontierAmbience } from "@/ui/features/frontier/ambience/frontier-ambience";
import { LightningEffectSystem, type LightningEffectDeps } from "./lightning-effect-system";

function createMockDeps(): LightningEffectDeps {
  return {
    scene: {
      add: vi.fn(),
      remove: vi.fn(),
    } as any,
    mainDirectionalLight: {
      intensity: 2.0,
      color: { getHex: () => 0x9966ff, setHex: vi.fn() },
    } as any,
    thunderBoltManager: {
      spawnThunderBolts: vi.fn(),
      cleanup: vi.fn(),
    } as any,
  };
}

describe("LightningEffectSystem", () => {
  let system: LightningEffectSystem;
  let deps: LightningEffectDeps;

  beforeEach(() => {
    vi.restoreAllMocks();
    deps = createMockDeps();
    system = new LightningEffectSystem(deps);
  });

  it("cleanup clears timeouts and calls thunderBoltManager.cleanup", () => {
    system.setup();
    system.cleanup();
    expect(deps.thunderBoltManager.cleanup).toHaveBeenCalledTimes(1);
  });

  it("dispose removes lights from scene", () => {
    system.setup();
    system.dispose();
    expect(deps.scene.remove).toHaveBeenCalledTimes(1);
    expect(deps.thunderBoltManager.cleanup).toHaveBeenCalledTimes(1);
  });
});

it("spawns lightning only during weather storms and stops scheduled strikes when clear", () => {
  vi.useFakeTimers();
  const deps = createMockDeps();
  const system = new LightningEffectSystem(deps);
  system.setup();
  system.update(0);
  vi.advanceTimersByTime(2000);
  expect(deps.thunderBoltManager.spawnThunderBolts).not.toHaveBeenCalled();
  system.update(1);
  vi.advanceTimersByTime(1);
  expect(deps.thunderBoltManager.spawnThunderBolts).toHaveBeenCalledTimes(1);
  system.update(0);
  vi.advanceTimersByTime(8000);
  expect(deps.thunderBoltManager.spawnThunderBolts).toHaveBeenCalledTimes(1);
  system.dispose();
  vi.useRealTimers();
});

it.each(["surface", "deep"] as const)(
  "sounds a %s storm once per burst and rolls only after the strike",
  async (area) => {
    const clock = new FakeAudioContext();
    vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false }));
    vi.stubGlobal("localStorage", createStorage());
    vi.stubGlobal(
      "AudioContext",
      class {
        constructor() {
          return clock;
        }
      },
    );
    vi.stubGlobal("fetch", async () => ({ arrayBuffer: async () => new ArrayBuffer(1) }));
    const starts: { id: string }[] = [];
    vi.stubGlobal("window", { __eternumAudioStarts: starts });
    const audio = AudioManager.getInstance();
    await audio.initialize();
    const leave = audio.mountFrontier();
    frontierAmbience.setPlace({ area, hour: null, realmLevel: null });
    const deps = createMockDeps(),
      system = new LightningEffectSystem(deps);
    try {
      system.setup();
      system.update(1);
      system.update(1);
      const prefix = area === "deep" ? "weather.thunder.deep_" : "weather.thunder.";
      await vi.waitFor(() => expect(starts.map((s) => s.id)).toEqual([prefix + "strike"]));
      clock.advance(2);
      await vi.waitFor(() => expect(starts.map((s) => s.id)).toEqual([prefix + "strike", prefix + "roll"]));
      expect(await audio.play("weather.thunder.strike")).not.toBeNull();
      expect(await audio.play("weather.thunder.deep_roll")).toBeNull();
    } finally {
      system.dispose();
      frontierAmbience.setPlace(null);
      leave();
      audio.dispose();
      vi.unstubAllGlobals();
    }
  },
);

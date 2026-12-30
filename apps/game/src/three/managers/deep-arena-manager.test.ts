import { Color, Mesh, Scene } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nonEmpty } from "@/testing/non-empty";
import { configManager, dayAtIndex, setBlockTimestampSource } from "@bibliothecadao/eternum";
import { deepGateTiles } from "@bibliothecadao/eternum/game-client";
import { ASPECT_HEX, SIDE_HEX } from "@/tokens";
import { DEEP_FLOOR } from "../terrain/deep-floor-material";
import { FLAT_TERRAIN_SURFACE } from "../terrain/terrain-surface";
import { isGroundLight } from "../structures/procgen-ground-light";
import { setWorldOrigin, worldOrigin } from "../world-origin";
import { DeepArenaManager } from "./deep-arena-manager";

const { viewer } = vi.hoisted(() => ({
  viewer: { address: null as bigint | null },
}));

vi.mock("@/hooks/store/use-account-store", () => ({ accountAddress: () => viewer.address }));
vi.mock("@/ui/config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/ui/config")>()),
  FELT_CENTER: () => 0,
}));

beforeEach(() => {
  viewer.address = null;
  vi.spyOn(configManager, "getTick").mockReturnValue(1);
  vi.spyOn(configManager, "getMapCenter").mockReturnValue(0);
  setBlockTimestampSource(() => firstTime);
});

afterEach(() => {
  setBlockTimestampSource(null);
  vi.useRealTimers();
});

const firstTime = 100;
const spacing = 1024;
const geometry = { ring_spacing: 6, growth: [100, 200], edge_rings: 1 };
const timetable = { dayUnitSeconds: 100, startMainAt: firstTime, endAt: 10000, scheduledEndAt: 10000, seed: 1n };
const dayRows = {
  SettlementRules: { spacing },
  SliceRules: { day_unit_seconds: timetable.dayUnitSeconds },
  GameRegistry: {
    start_main_at: timetable.startMainAt,
    scheduled_end_at: timetable.scheduledEndAt,
    end_at: timetable.endAt,
    seed: 1n,
  },
};
const dayOne = { day: 0n, size: 1, points: [0, 1, 2, 3] };

describe("the Deep arena", () => {
  it("hides the prior day's gates at the boundary and places the new seats on preparation", () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
    setBlockTimestampSource(() => firstTime + Date.now() / 1000);
    const days = [dayOne];
    let onChange: (changes: { model: string }[]) => void = () => {};
    const rows: Record<string, unknown> = { ...dayRows, DeepRules: geometry };
    const store = {
      get: (model: string, key: { day?: bigint }) =>
        model === "DeepDay" ? days.find(({ day }) => day === key.day) : rows[model],
      inGame: () => days,
      absenceKnown: () => ({ known: true }),
      subscribe: (listener: typeof onChange) => {
        onChange = listener;
        return () => {};
      },
    };
    const scene = new Scene();
    const manager = new DeepArenaManager(scene, store as never, FLAT_TERRAIN_SURFACE);
    const arena = scene.getObjectByName("deep-arena")!;
    const gate = scene.getObjectByName("deep-gateway-1")!;
    const previous = gate.position.clone();
    expect(arena.visible).toBe(true);
    vi.advanceTimersByTime((dayAtIndex(timetable, 0).end - firstTime) * 1000);
    expect(arena.visible).toBe(false);
    expect(DEEP_FLOOR.edgeRadius.value).toBe(24.5);
    days.push({ ...dayOne, day: 1n, size: 3, points: [2, 0, 3, 1] });
    onChange([{ model: "DeepDay" }]);
    expect(arena.visible).toBe(true);
    expect(gate.position.toArray()).not.toEqual(previous.toArray());
    expect(DEEP_FLOOR.edgeRadius.value).toBe(36.5);
    manager.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("builds the gates once on reaching the Deep and colours them for the viewer", async ({ onTestFinished }) => {
    vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
    viewer.address = 42n;
    const rules = geometry;
    let ownAspect: number | undefined = 2;
    let onStoreChange: ((changes: { model: string }[]) => void) | undefined;
    const store = {
      get: (model: string, key?: { home?: number }) => {
        if (model === "DeepRules") return rules;
        if (model === "DeepDay") return dayOne;
        if (model === "HomeAspect" && key?.home === 101 && ownAspect !== undefined) return { aspect: ownAspect };
        return (dayRows as Record<string, unknown>)[model];
      },
      inGame: () => [dayOne],
      absenceKnown: () => ({ known: true }),
      structuresOwnedBy: (_gameId: number, owner: bigint) => (owner === 42n ? [{ entity_id: 101 }] : []),
      subscribe: (listener: (changes: { model: string }[]) => void) => {
        onStoreChange = listener;
        return () => {};
      },
    };
    const scene = new Scene();
    const origin = worldOrigin();
    const surface = { col: 1000000, row: 0 };
    setWorldOrigin(surface);
    onTestFinished(() => setWorldOrigin(origin));
    const compile = vi.fn(async () => {});
    const manager = new DeepArenaManager(scene, store as never, FLAT_TERRAIN_SURFACE, compile);
    const arena = scene.getObjectByName("deep-arena")!;
    expect(arena.visible).toBe(false);
    expect(compile).not.toHaveBeenCalled();
    expect(manager.gatesReady).toBeUndefined();
    const warming = manager.prepareGates();
    expect(compile).not.toHaveBeenCalled();
    await warming;
    expect(compile).toHaveBeenCalledTimes(1);
    expect(arena.visible).toBe(false);
    setWorldOrigin(origin);
    expect(arena.visible).toBe(true);
    const portalEdge = (aspect: number) => {
      let edge: Color | undefined;
      arena.getObjectByName(`deep-gateway-${aspect}`)!.traverse((node) => {
        const paint = node instanceof Mesh ? node.userData.deepGatePortal : undefined;
        if (paint) edge = paint.edge;
      });
      return edge;
    };
    const gates = deepGateTiles(rules, dayOne, spacing);
    expect(manager.gatesReady).toBeDefined();
    await manager.gatesReady;
    expect(nonEmpty(gates).every((gate) => portalEdge(gate.aspect))).toBe(true);
    const lights = nonEmpty(gates).map(({ aspect }) => {
      const light = arena
        .getObjectByName(`deep-gateway-${aspect}`)!
        .getObjectsByProperty("isMesh", true)
        .find((part): part is Mesh => part instanceof Mesh && isGroundLight(part));
      if (!light || Array.isArray(light.material)) throw new Error("Missing gate light");
      expect(light.userData.gateTint).toEqual(new Color(ASPECT_HEX[aspect]));
      return light.material;
    });
    expect(new Set(lights).size).toBe(1);
    const dispose = vi.spyOn(lights[0]!, "dispose");
    for (const gate of nonEmpty(gates)) {
      expect(portalEdge(gate.aspect)!.getHex()).toBe(
        new Color(gate.aspect === 2 ? SIDE_HEX.own : ASPECT_HEX[gate.aspect]).getHex(),
      );
    }
    ownAspect = 4;
    onStoreChange?.([{ model: "HomeAspect" }]);
    for (const gate of gates) {
      expect(portalEdge(gate.aspect)!.getHex()).toBe(
        new Color(gate.aspect === 4 ? SIDE_HEX.own : ASPECT_HEX[gate.aspect]).getHex(),
      );
    }
    setWorldOrigin(surface);
    expect(arena.visible).toBe(false);
    setWorldOrigin(origin);
    expect(arena.visible).toBe(true);
    expect(compile).toHaveBeenCalledTimes(1);
    manager.destroy();
    expect(dispose).toHaveBeenCalledTimes(1);
  });
});

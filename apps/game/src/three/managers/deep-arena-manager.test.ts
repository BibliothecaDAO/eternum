import { Color, Mesh, type Material, Scene } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nonEmpty } from "@/testing/non-empty";
import { configManager, dayAtIndex, setBlockTimestampSource } from "@bibliothecadao/eternum";
import { deepGateTiles } from "@bibliothecadao/eternum/game-client";
import { aspects } from "@bibliothecadao/types";
import { ASPECT_HEX, SIDE_HEX } from "@/tokens";
import { DEEP_FLOOR } from "../terrain/deep-floor-material";
import { FLAT_TERRAIN_SURFACE } from "../terrain/terrain-surface";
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
  it.each([
    [1, 24.5, [6, 12, -1, -1]],
    [2, 30.5, [6, 12, 18, -1]],
    [3, 36.5, [6, 12, 18, 24]],
  ])("fits the floor's hexagon and the rings to size %s", (size, radius, ringRadii) => {
    vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
    const day = { ...dayOne, size };
    const rows: Record<string, unknown> = { ...dayRows, DeepRules: geometry, DeepDay: day };
    const store = {
      get: (model: string) => rows[model],
      inGame: () => [day],
      absenceKnown: () => ({ known: true }),
      subscribe: () => () => {},
    };
    const manager = new DeepArenaManager(new Scene(), store as never, FLAT_TERRAIN_SURFACE);
    expect(DEEP_FLOOR.ringRadii.value.toArray()).toEqual(ringRadii);
    expect(DEEP_FLOOR.edgeRadius.value).toBe(radius);
    expect(DEEP_FLOOR.edgeFade.value).toBe(5);
    manager.destroy();
  });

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

  it("colours the viewer's own gate green and every other Aspect gate from the Aspect palette", async () => {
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
    const manager = new DeepArenaManager(scene, store as never, FLAT_TERRAIN_SURFACE);
    const arena = scene.getObjectByName("deep-arena")!;
    const portalEdge = (aspect: number) => {
      let edge: Color | undefined;
      arena.getObjectByName(`deep-gateway-${aspect}`)!.traverse((node) => {
        const paint = node instanceof Mesh ? (node.material as Material).userData.deepGatePortal : undefined;
        if (paint) edge = paint.edge.value;
      });
      return edge;
    };
    const gates = deepGateTiles(rules, dayOne, spacing);
    await vi.waitFor(() => expect(nonEmpty(gates).every((gate) => portalEdge(gate.aspect))).toBe(true));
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
    manager.destroy();
  });

  it("compiles every Aspect gate through compilePipelines before attaching it to the arena", async () => {
    vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
    const store = {
      get: () => undefined,
      inGame: () => [],
      absenceKnown: () => ({ known: true }),
      subscribe: () => () => {},
    };
    const scene = new Scene();
    const release: Array<() => void> = [];
    const compilePipelines = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release.push(resolve);
        }),
    );

    const manager = new DeepArenaManager(scene, store as never, FLAT_TERRAIN_SURFACE, compilePipelines);
    await vi.waitFor(() => expect(compilePipelines).toHaveBeenCalledTimes(4));

    const arena = scene.getObjectByName("deep-arena")!;
    const gateGroups = arena.children.filter((child) => child.name.startsWith("deep-gateway-"));
    expect(gateGroups).toHaveLength(aspects.length);
    expect(gateGroups.every((group) => group.children.length === 0)).toBe(true);

    release.splice(0).forEach((resolve) => resolve());
    await vi.waitFor(() => expect(gateGroups.every((group) => group.children.length === 1)).toBe(true));
    for (const group of gateGroups) {
      let portals = 0;
      group.traverse((node) => {
        if (node instanceof Mesh && node.name.startsWith("deep-gate-portal")) portals += 1;
      });
      expect(portals).toBe(1);
    }
    manager.destroy();
  });
});

import { useUIStore } from "@/hooks/store/use-ui-store";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DAY_END_TIMING, RESTING, useDayEndStore } from "@/hooks/store/use-day-end-store";

import { ExpeditionRollover } from "./expedition-rollover";

/** The clocks read as season days, a realm for the player (or none), and the map's two sinks. */
const world = vi.hoisted(() => ({
  chainDay: 1,
  blockDay: 1,
  lastDay: 9,
  player: "0x1" as string | null,
  navigate: vi.fn(),
  rebuild: vi.fn(),
  /** The game's store is one object for the game's life, as `setup.store` is; its registry sets no season end. */
  store: {
    structuresOwnedBy: () => [{ entity_id: 12 }],
    get: (model: string, { entity_id }: { entity_id: number }) =>
      model === "Structure" && entity_id ? { entity_id } : undefined,
  },
}));

vi.mock("@/hooks/context/game-context", () => ({ useGame: () => ({ setup: { store: world.store } }) }));
vi.mock("@/hooks/store/use-account-store", () => ({
  useAccountAddress: () => (world.player ? BigInt(world.player) : null),
}));
vi.mock("@/hooks/store/use-chain-time-store", () => ({
  useChainTimeStore: { getState: () => ({ getNowSeconds: () => world.chainDay }) },
}));
vi.mock("@/play/navigation/open-place", () => ({
  openOnMap: (position: unknown, select: unknown) => world.navigate(position, select),
}));
vi.mock("@bibliothecadao/eternum/game-sync", () => ({
  getActiveGameSyncRuntime: () => ({ getWorldSpatialProjection: () => ({ rebuild: world.rebuild }) }),
}));
vi.mock("@bibliothecadao/eternum", () => ({
  configManager: { getActiveGameId: () => 1 },
  readExpeditionRules: () => ({}),
  mapDay: (_rules: unknown, day: number) => ({ index: Math.min(day, world.lastDay) }),
  getBlockTimestamp: () => ({ currentBlockTimestamp: world.blockDay }),
  entityHomeNamespace: (id: number) => id,
  isExpeditionRealm: () => true,
  expeditionRealmSite: (_rules: unknown, home: number, day: number) => ({ col: day * 100, row: home + 38 }),
  Position: { fromContract: (position: unknown) => position },
}));

let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
const seconds = (count: number) =>
  act(() => {
    vi.advanceTimersByTime(count * 1_000);
  });
const phase = () => useDayEndStore.getState().phase;
const NEW_SITE = { x: 200, y: 50 };

/** Skips the mist to the summary and continues into the black. */
const continueIntoTheBlack = () => {
  act(() => {
    useDayEndStore.getState().skip();
    useDayEndStore.getState().continueDay();
  });
  seconds(DAY_END_TIMING.nightfall);
};

const mount = () => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(<ExpeditionRollover />));
};

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(world, { chainDay: 1, blockDay: 1, lastDay: 9, player: "0x1" });
  world.navigate.mockReset();
  world.rebuild.mockReset();
  useDayEndStore.setState({ ...RESTING, summary: "shown" });
});

afterEach(() => {
  act(() => root.unmount());
  useUIStore.setState({ structureEntityId: 0 });
  host.remove();
  useDayEndStore.setState(RESTING);
  vi.useRealTimers();
});

describe("a player's day turning", () => {
  it("holds the block clock's re-projection and the camera for the black, then lifts it onto the new land", () => {
    mount();
    world.chainDay = 2;
    seconds(1);
    expect(phase()).toBe("veil");
    world.blockDay = 2;
    seconds(1);
    expect(world.rebuild).not.toHaveBeenCalled();
    expect(world.navigate).not.toHaveBeenCalled();
    continueIntoTheBlack();
    expect(world.rebuild).toHaveBeenCalledTimes(1);
    expect(world.navigate).toHaveBeenCalledWith(NEW_SITE, null);
    seconds(DAY_END_TIMING.black);
    expect(phase()).toBe("dawn");
  });

  it("holds the black for a block that arrives during it, then moves the camera before the dawn", () => {
    mount();
    world.chainDay = 2;
    seconds(1);
    continueIntoTheBlack();
    expect(world.navigate).not.toHaveBeenCalled();
    world.blockDay = 2;
    seconds(1);
    expect(world.rebuild).toHaveBeenCalledTimes(1);
    expect(world.navigate).toHaveBeenCalledWith(NEW_SITE, null);
    expect(phase()).toBe("dawn");
  });

  it("keeps the old land until the black when both clocks turn between two looks", () => {
    mount();
    world.chainDay = 2;
    world.blockDay = 2;
    seconds(1);
    expect(phase()).toBe("veil");
    expect(world.rebuild).not.toHaveBeenCalled();
    continueIntoTheBlack();
    expect(world.rebuild).toHaveBeenCalledTimes(1);
    expect(world.navigate).toHaveBeenCalledWith(NEW_SITE, null);
  });

  it("still re-projects and moves the camera when the block arrives after the black's longest hold, and says the land is in then", () => {
    mount();
    world.chainDay = 2;
    seconds(1);
    continueIntoTheBlack();
    seconds(DAY_END_TIMING.blackHold + DAY_END_TIMING.dawn);
    expect(useDayEndStore.getState()).toMatchObject({ phase: "day", landReady: false });
    expect(world.rebuild).not.toHaveBeenCalled();
    world.blockDay = 2;
    seconds(1);
    expect(world.rebuild).toHaveBeenCalledTimes(1);
    expect(world.navigate).toHaveBeenCalledWith(NEW_SITE, null);
    expect(useDayEndStore.getState()).toMatchObject({ phase: "day", landReady: true });
  });

  it("keeps the turn's due camera move when a map navigation renders it again before the late block", () => {
    mount();
    world.chainDay = 2;
    seconds(1);
    continueIntoTheBlack();
    seconds(DAY_END_TIMING.blackHold + DAY_END_TIMING.dawn);
    expect(phase()).toBe("day");
    act(() => root.render(<ExpeditionRollover />));
    world.blockDay = 2;
    seconds(1);
    expect(world.rebuild).toHaveBeenCalledTimes(1);
    expect(world.navigate).toHaveBeenCalledWith(NEW_SITE, null);
  });
});

describe("a player who opens the game after the day ended", () => {
  it("brings the camera onto the realm's site in the black their Continue drops to", () => {
    world.chainDay = 2;
    world.blockDay = 2;
    mount();
    act(() => useDayEndStore.getState().begin("later"));
    expect(world.navigate).not.toHaveBeenCalled();
    act(() => useDayEndStore.getState().continueDay());
    seconds(DAY_END_TIMING.nightfall);
    expect(world.navigate).toHaveBeenCalledWith(NEW_SITE, null);
    expect(world.rebuild).not.toHaveBeenCalled();
    seconds(DAY_END_TIMING.black);
    expect(phase()).toBe("dawn");
  });
});

describe("a player at the season's end", () => {
  it("keeps the last day's land and camera, with no day's end", () => {
    world.lastDay = 1;
    mount();
    world.chainDay = 2;
    world.blockDay = 2;
    seconds(2);
    expect(phase()).toBe("day");
    expect(world.rebuild).not.toHaveBeenCalled();
    expect(world.navigate).not.toHaveBeenCalled();
  });
});

describe("a viewer with no realm", () => {
  it("plays no moment and re-projects as soon as the block clock turns", () => {
    world.player = null;
    mount();
    world.chainDay = 2;
    seconds(1);
    expect(phase()).toBe("day");
    world.blockDay = 2;
    seconds(1);
    expect(world.rebuild).toHaveBeenCalledTimes(1);
    expect(world.navigate).not.toHaveBeenCalled();
  });
});

it("follows the current watch once the block arrives without a summary or a second trip", () => {
  world.player = null;
  useUIStore.setState({ structureEntityId: 24 });
  mount();
  world.chainDay = 2;
  seconds(1);
  expect(phase()).toBe("day");
  expect(world.navigate).not.toHaveBeenCalled();
  useUIStore.setState({ structureEntityId: 25 });
  act(() => root.render(<ExpeditionRollover />));
  world.blockDay = 2;
  seconds(3);
  expect(world.rebuild).toHaveBeenCalledTimes(1);
  expect(world.navigate.mock.calls).toEqual([[{ x: 200, y: 63 }, null]]);
  expect(world.rebuild.mock.invocationCallOrder[0]).toBeLessThan(world.navigate.mock.invocationCallOrder[0]!);
  expect(phase()).toBe("day");
});

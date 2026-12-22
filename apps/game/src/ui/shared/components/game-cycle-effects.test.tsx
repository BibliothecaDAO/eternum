import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const day = vi.hoisted(() => ({
  rules: null as { name: string } | null,
  shareLeft: 1 as number | undefined,
  now: 1_000,
  blockNow: 540,
  clock: vi.fn(),
  realm: null as { game_id: number; entity_id: bigint } | null,
  baned: vi.fn(() => false),
}));

vi.mock("@/hooks/helpers/use-block-timestamp", () => ({
  useCurrentBlockTimestamp: () => day.blockNow,
  useCoarseNowSeconds: () => day.now,
}));
vi.mock("@/ui/features/frontier/frontier-home", () => ({
  useExpeditionRules: () => day.rules,
  useFrontierRealm: () => day.realm,
}));
vi.mock("@/ui/features/frontier/hud/day-clock", () => ({
  dayClock: (rules: unknown, now: number) => {
    day.clock(rules, now);
    return { shareLeft: day.shareLeft };
  },
}));
vi.mock("@bibliothecadao/eternum", async (original) => ({
  ...(await original<object>()),
  configManager: { getActiveGameId: () => 1 },
  cameraLayer: (_rules: unknown, _store: unknown, _gameId: number, hex: { row: number; alt: boolean } | null) =>
    hex && !hex.alt && hex.row >= 100 ? 1 : 0,
}));
vi.mock("@bibliothecadao/eternum/game-client", async (original) => ({
  ...(await original<object>()),
  underBane: day.baned,
}));

import { useUIStore } from "@/hooks/store/use-ui-store";
import { DAY_PHASE_PROGRESS, SURFACE_MOOD_PROGRESS } from "@/utils/cycle-progress";

import { GameCycleEffects } from "./game-cycle-effects";
import { InGame } from "@/testing/in-game";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";

const EMPTY_GAME = new NativeFactStore();

let unmount: (() => void) | null = null;
const render = () => {
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  act(() =>
    root.render(
      <InGame store={EMPTY_GAME}>
        <GameCycleEffects />
      </InGame>,
    ),
  );
  unmount = () => act(() => root.unmount());
};
const frontierDay = (shareLeft: number | undefined) => {
  day.rules = { name: "frontier" };
  day.shareLeft = shareLeft;
};
const progress = () => useUIStore.getState().cycleProgress;

afterEach(() => {
  unmount?.();
  day.rules = null;
  day.shareLeft = 1;
  day.clock.mockClear();
  day.realm = null;
  day.baned.mockReset();
  day.baned.mockReturnValue(false);
  act(() => {
    useUIStore.getState().setDebugCycleProgressOverride(null);
    useUIStore.setState({ cameraTargetHex: null, mapLayer: false });
  });
});

describe("the moment the map is lit at", () => {
  it("lights a six-minute day in a game without Frontier expedition rules", () => {
    render();
    expect(progress()).toBeCloseTo(50, 6);
  });

  it.each([
    [1, DAY_PHASE_PROGRESS.dawn],
    [0.75, DAY_PHASE_PROGRESS.morning],
    [0.25, DAY_PHASE_PROGRESS.lateAfternoon],
    [0.15, DAY_PHASE_PROGRESS.dusk],
    [0, DAY_PHASE_PROGRESS.night],
  ])("follows Frontier's day: with %s of it left, the light is at %s", (shareLeft, expected) => {
    frontierDay(shareLeft);
    render();
    expect(progress()).toBeCloseTo(expected, 6);
  });

  it("is the golden afternoon outside the season's days", () => {
    frontierDay(undefined);
    render();
    expect(progress()).toBe(SURFACE_MOOD_PROGRESS);
  });

  it("follows the same day while the camera is on an Ethereal layer", () => {
    frontierDay(0.75);
    act(() => useUIStore.setState({ cameraTargetHex: { col: 5, row: 140 } }));
    render();
    expect(progress()).toBeCloseTo(DAY_PHASE_PROGRESS.morning, 6);
  });

  it("is the moment a lab asks for, and the day's again once it lets go", () => {
    frontierDay(1);
    render();
    act(() => useUIStore.getState().setDebugCycleProgressOverride(10));
    expect(progress()).toBe(10);
    act(() => useUIStore.getState().setDebugCycleProgressOverride(null));
    expect(progress()).toBeCloseTo(DAY_PHASE_PROGRESS.dawn, 6);
  });
});

describe("the day a Bane falls on the viewer's Aspect", () => {
  it("is baned while the viewer's realm is under a Bane at the day's time", () => {
    frontierDay(1);
    day.realm = { game_id: 1, entity_id: 7n };
    day.baned.mockReturnValue(true);
    render();
    expect(day.baned).toHaveBeenCalledWith(EMPTY_GAME, 1, 7n, day.now);
    expect(useUIStore.getState().dayBaned).toBe(true);
  });

  it("is not baned for a viewer with no realm, whatever the bane facts", () => {
    frontierDay(1);
    day.baned.mockReturnValue(true);
    render();
    expect(day.baned).not.toHaveBeenCalled();
    expect(useUIStore.getState().dayBaned).toBe(false);
  });
});

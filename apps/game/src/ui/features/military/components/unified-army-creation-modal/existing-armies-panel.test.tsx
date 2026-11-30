import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configManager, setBlockTimestampSource, setChainProvenTimestampSource } from "@bibliothecadao/eternum";
import { TickIds, type Troops } from "@bibliothecadao/types";
import { useChainTimeStore } from "@/hooks/store/use-chain-time-store";
import { resolveMovementStamina } from "@/lib/army-stamina/movement-affordability";
import { BlockTimestampPoller } from "@/ui/shared/components/block-timestamp-poller";
import { takeArmySelectRequest } from "@/three/scenes/worldmap-army-select-request";
import { LeftView } from "@/types";
import { HudModalLayer } from "@/ui/design-system/kit/hud-elements";
import { ARMY_MANAGEMENT, CANCEL } from "@/ui/design-system/kit/words";
import { ExistingArmiesPanel } from "./existing-armies-panel";

const fixture = vi.hoisted(() => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] });
  return { troops: null as Troops | null, mode: "blitz" };
});
vi.mock("@/hooks/helpers/use-armies", () => ({
  useExplorersByStructure: () => [{ entityId: 9, isMine: true, troops: fixture.troops, position: { x: 0, y: 0 } }],
}));
const setLeftNavigationView = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/store/use-ui-store", () => ({
  useUIStore: (select: (state: object) => unknown) =>
    select({ bumpMilitaryMapVersion: () => {}, selectOnMap: () => {}, setLeftNavigationView }),
}));
vi.mock("@/hooks/context/game-context", () => ({
  useGame: () => ({
    setup: {
      store: { require: (model: string) => (model === "SliceRules" ? { day_unit_seconds: 60 } : { oaths: 0 }) },
    },
  }),
}));
const deleteExplorerArmy = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/sync/active-game-client", () => ({
  requireActiveGameClient: () => ({ actions: { deleteExplorerArmy } }),
}));
vi.mock("@/config/game-modes/use-game-mode-config", () => ({ useGameModeConfig: () => ({ id: fixture.mode }) }));
vi.mock("@/ui/design-system/molecules/resource-icon", () => ({ ResourceIcon: () => null }));

// An explore costs 20 stamina: a segment of the army's bar.
beforeEach(() => {
  vi.spyOn(configManager, "getExploreStaminaCost").mockReturnValue(20);
  vi.spyOn(configManager, "isFrontier").mockReturnValue(false);
});

afterEach(() => {
  setBlockTimestampSource(null);
  setChainProvenTimestampSource(null);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("keeps the visible army bar and movement gate fixed until the chain-proven floor advances", () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.spyOn(configManager, "getTick").mockImplementation((id) => (id === TickIds.Default ? 1 : 60));
  vi.spyOn(configManager, "getTroopStaminaRules").mockReturnValue({
    stamina_gain_per_tick: 30,
    stamina_initial: 35,
    stamina_knight_max: 120,
    stamina_paladin_max: 140,
    stamina_archer_max: 100,
  } as never);
  const troops: Troops = {
    category: "Knight",
    tier: "T1",
    count: 10n,
    battle_cooldown_end: 0,
    stamina: { amount: 10n, settled_at: 101, remainder: 0 },
    boosts: {
      incr_damage_dealt_percent_num: 0,
      incr_damage_dealt_end_at: 0,
      decr_damage_gotten_percent_num: 0,
      decr_damage_gotten_end_at: 0,
      incr_stamina_regen_percent_num: 0,
      incr_stamina_regen_seconds_left: 0,
      incr_explore_reward_percent_num: 0,
      incr_explore_reward_end_at: 0,
    },
  };
  fixture.troops = troops;
  useChainTimeStore.getState().anchor({ timestamp: 101_000 });
  setBlockTimestampSource(() => useChainTimeStore.getState().getNowSeconds());
  setChainProvenTimestampSource(() => useChainTimeStore.getState().executionFloorMs! / 1_000);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const canMove = () =>
    resolveMovementStamina({
      liveTroops: troops,
      actionPath: [{ staminaCost: 11 }],
      timestamp: useChainTimeStore.getState().executionFloorMs! / 1_000,
    }).canAfford;
  try {
    act(() =>
      root.render(
        <>
          <BlockTimestampPoller />
          <ExistingArmiesPanel structureId={7} />
        </>,
      ),
    );
    expect(host.querySelector('[title="Stamina 10/120"]')).not.toBeNull();
    act(() => vi.advanceTimersByTime(1_000));
    expect(host.querySelector('[title="Stamina 10/120"]')).not.toBeNull();
    act(() => vi.advanceTimersByTime(1_000));
    expect(host.querySelector('[title="Stamina 10/120"]')).not.toBeNull();
    act(() => useChainTimeStore.getState().setHeartbeat({ timestamp: 103_000, preconfirmed: true }));
    expect(host.querySelector('[title="Stamina 10/120"]')).not.toBeNull();
    expect(canMove()).toBe(false);
    act(() => useChainTimeStore.getState().setHeartbeat({ timestamp: 103_000 }));
    expect(host.querySelector('[title="Stamina 11/120"]')).not.toBeNull();
    expect(canMove()).toBe(true);
    expect(troops.stamina.amount).toBe(10n);
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});

describe("disbanding an army", () => {
  const mount = (mode: string) => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    fixture.mode = mode;
    fixture.troops = null;
    deleteExplorerArmy.mockClear();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() =>
      root.render(
        <HudModalLayer>
          <ExistingArmiesPanel structureId={7} />
        </HudModalLayer>,
      ),
    );
    return { host, root };
  };

  it("acts at once in Blitz, where no verb asks twice", async () => {
    const { host, root } = mount("blitz");
    await act(async () =>
      host.querySelector<HTMLButtonElement>(`button[aria-label="${ARMY_MANAGEMENT.deleteArmy}"]`)!.click(),
    );
    expect(deleteExplorerArmy).toHaveBeenCalledWith({ structureId: 7, explorerId: 9 });
    expect(host.querySelector('[role="alertdialog"]')).toBeNull();
    act(() => root.unmount());
    host.remove();
  });

  it("asks first in Frontier, where a disbanded army is lost for good", async () => {
    const { host, root } = mount("frontier");
    await act(async () =>
      host.querySelector<HTMLButtonElement>(`button[aria-label="${ARMY_MANAGEMENT.deleteArmy}"]`)!.click(),
    );
    expect(deleteExplorerArmy).not.toHaveBeenCalled();
    const dialog = host.querySelector('[role="alertdialog"]')!;
    expect(dialog.getAttribute("aria-label")).toBe(ARMY_MANAGEMENT.confirmDelete);
    expect(document.activeElement).toBe(dialog.querySelector("button:first-child"));
    expect(document.activeElement?.textContent).toBe(CANCEL);
    const verb = [...dialog.querySelectorAll("button")].find(
      (button) => button.textContent === ARMY_MANAGEMENT.remove,
    )!;
    await act(async () => verb.click());
    expect(deleteExplorerArmy).toHaveBeenCalledWith({ structureId: 7, explorerId: 9 });
    act(() => root.unmount());
    host.remove();
  });
});

it("closes the sheet and asks the map to frame and select the army, as Next up's Select the army does", () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.history.replaceState({}, "", "/g/0xa1/1/map");
  fixture.troops = null;
  takeArmySelectRequest();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    act(() => root.render(<ExistingArmiesPanel structureId={7} />));
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Navigate to army"]')!.click());
    expect(setLeftNavigationView).toHaveBeenCalledWith(LeftView.None);
    expect(takeArmySelectRequest()).toEqual({ entityId: 9, forSite: null });
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});

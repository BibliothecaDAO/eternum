import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onChainClock } from "@/testing/chain-clock";

const command = vi.hoisted(() => vi.fn());
vi.mock("@/audio/unit-command-audio", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/audio/unit-command-audio")>()),
  playUnitCommandSound: command,
}));
/** The outcome of the action the card sent, settled by each test: applied unless it says otherwise. */
const waitForAction = vi.fn();
vi.mock("@/sync/active-game-client", async (original) => ({
  ...(await original<typeof import("@/sync/active-game-client")>()),
  requireActiveGameClient: () => ({ waitForAction }),
}));

import { GameProvider } from "@/hooks/context/game-context";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { acceptGameSyncStoryEvent, resetGameSyncStoryEvents } from "@/hooks/store/use-story-events-store";
import { inFlight, sendOnce } from "@/hooks/store/use-actions-in-flight";
import { useBlockTimestampStore } from "@/hooks/store/use-block-timestamp-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { ActionPaths, ActionType, setBlockTimestampSource, setEntityNameLocalStorage } from "@bibliothecadao/eternum";
import { type GameClientSetup } from "@bibliothecadao/eternum/game-client";
import type { TileSpatialRenderable } from "@bibliothecadao/eternum/game-sync";
import { BEASTS, ResourcesIds, sharedWords, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import type { ComponentProps } from "react";
import { MemoryRouter } from "react-router-dom";
import { letGoOfClearedSite, letGoOfLostSelection } from "@/three/scenes/worldmap-lost-selection";
import { useArmyPanelOpens } from "../army/army-opens";
import { useOnePanel, useOrderSettledReturnsToTheArmy } from "../hud/one-panel";
import { campBeside, placeSite, relicEffectFact, SITE, SITE_TILE } from "./site-fixture";
import { TileCard } from "./tile-card";
import { areFightFiguresHeld, useFightHoldStore } from "@/three/combat/fight-hold";
import { useFoeBlockStore } from "@/three/map-plates/foe-block";
import { buttonSeen, DrawnSheet, seenText } from "@/testing/frontier/drawn-sheet";
import { useMarkFrameOpen } from "@/ui/design-system/kit/open-frames";
import { words } from "@/ui/design-system/kit/words";

beforeEach(() => onChainClock(350));

const CHAIN_REASON = "stamina 4 < 20";

const APPLIED = { hash: "0x1", block: 9, status: "SUCCEEDED" };

const mountedCards = new Set<() => void>();

beforeEach(() => {
  waitForAction.mockReset();
  waitForAction.mockResolvedValue(APPLIED);
});

afterEach(() => {
  for (const unmount of mountedCards) unmount();
  useFightHoldStore.setState({ presses: [] });
  useFoeBlockStore.getState().fight(null);
  resetGameSyncStoryEvents();
  setBlockTimestampSource(null);
  useUIStore.getState().selectOnMap(null);
  useUIStore.getState().updateEntityActionActionPaths(new Map());
});

const whole = (troops: number) => String(BigInt(troops) * RESOURCE_PRECISION_BIGINT);
let battles = 0;
/** The battle an attack fought, reaching the client with the action's facts: both sides before and after. */
const battleArrives = (army: [number, number], guard: [number, number], defenderId: number = SITE) =>
  acceptGameSyncStoryEvent(
    {
      model: "BattleEvent",
      key: `0xbattle${battles}`,
      value: {
        game_id: "0x1",
        attacker_id: 201,
        defender_id: defenderId,
        attacker: { before: whole(army[0]), after: whole(army[1]) },
        defender: { before: whole(guard[0]), after: whole(guard[1]) },
        timestamp: 350,
        event_position: { block_number: 9, transaction_hash: "0x1", transaction_index: 0, event_index: battles++ },
      },
    },
    { chainId: "0x1", worldAddress: "0xabc", gameId: 1 },
  );

/** Whether the map's selection is an army acting on the fixture's camp, which opens the camp's card. */
const actsOnTheSite = (selection: ReturnType<typeof useUIStore.getState>["mapSelection"]) =>
  selection?.kind === "army" &&
  typeof selection.tile === "object" &&
  selection.tile?.col === SITE_TILE.col &&
  selection.tile.row === SITE_TILE.row;

const InTheHud = ({
  desktop,
  realm,
  ...card
}: { desktop: boolean; realm: Parameters<typeof useArmyPanelOpens>[0] } & ComponentProps<typeof TileCard>) => {
  const onTheSite = useUIStore((state) => actsOnTheSite(state.mapSelection));
  const { surface, openSurface, showsCard } = useOnePanel(onTheSite ? "target" : null, !desktop);
  const { returnTo } = useArmyPanelOpens(realm, () => openSurface("army"));
  useOrderSettledReturnsToTheArmy(onTheSite ? "target" : null, returnTo);
  return (
    <>
      <button type="button" onClick={() => openSurface("menu")}>
        Menu
      </button>
      {surface === "menu" && <section aria-label="Menu page" />}
      {showsCard && <TileCard {...card} />}
      {surface === "army" && <section aria-label={words.hud.armyDetails} />}
    </>
  );
};

/**
 * The card over the fixture's camp, its army beside it or moved away to stand out of reach: alone, or inside a
 * desktop's or a phone's HUD.
 */
const renderCard = (army: "beside" | "far", hud?: "desktop" | "phone") => {
  const { store, site, structure } = campBeside();
  placeSite(store);
  const standsAt = { game_id: 1, alt: false, col: 60, row: 2, entity_id: 201, category: 15, is_structure: false };
  if (army === "far")
    store.applyFacts([
      { model: "TileOccupancy", key: "0x75", value: null },
      { model: "TileOccupancy", key: "0x77", value: standsAt },
    ] as never);
  useAccountStore.setState({ account: { address: "0x111" } as never });
  const attack = vi.fn(() => Promise.resolve({ transaction_hash: "0x1" }));
  const tile = { hexCoords: SITE_TILE, biome: 11, occupierId: SITE } as unknown as TileSpatialRenderable;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const unmount = () => {
    if (!mountedCards.delete(unmount)) return;
    act(() => root.unmount());
    host.remove();
  };
  mountedCards.add(unmount);
  act(() =>
    root.render(
      <GameProvider
        value={{ store, systemCalls: { attack_explorer_vs_guard: attack } } as unknown as GameClientSetup}
        account={{ address: "0x111" } as never}
      >
        <DrawnSheet />
        {hud ? (
          <MemoryRouter>
            <InTheHud
              desktop={hud === "desktop"}
              realm={store.require("Structure", { game_id: 1, entity_id: 7 })}
              selected={{ kind: "site", site, structure, tile }}
              onClose={() => {}}
            />
          </MemoryRouter>
        ) : (
          <TileCard selected={{ kind: "site", site, structure, tile }} onClose={() => {}} />
        )}
      </GameProvider>,
    ),
  );
  const button = (word: string) => buttonSeen(host, word);
  return { host, store, attack, button, unmount };
};

/** Each side of the fight as the card reads it aloud: its troops now, and what this attack leaves it. */
const fightSides = (host: HTMLElement) =>
  [...host.querySelectorAll("[data-fight-side]")]
    .map((side) => side.getAttribute("aria-label"))
    .filter((l) => l?.includes("→"));
const toldLine = (host: HTMLElement) => host.querySelector('[role="status"]')?.textContent;
const prediction = (host: HTMLElement) => host.querySelector("[data-fight-outcome]")?.textContent;
/** The fixture army's attack on the camp from beside it: what the card shows near or far. */
const FORECAST = ["Army 1,498 → 1,131, −367 · 24% lost", `${BEASTS.golem.name} 1,100 → 601, −499 · 45% lost`];

describe("the tile card", () => {
  it("titles the site by its map name over its kind, names the guard, offers no Attack until an army is chosen, then attacks with the same tap", async () => {
    const { host, store, attack, button, unmount } = renderCard("beside");
    try {
      const card = host.querySelector(`section[aria-label="${BEASTS.golem.name}"]`);
      expect(card).not.toBeNull();
      expect(seenText(card!.querySelector("[data-site-head]")!)).toBe(`1,100+825`);
      expect(host.querySelector(`[data-site-head] [aria-label="${BEASTS.golem.name} 1,100"]`)).not.toBeNull();
      expect(button("Attack")).toBeUndefined();

      act(() => useUIStore.getState().selectOnMap({ kind: "army", entityId: 201, tile: null }));
      expect(host.querySelector("[data-site-head]")).toBeNull();
      expect(prediction(host)).toEqual(words.opening.winsIn(3));
      expect(host.querySelector("[data-kit-sheet]")?.getAttribute("aria-description")).toBe(words.fight.forecast);
      expect(
        [...host.querySelectorAll('[data-fight-side] [role="meter"]')].map((meter) => [
          meter.getAttribute("aria-valuenow"),
          meter.getAttribute("aria-valuemax"),
        ]),
      ).toEqual([
        ["1131", "1498"],
        ["601", "1100"],
      ]);
      expect(fightSides(host)).toEqual(FORECAST);
      expect(button("Attack")?.disabled).toBe(false);
      await act(async () => button("Attack")!.click());
      expect(attack).toHaveBeenCalledWith(expect.objectContaining({ explorer_id: 201, structure_id: SITE }));
      const acting = store.get("ExplorerTroops", { game_id: 1, explorer_id: 201 });
      expect(command).toHaveBeenLastCalledWith("attack", acting!.troops.category);
    } finally {
      unmount();
    }
  });

  it.each(["Enter", "the key"])("readies the fight on the map for one attack sent by %s twice", async (way) => {
    let answer: (outcome: unknown) => void = () => {};
    waitForAction.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { attack, button } = renderCard("beside");
    act(() => useUIStore.getState().selectOnMap({ kind: "army", entityId: 201, tile: null }));
    const key = button("Attack")!;
    const press = () =>
      way === "Enter"
        ? window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }))
        : key.click();
    await act(async () => {
      press();
      press();
    });
    expect(attack).toHaveBeenCalledTimes(1);
    expect(useFoeBlockStore.getState().foughtId).toBe(SITE);
    expect(useFightHoldStore.getState().presses.map(({ fighter }) => fighter)).toEqual(["201", `${SITE}`]);
    await act(async () => answer(APPLIED));
  });

  it("lets both fighters' figures go when the game refuses the attack", async () => {
    waitForAction.mockResolvedValue({ ...APPLIED, status: "REJECTED", revertReason: CHAIN_REASON });
    const { attack, button } = renderCard("beside");
    act(() => useUIStore.getState().selectOnMap({ kind: "army", entityId: 201, tile: null }));
    await act(async () => button("Attack")!.click());
    expect(attack).toHaveBeenCalledTimes(1);
    expect([201, SITE].map(areFightFiguresHeld)).toEqual([false, false]);
  });

  it("asks a player for an army, and shows a watcher the guard on no side's colour and asks for none", () => {
    const sideOn = ({ host }: ReturnType<typeof renderCard>) =>
      host.querySelector("[data-guard-token]")?.getAttribute("data-side");
    const playing = renderCard("beside");
    expect(sideOn(playing)).toBe("foe");
    expect(playing.host.textContent).toContain(words.fight.pickArmy);
    playing.unmount();
    useUIStore.setState({ isSpectating: true });
    const watching = renderCard("beside");
    try {
      expect(watching.host.querySelector("[data-site-head]")).not.toBeNull();
      expect(watching.host.textContent).not.toContain(words.fight.pickArmy);
      expect(sideOn(watching)).toBe("none");
    } finally {
      watching.unmount();
      useUIStore.setState({ isSpectating: false });
    }
  });

  it("titles the site by the name its holder gave it, as its plate, its lists and its stories do", () => {
    setEntityNameLocalStorage(SITE, "North Watch");
    const { host, unmount } = renderCard("beside");
    try {
      const card = host.querySelector('section[aria-label="North Watch"]')!;
      expect(card).not.toBeNull();
      expect(seenText(card).match(/North Watch/g)).toHaveLength(1);
      expect(seenText(card.querySelector("[data-site-head]")!)).toBe(`1,100${BEASTS.golem.name}+825`);
      expect(seenText(card).match(new RegExp(BEASTS.golem.name, "g"))).toHaveLength(1);
      expect(seenText(card)).not.toMatch(/\bcamp\b/i);
    } finally {
      unmount();
      localStorage.removeItem(`entity-name-${SITE}`);
    }
  });

  it("offers Move by the order that leads beside the site, never by a tile another army of the player holds", () => {
    const { host, button, unmount } = renderCard("far");
    const path = (col: number, row: number, actionType: ActionType) => [
      { hex: { col: 60, row: 2 }, actionType: ActionType.Move },
      { hex: { col, row }, actionType },
    ];
    act(() => {
      useUIStore.getState().selectOnMap({ kind: "army", entityId: 201, tile: null });
      useUIStore.getState().updateEntityActionActionPaths(
        new Map([
          [ActionPaths.posKey({ col: 41, row: 2 }), path(41, 2, ActionType.Help)],
          [ActionPaths.posKey({ col: 39, row: 2 }), path(39, 2, ActionType.Explore)],
        ]),
      );
    });
    expect(button("Move")?.disabled).toBe(false);
    expect(button("Attack")).toBeUndefined();
    expect(host.querySelector('[role="status"]')?.textContent).toBe(words.tooFarFrom(BEASTS.golem.name));
    expect(fightSides(host)).toEqual(FORECAST);
    unmount();
  });

  it("forecasts the fight for an army out of reach with no order leading beside it, Attack held back as too far", () => {
    const beside = renderCard("beside");
    act(() => useUIStore.getState().selectOnMap({ kind: "army", entityId: 201, tile: null }));
    expect(prediction(beside.host)).toEqual(words.opening.winsIn(3));
    beside.unmount();

    const { host, button, unmount } = renderCard("far");
    act(() => useUIStore.getState().selectOnMap({ kind: "army", entityId: 201, tile: null }));
    // Owner, 31 October 2026: "I should still have the projection even if I'm too far I think". The attack its army
    // would send from beside the site, and its headline; only Attack waits for the army to get there.
    expect(fightSides(host)).toEqual(FORECAST);
    expect(host.querySelector("[data-fight-outcome]")?.textContent).toContain(words.opening.winsIn(3));
    expect(host.querySelector("[data-fight-reward]")?.textContent).toBe("+825");
    expect(button("Attack")?.disabled).toBe(true);
    expect(button("Move")).toBeUndefined();
    expect(host.querySelector('[role="status"]')?.textContent).toBe(words.tooFarFrom(BEASTS.golem.name));
    unmount();
  });
});

describe("an attack in flight on the tile card", () => {
  /** An attack whose outcome the test settles when it chooses. */
  const attackInFlight = () => {
    let settle: (outcome: unknown) => void = () => {};
    waitForAction.mockReturnValue(new Promise((resolve) => (settle = resolve)));
    const card = renderCard("beside");
    act(() => useUIStore.getState().selectOnMap({ kind: "army", entityId: 201, tile: null }));
    return { ...card, settle: (outcome: unknown) => act(async () => settle(outcome)) };
  };

  it("sends one attack for repeat presses and takes the key away until the action's own outcome arrives", async () => {
    const { attack, button, settle, unmount } = attackInFlight();
    await act(async () => {
      const key = button("Attack")!;
      key.click();
      key.click();
    });
    expect(attack).toHaveBeenCalledOnce();
    expect(button("Attack")).toBeUndefined();
    expect(inFlight("army", 201)).toEqual({ order: "attack", target: SITE });
    // The send returned long ago; only the outcome ends the wait.
    await act(async () => {});
    expect(button("Attack")).toBeUndefined();
    await settle(APPLIED);
    expect(inFlight("army", 201)).toBeUndefined();
    expect(button("Attack")?.disabled).toBe(false);
    unmount();
  });

  it("keeps the key away when the sheet is closed and opened again before the outcome", async () => {
    const first = attackInFlight();
    await act(async () => first.button("Attack")!.click());
    first.unmount();
    const again = renderCard("beside");
    expect(again.button("Attack")).toBeUndefined();
    await first.settle(APPLIED);
    expect(again.button("Attack")?.disabled).toBe(false);
    again.unmount();
  });

  it("says in one line why a refused attack did not happen, and frees the army", async () => {
    const { host, button, settle, unmount } = attackInFlight();
    await act(async () => button("Attack")!.click());
    await settle({ hash: "0x1", block: 9, status: "REJECTED", revertReason: CHAIN_REASON });
    expect(toldLine(host)).toBe(sharedWords.revert.refused);
    expect(inFlight("army", 201)).toBeUndefined();
    expect(button("Attack")?.disabled).toBe(false);
    // The next attack takes the line away.
    let apply: (outcome: unknown) => void = () => {};
    waitForAction.mockReturnValue(new Promise((resolve) => (apply = resolve)));
    await act(async () => button("Attack")!.click());
    expect(button("Attack")).toBeUndefined();
    expect(toldLine(host)).toBeUndefined();
    await act(async () => apply(APPLIED));
    unmount();
  });

  it("says the same when the attack could not be sent at all", async () => {
    const { host, attack, button, unmount } = attackInFlight();
    attack.mockRejectedValueOnce(new Error("The shard refused the request"));
    await act(async () => button("Attack")!.click());
    expect(toldLine(host)).toBe("The shard refused the request");
    expect(button("Attack")?.disabled).toBe(false);
    unmount();
  });

  it("holds Attack back while another order of the same army is still on its way", async () => {
    const { button, settle, unmount } = attackInFlight();
    let moved: Promise<string | null> = Promise.resolve(null);
    act(
      () => void (moved = sendOnce("army", 201, { order: "move" }, () => Promise.resolve({ transaction_hash: "0x2" }))),
    );
    expect(button("Attack")).toBeUndefined();
    await settle(APPLIED);
    expect(await moved).toBe("0x2");
    expect(button("Attack")?.disabled).toBe(false);
    unmount();
  });
});

describe("after the player's attack, which the map tells: the army stays picked and no window opens", () => {
  const gone = (model: string, key: string) => ({ model, key, value: null });
  const ARMY_GONE = [gone("ExplorerTroops", "0x74"), gone("TileOccupancy", "0x75")];
  /** The army's selection, acting on the site's tile, as the site's card is opened for it. */
  const ON_THE_SITE = { kind: "army", entityId: 201, tile: SITE_TILE } as const;
  const selection = () => useUIStore.getState().mapSelection;
  const BACK_ON_ITS_TILE = { kind: "army", entityId: 201, tile: "own" } as const;
  const noResult = (host: HTMLElement) => expect(host.textContent).not.toMatch(/Victory|Army lost/);
  const armyPanel = (host: HTMLElement) => host.querySelector(`[aria-label="${words.hud.armyDetails}"]`);
  const forecastSheet = (host: HTMLElement) => host.querySelector("[data-fight-side]");
  const clears = () => battleArrives([1_498, 1_318], [1_100, 0]);

  /**
   * In a HUD, the army selected on the map, then the camp's card opened for it; an attack sent from the card, then
   * `meanwhile` (what the player does while it is on its way), `lands` (what the action did) and its outcome, applied.
   */
  const attackThatLands = async (
    lands: (store: ReturnType<typeof renderCard>["store"]) => void,
    { hud = "desktop", meanwhile = () => {} }: { hud?: "desktop" | "phone"; meanwhile?: () => void } = {},
  ) => {
    let apply: (outcome: unknown) => void = () => {};
    waitForAction.mockReturnValue(new Promise((resolve) => (apply = resolve)));
    const card = renderCard("beside", hud);
    act(() => useUIStore.getState().selectOnMap({ kind: "army", entityId: 201, tile: "own" }));
    expect(armyPanel(card.host)).toBeNull();
    act(() => useUIStore.getState().selectOnMap(ON_THE_SITE));
    expect(forecastSheet(card.host)).not.toBeNull();
    await act(async () => card.button("Attack")!.click());
    act(meanwhile);
    act(() => lands(card.store));
    await act(async () => apply(APPLIED));
    return card;
  };

  const HUDS = ["desktop", "phone"] as const;

  it.each(HUDS)("gives a %s back its army when the guard holds, no card or window over the map", async (hud) => {
    const { host, unmount } = await attackThatLands(() => battleArrives([1_498, 1_400], [1_100, 600]), { hud });
    expect(selection()).toEqual(BACK_ON_ITS_TILE);
    expect(armyPanel(host)).toBeNull();
    expect(forecastSheet(host)).toBeNull();
    noResult(host);
    unmount();
  });

  it("stands no Attack while a sheet is open, answers no Enter for it, and stands it again once the sheet closes", () => {
    const { host, attack, button, unmount } = renderCard("beside", "desktop");
    act(() => useUIStore.getState().selectOnMap(ON_THE_SITE));
    expect(button("Attack")).toBeDefined();
    const sheet = createRoot(document.createElement("div"));
    const OpenSheet = () => {
      useMarkFrameOpen("Season");
      return null;
    };
    act(() => sheet.render(<OpenSheet />));
    expect(forecastSheet(host)).toBeNull();
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
    expect(attack).not.toHaveBeenCalled();
    act(() => sheet.unmount());
    expect(button("Attack")).toBeDefined();
    unmount();
  });

  it("gives a desktop back its army when the game refused the attack", async () => {
    waitForAction.mockResolvedValue({ hash: "0x1", block: 9, status: "REVERTED", revertReason: "Army is resting" });
    const card = renderCard("beside", "desktop");
    act(() => useUIStore.getState().selectOnMap(BACK_ON_ITS_TILE));
    act(() => useUIStore.getState().selectOnMap(ON_THE_SITE));
    await act(async () => card.button("Attack")!.click());
    expect(selection()).toEqual(BACK_ON_ITS_TILE);
    expect(armyPanel(card.host)).toBeNull();
    expect(forecastSheet(card.host)).toBeNull();
    card.unmount();
  });

  it.each(HUDS)("gives a %s back its army after a clear, no card or window over the map", async (hud) => {
    const { host, unmount } = await attackThatLands(clears, { hud });
    expect(selection()).toEqual(BACK_ON_ITS_TILE);
    expect(armyPanel(host)).toBeNull();
    expect(forecastSheet(host)).toBeNull();
    noResult(host);
    unmount();
  });

  /**
   * A won clear as a live game delivers it (playtest 10-31, Runetear beasts): the site's guard and structure gone, and
   * its payout's story, applied with the facts before the outcome settles, taking the site's card away
   * (worldmap's onSitePayout).
   */
  const clearsAndTheSiteGoes = (store: ReturnType<typeof renderCard>["store"]) => {
    clears();
    store.applyFacts([gone("Guard", "0x73"), gone("Structure", "0x71")] as never);
    expect(letGoOfClearedSite({ x: SITE_TILE.col, y: SITE_TILE.row })).toBe(true);
    expect(selection()).toEqual({ kind: "army", entityId: 201, tile: null });
  };

  it.each(HUDS)("gives a %s back its army after a clear whose site the map took away with its card", async (hud) => {
    const { host, unmount } = await attackThatLands(clearsAndTheSiteGoes, { hud });
    expect(selection()).toEqual(BACK_ON_ITS_TILE);
    expect(armyPanel(host)).toBeNull();
    expect(forecastSheet(host)).toBeNull();
    unmount();
  });

  it("keeps the player's newer choice when they pick another army after the map took the cleared site away", async () => {
    const other = { kind: "army", entityId: 202, tile: "own" } as const;
    const { host, unmount } = await attackThatLands((store) => {
      clearsAndTheSiteGoes(store);
      useUIStore.getState().selectOnMap(other);
    });
    expect(selection()).toEqual(other);
    expect(armyPanel(host)).toBeNull();
    unmount();
  });

  it("keeps the player's newer choice when the clear lands after they let go of the army", async () => {
    const { host, unmount } = await attackThatLands(clears, {
      meanwhile: () => useUIStore.getState().selectOnMap(null),
    });
    expect(selection()).toBeNull();
    expect(armyPanel(host)).toBeNull();
    unmount();
  });

  it("keeps the player's newer choice when the clear lands after they picked another army", async () => {
    const other = { kind: "army", entityId: 202, tile: "own" } as const;
    const { host, unmount } = await attackThatLands(clears, {
      meanwhile: () => useUIStore.getState().selectOnMap(other),
    });
    expect(selection()).toEqual(other);
    expect(armyPanel(host)).toBeNull();
    unmount();
  });

  it("keeps the player's newer choice when the clear lands after they picked another tile for the army", async () => {
    const elsewhere = { kind: "army", entityId: 201, tile: { col: SITE_TILE.col + 2, row: SITE_TILE.row } } as const;
    const { unmount } = await attackThatLands(clears, {
      meanwhile: () => useUIStore.getState().selectOnMap(elsewhere),
    });
    expect(selection()).toEqual(elsewhere);
    unmount();
  });

  it("hands it back on a clear whose battle record has not reached the screen, the site standing cleared", async () => {
    const { host, unmount } = await attackThatLands((store) =>
      store.applyFacts([
        {
          model: "ExpeditionSite",
          key: "0x72",
          value: {
            ...store.require("ExpeditionSite", { game_id: 1, entity_id: SITE }),
            clear: { explorer_id: 201, home_id: 7, reward: null },
          },
        },
      ] as never),
    );
    expect(selection()).toEqual(BACK_ON_ITS_TILE);
    expect(armyPanel(host)).toBeNull();
    unmount();
  });

  const armyFalls = (store: ReturnType<typeof renderCard>["store"]) => {
    battleArrives([1_498, 0], [1_100, 1_028]);
    store.applyFacts(ARMY_GONE as never);
  };

  /** The map's own clearing of the selection, as its clearEntitySelection deselects. */
  const mapClears = () => useUIStore.getState().deselectEntity();
  /** The army's deletion, then the map's own cleanup of its selection (worldmap's letGoOfLostSelection), before settling. */
  const armyFallsAndTheMapLetsGo = (store: ReturnType<typeof renderCard>["store"]) => {
    armyFalls(store);
    expect(letGoOfLostSelection(store, mapClears)).toBe(true);
    expect(selection()).toBeNull();
  };

  it.each(["desktop", "phone"] as const)(
    "opens nothing on a %s once a lost army's map lets go: no card of the target, no panel of a gone army",
    async (hud) => {
      const { host, unmount } = await attackThatLands(armyFallsAndTheMapLetsGo, { hud });
      expect(forecastSheet(host)).toBeNull();
      expect(armyPanel(host)).toBeNull();
      expect(document.querySelector("[data-kit-sheet]")).toBeNull();
      unmount();
    },
  );

  it.each(["desktop", "phone"] as const)(
    "keeps a %s player's newer choice when they open Menu after the map let go of the lost army: Menu stays",
    async (hud) => {
      const menuPage = () => document.querySelector('[aria-label="Menu page"]');
      const { unmount } = await attackThatLands(
        (store) => {
          armyFallsAndTheMapLetsGo(store);
          [...document.querySelectorAll("button")].find((button) => button.textContent === "Menu")!.click();
        },
        { hud },
      );
      expect(menuPage()).not.toBeNull();
      unmount();
    },
  );

  it("keeps the player's choice when they let go before the army fell and the map cleaned up", async () => {
    const { unmount } = await attackThatLands(
      (store) => {
        armyFalls(store);
        // Nothing is selected any more: the map's cleanup has nothing to let go of, and says nothing.
        expect(letGoOfLostSelection(store, mapClears)).toBe(false);
      },
      { meanwhile: () => useUIStore.getState().selectOnMap(null) },
    );
    expect(selection()).toBeNull();
    unmount();
  });

  it("keeps the player's newer choice when the army falls after they picked another army", async () => {
    const other = { kind: "army", entityId: 202, tile: "own" } as const;
    const { unmount } = await attackThatLands(armyFalls, { meanwhile: () => useUIStore.getState().selectOnMap(other) });
    expect(selection()).toEqual(other);
    unmount();
  });

  it("changes nothing for an attack the game refused, whatever happens to either side afterwards", async () => {
    waitForAction.mockResolvedValue({ hash: "0x1", block: 9, status: "REVERTED", revertReason: "Army is resting" });
    const { host, store, button, unmount } = renderCard("beside");
    act(() => useUIStore.getState().selectOnMap(ON_THE_SITE));
    await act(async () => button("Attack")!.click());
    expect(toldLine(host)).toBe(sharedWords.revert.refused);
    act(() => store.applyFacts([...ARMY_GONE, gone("Guard", "0x73")] as never));
    expect(selection()).toEqual(ON_THE_SITE);
    noResult(host);
    unmount();
  });
});

it("refreshes the open forecast when only an army relic effect arrives", () => {
  const { host, store, unmount } = renderCard("beside");
  try {
    act(() => useUIStore.getState().selectOnMap({ kind: "army", entityId: 201, tile: null }));
    expect(fightSides(host)).toEqual(FORECAST);
    act(() => store.applyFacts([relicEffectFact("Blade"), relicEffectFact("Ward")]));
    expect(fightSides(host)).toEqual([
      "Army 1,498 → 1,150, −348 · 23% lost",
      `${BEASTS.golem.name} 1,100 → 551, −549 · 50% lost`,
    ]);
  } finally {
    unmount();
  }
});

it("takes what the realm's production fills out of a camp's pay as the clock runs, no army picked and no fact changing", () => {
  const { host, store, unmount } = renderCard("beside");
  const labor = { game_id: 1, entity_id: 7, resource_type: ResourcesIds.Labor };
  const limit = BigInt(store.require("BoardRules", { game_id: 1 }).settlement_resource_cap);
  const runTo = (timestamp: number) =>
    act(() => {
      onChainClock(timestamp);
      store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp });
      useBlockTimestampStore.getState().tick();
    });
  try {
    runTo(350);
    act(() =>
      store.applyFacts([
        {
          model: "ResourceBalance",
          key: store.wireKeyOf("ResourceBalance", labor) ?? "0x7a1",
          value: { ...labor, balance: String((limit - 700n) * RESOURCE_PRECISION_BIGINT) },
        },
        {
          model: "ResourceProduction",
          key: store.wireKeyOf("ResourceProduction", labor) ?? "0x7a2",
          value: {
            ...labor,
            building_count: 1,
            production_rate: whole(10),
            output_amount_left: whole(100_000),
            last_settled_at: 350,
            remainder: 0,
          },
        },
      ] as never),
    );
    expect(host.textContent).toContain("+700");
    runTo(360);
    expect(host.textContent).toContain("+600");
  } finally {
    unmount();
  }
});

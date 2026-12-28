// @vitest-environment jsdom
// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { loadOpening, skipTutorial } from "../opening/opening-store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sellingFragments } from "../../../../testing/frontier/fragments-fixture";
import { openMatchPage, sizeMatchPage } from "@/testing/match-page";
import { words } from "@/ui/design-system/kit/words";
import { afterFrameIsDrawn } from "@/utils/frame-or-timeout";

// The real Frontier HUD on the lab's game with an army out (the lab's frontier-army view); only the network and the
// identity stand in.
vi.mock("@/hooks/context/identity-session", async (original) => ({
  ...(await original<typeof import("@/hooks/context/identity-session")>()),
  useIdentitySession: () => ({ status: "signed-out", session: null }),
}));

const { ActionPaths, ActionType } = await import("@bibliothecadao/eternum");
const { ORDER_REQUEST_EVENT, readOrderRequest } = await import("@/three/scenes/worldmap-order-request");
const { tellArmyPickedOnMap } = await import("@/three/scenes/worldmap-army-pick");
const { takeArmySelectRequest } = await import("@/three/scenes/worldmap-army-select-request");
const { NativeFactStore } = await import("@bibliothecadao/eternum/game-client");
const { useUIStore } = await import("@/hooks/store/use-ui-store");
const { RESOURCE_PRECISION_BIGINT, ResourcesIds } = await import("@bibliothecadao/types");
const active = await import("@/sync/active-game-client");
const { overrideSpectateIntent } = await import("@/utils/spectator-session");
const { UnifiedHudLab } = await import("@/ui/features/debug/kit-lab/unified-hud-lab");

/** The lab realm's army out. */
const ARMY = 90;

let host: HTMLDivElement;
let root: Root;
let matchPage: ReturnType<typeof openMatchPage>;

const layout = (desktop: boolean) => {
  sizeMatchPage(desktop ? 1440 : 390);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: desktop && query.includes("min-width"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
};

beforeEach(async () => {
  // These tests play the whole HUD; the opening interface has its own tests.
  await loadOpening(null);
  await skipTutorial();
  layout(true);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status: 404 })),
  );
  Element.prototype.scrollIntoView = () => {};
  // The player is on the map, where a pick in the dock selects the army in place.
  window.history.replaceState({}, "", "/g/0x1ab/1/map");
  matchPage = openMatchPage(1440);
  host = matchPage.page;
  root = createRoot(matchPage.web);
});

afterEach(async () => {
  overrideSpectateIntent(false);
  useUIStore.setState({ isSpectating: false });
  useUIStore.getState().selectOnMap(null);
  window.history.replaceState({}, "", "/");
  await act(async () => root.unmount());
  matchPage.close();
});

/** The HUD drawn, and the lab game's store, caught as the lab writes its army into it. */
const renderHud = async () => {
  const writes = vi.spyOn(NativeFactStore.prototype, "applyFacts");
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={["/unified/frontier-army"]}>
        <QueryClientProvider client={new QueryClient()}>
          <Routes>
            <Route path="unified/:view?" element={<UnifiedHudLab />} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>,
    ),
  );
  const store = writes.mock.instances.at(-1) as unknown as InstanceType<typeof NativeFactStore>;
  writes.mockRestore();
  return store;
};

const panel = () => host.querySelector("[data-kit-sheet]:has([data-army-step='stats'])");
/** The map selects the army as a click on it does; null lets go of it. */
const select = (entityId: number | null) =>
  act(async () =>
    useUIStore.getState().selectOnMap(entityId === null ? null : { kind: "army", entityId, tile: "own" }),
  );
const pickOnMap = async (entityId: number) => {
  await select(entityId);
  await act(async () => tellArmyPickedOnMap(entityId));
  await act(afterFrameIsDrawn);
};
const closePanel = () =>
  act(async () => host.querySelector<HTMLButtonElement>("[data-kit-sheet] button[aria-label='Close']")!.click());
/** The signed-in owner entered this game to spectate it (`?spectate=true`), as spectator-session latches it. */
const spectate = async () => {
  window.history.replaceState({}, "", "/g/0x1ab/1/map?spectate=true");
  overrideSpectateIntent(true);
  await act(async () => useUIStore.setState({ isSpectating: true }));
};
/** The army's row on a desktop, its token on a phone. */
const pickInDock = async () => {
  await act(async () => host.querySelector<HTMLButtonElement>('[data-place-key="armies"]')?.click());
  await act(async () =>
    [...host.querySelectorAll<HTMLButtonElement>("button")]
      .find((each) => each.getAttribute("aria-label") === "5,000 Knights")!
      .click(),
  );
  await act(afterFrameIsDrawn);
};

const details = () =>
  host.querySelector<HTMLButtonElement>(
    '[aria-label="Armies"] button[aria-label="5,000 Knights"][aria-pressed="true"]',
  );
const refillNamed = (label: string) =>
  [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === label);
const staminaMeter = () => panel()!.querySelector<HTMLElement>('[role="meter"][aria-label="Stamina"]')!;
const openDetails = () => act(async () => details()!.click());
const leaveStamina = (store: Awaited<ReturnType<typeof renderHud>>, amount: number) => {
  const slot = store.require("RealmSlot", { game_id: 1, structure_id: 7, slot: 0 });
  const stamina = { ...slot.stamina, amount: String(amount) };
  return act(async () =>
    store.applyFacts([
      { model: "RealmSlot", key: store.wireKeyOf("RealmSlot", slot), value: { ...slot, stamina } },
    ] as never),
  );
};
/** The lab realm's LORDS. */
const realmLords = (lords: number) => ({
  model: "ResourceBalance",
  key: `0xb5${ResourcesIds.Lords}`,
  value: {
    game_id: 1,
    entity_id: 7,
    resource_type: ResourcesIds.Lords,
    balance: String(BigInt(lords) * RESOURCE_PRECISION_BIGINT),
  },
});

describe("the army's panel on a phone (owner, 22 October 2026: mobile direction A, the map first)", () => {
  beforeEach(() => layout(false));

  it("stays closed when the map selects the army, which the action row shows with its details a tap away", async () => {
    await renderHud();
    await pickOnMap(ARMY);
    expect(panel()).toBeNull();
    expect(details()).not.toBeNull();

    await openDetails();
    expect(panel()!.textContent).toContain("Full in");
    await closePanel();
    expect(useUIStore.getState().entityActions.selectedEntityId).toBe(ARMY);
  });

  it("shows the picked army’s stamina in its details, one press on its token away", async () => {
    await renderHud();
    await select(ARMY);
    expect(host.querySelectorAll('button[aria-label="5,000 Knights"]')).toHaveLength(1);
    await openDetails();
    expect(staminaMeter().getAttribute("aria-valuenow")).toBe("90");
    expect(staminaMeter().getAttribute("aria-valuemax")).toBe("150");
  });

  it("leaves the camera alone when a picked army's details open, and moves it for a pick in the dock", async () => {
    await renderHud();
    takeArmySelectRequest();
    await pickInDock();
    expect(takeArmySelectRequest()).toEqual({ entityId: ARMY, forSite: null });
    await act(async () => details()!.click());
    expect(panel()).not.toBeNull();
    expect(takeArmySelectRequest()).toBeNull();
    expect(useUIStore.getState().mapSelection).toEqual({ kind: "army", entityId: ARMY, tile: "own" });
  });

  it("names the Refill over the picked army only while its panel holds one", async () => {
    const store = await renderHud();
    await act(async () => store.applyFacts(sellingFragments(store) as never));
    await select(ARMY);
    const refill = words.shop.items.StaminaRefill.short;
    const strip = () => host.querySelector(`button[aria-label="${words.hud.armyDetails}"]`)!.textContent;
    expect(strip()).toContain(words.unitDetails.relics);
    expect(strip()).not.toContain(refill);
    await leaveStamina(store, 0);
    expect(strip()).toContain(refill);
  });

  it("opens the army's card from its token", async () => {
    await renderHud();
    await select(ARMY);
    await act(async () => details()!.click());
    expect(panel()).not.toBeNull();
    expect(useUIStore.getState().entityActions.selectedEntityId).toBe(ARMY);
  });

  it("shows Refill ×0 to an army too tired to explore when none are held (even with historical LORDS) and a Refill that uses one once held", async () => {
    const store = await renderHud();
    await act(async () => store.applyFacts(sellingFragments(store) as never));
    await select(ARMY);
    await openDetails();
    expect(refillNamed(words.shop.itemShort("StaminaRefill", 0))).toBeUndefined();
    await leaveStamina(store, 0);
    expect(refillNamed(words.shop.itemShort("StaminaRefill", 0))).toBeDefined();
    await act(async () => store.applyFacts([realmLords(40)] as never));
    expect(refillNamed(words.shop.itemShort("StaminaRefill", 0))).toBeDefined();
    const player = [...store.rows("Structure")].find((structure) => structure.base.category === 1)!.owner;
    await act(async () =>
      store.applyFacts([
        {
          model: "AccountItem",
          key: "0x17e0",
          value: { game_id: 1, account: player, item_kind: "StaminaRefill", count: 2 },
        },
      ] as never),
    );
    const room =
      Number(staminaMeter().getAttribute("aria-valuemax")) - Number(staminaMeter().getAttribute("aria-valuenow"));
    const refill = refillNamed(`${words.shop.itemShort("StaminaRefill", 2)} ${words.shop.refillGives(room)}`);
    expect(refill?.disabled).toBe(false);
  });

  it("opens the shop from Refill ×0", async () => {
    const store = await renderHud();
    await act(async () => store.applyFacts(sellingFragments(store) as never));
    await leaveStamina(store, 0);
    await select(ARMY);
    await openDetails();
    await act(async () => refillNamed(words.shop.itemShort("StaminaRefill", 0))!.click());
    expect(document.querySelector("[data-kit-sheet][data-shop-page]")?.getAttribute("aria-label")).toBe(
      words.shop.title,
    );
  });

  it("picks the army from the dock without opening its panel", async () => {
    await renderHud();
    await pickInDock();
    expect(panel()).toBeNull();
    expect(useUIStore.getState().entityActions.selectedEntityId).toBe(ARMY);
  });

  const place = async (word: string) => {
    const placeNamed = (name: string) =>
      [...host.querySelectorAll<HTMLButtonElement>('[aria-label="Places"] button')].find(
        (button) => button.getAttribute("aria-label") === name || button.textContent?.endsWith(name),
      );
    const direct = placeNamed(word);
    await act(async () => (direct ?? placeNamed(words.menu)!).click());
    if (direct) return;
    await act(async () =>
      host.querySelector<HTMLButtonElement>(`section[aria-label="Menu"] button[aria-label="${word}"]`)!.click(),
    );
  };
  const openPage = () => host.querySelector("[data-page], [data-kit-sheet]");
  const openSheet = () => host.querySelector("[data-kit-sheet]");

  it.each(["Research", "Feed", "Chat"])(
    "puts %s's page away for an army picked on the map behind it, so the action row answers the pick",
    async (word) => {
      await renderHud();
      await place(word);
      expect(openPage()).not.toBeNull();

      await select(ARMY);
      expect(openPage()).toBeNull();
      expect(details()).not.toBeNull();
    },
  );

  it("puts a sheet away for an army picked on the map, and keeps the army's own details opened from its row", async () => {
    await renderHud();
    await place("Menu");
    await act(async () =>
      // The Menu is a page on the place bar; its Today row opens Today's sheet.
      host.querySelector<HTMLButtonElement>('section[aria-label="Menu"] button[aria-label="Today"]')!.click(),
    );
    expect(openSheet()).not.toBeNull();

    await select(ARMY);
    expect(openSheet()).toBeNull();
    await act(async () => details()!.click());
    expect(panel()).not.toBeNull();
  });

  // Owner, 27 October 2026: "tapping/clicking any selectable thing (army, structure, site) always selects it and closes
  // whatever sheet belonged to the previous selection". A transfer to it is the hold's (or a desktop's right-click).
  it("selects the realm a tap lands on beside the picked army, the army's panel and its row put away", async () => {
    const store = await renderHud();
    await select(ARMY);
    await act(async () => details()!.click());
    expect(openPage()).not.toBeNull();

    const realm = [...store.rows("Structure")].find((structure) => structure.base.category === 1)!;
    await act(async () => useUIStore.getState().selectOnMap({ kind: "structure", entityId: Number(realm.entity_id) }));

    expect(useUIStore.getState().entityActions.selectedEntityId).toBe(Number(realm.entity_id));
    expect(openPage()).toBeNull();
    expect(details()).toBeNull();
    expect(
      [...host.querySelectorAll("button")].some((button) => button.textContent === words.transferTroops.title),
    ).toBe(false);
  });

  it("offers no details to a signed-in owner who entered the game to spectate it", async () => {
    await renderHud();
    await spectate();
    await select(ARMY);
    await openDetails();
    expect(panel()).toBeNull();
  });
});

describe("the army's panel on a desktop", () => {
  beforeEach(() => layout(true));

  it("opens for the army picked on the map, the camera still, and its close keeps the army picked", async () => {
    await renderHud();
    takeArmySelectRequest();
    await pickOnMap(ARMY);
    expect(panel()!.textContent).toContain("Full in");
    expect(takeArmySelectRequest()).toBeNull();

    await closePanel();
    expect(panel()).toBeNull();
    expect(useUIStore.getState().entityActions.selectedEntityId).toBe(ARMY);

    await pickOnMap(ARMY);
    expect(panel()).not.toBeNull();
  });

  it("opens for one press on the army in the dock", async () => {
    await renderHud();
    takeArmySelectRequest();

    const opens = vi.spyOn(useUIStore.getState(), "closeSelectedTile");
    await pickInDock();
    expect(panel()!.textContent).toContain("Full in");
    expect(opens).toHaveBeenCalledOnce();
    expect(takeArmySelectRequest()).toEqual({ entityId: ARMY, forSite: null });
    opens.mockRestore();
    await closePanel();
    expect(useUIStore.getState().entityActions.selectedEntityId).toBe(ARMY);
  });

  it("stays closed through the army's own facts changing and the same army selected again", async () => {
    const store = await renderHud();
    await select(ARMY);
    await pickInDock();
    await closePanel();

    await leaveStamina(store, 70);
    await select(ARMY);
    expect(panel()).toBeNull();
  });

  it("stays closed through a visit started and left with the army still selected", async () => {
    const store = await renderHud();
    await select(ARMY);
    await pickInDock();
    await closePanel();

    active.installActiveGameClient({
      setup: { store },
      connect: () => {},
      disconnect: () => {},
      visit: () => {},
      dispose: () => {},
    } as never);
    try {
      await act(async () => active.startRealmVisit({ player: "0x222", structureId: 999, opensOn: "realm" } as never));
      await act(async () => active.leaveRealmVisit());
      expect(useUIStore.getState().entityActions.selectedEntityId).toBe(ARMY);
      expect(panel()).toBeNull();
    } finally {
      active.disposeGameSyncSession();
    }
  });

  it("never opens for a signed-in owner who entered the game to spectate it", async () => {
    await renderHud();
    await spectate();
    await pickOnMap(ARMY);
    expect(panel()).toBeNull();
  });

  it("never reopens from the dock (its row, its token) for that spectating owner, who sees the army with no side", async () => {
    await renderHud();
    const side = () => host.querySelector<HTMLElement>("button[data-side]")?.dataset.side;
    expect(side()).toBe("own");
    await spectate();
    expect(side()).toBe("none");
    await select(ARMY);
    // The army is selected: for a player the dock's pick would reopen its panel.
    await pickInDock();
    expect(panel()).toBeNull();
  });
});

describe("Enter with an order named at a tile", () => {
  const TILE = { col: 4, row: 4 };
  const enterAtTheTile = async () => {
    await renderHud();
    await select(ARMY);
    await act(async () =>
      useUIStore.setState((state) => ({
        entityActions: {
          ...state.entityActions,
          hoveredHex: TILE,
          actionPaths: new Map([
            [
              ActionPaths.posKey(TILE, true),
              [
                { hex: { col: 3, row: 4 }, actionType: ActionType.Move },
                { hex: TILE, actionType: ActionType.Move, staminaCost: 0 },
              ],
            ],
          ]),
        },
      })),
    );
    const asked: unknown[] = [];
    const listen = (event: Event) => asked.push(readOrderRequest(event));
    window.addEventListener(ORDER_REQUEST_EVENT, listen);
    const key = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    await act(async () => void document.body.dispatchEvent(key));
    window.removeEventListener(ORDER_REQUEST_EVENT, listen);
    return { asked, taken: key.defaultPrevented };
  };

  it("sends it on a phone, whose tray shows the order", async () => {
    layout(false);
    expect(await enterAtTheTile()).toEqual({ asked: [TILE], taken: true });
  });

  it("sends nothing on a desktop, whose Enter is chat's", async () => {
    layout(true);
    expect(await enterAtTheTile()).toEqual({ asked: [], taken: false });
  });
});

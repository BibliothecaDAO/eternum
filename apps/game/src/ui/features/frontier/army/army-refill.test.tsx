import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/sync/action-outcome", async (original) => ({
  ...(await original<typeof import("@/sync/action-outcome")>()),
  untilApplied: async (sent: Promise<unknown>) => {
    await sent;
    return "0x1";
  },
}));

import { configManager, type FragmentSpendCommand } from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { nativeReleaseConstants } from "../../../../../../../contracts/l3/world-native/schema/client.gen";
import { GameProvider } from "@/hooks/context/game-context";
import { toast } from "@/ui/features/event-feed/notify";
import { DAILY_REFILL_WORDS, SHOP_WORDS } from "@/ui/design-system/kit/words";
import type { DockArmy } from "../hud/dock-armies";
import { sellingFragments } from "../../../../testing/frontier/fragments-fixture";
import { ShopOpener } from "../shop/shop-sheet";
import { ArmyRefill, staminaRefillPress } from "./army-refill";
import { transferArmies } from "./transfer-fixture";

const PLAYER = "0x111";

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

const army = (over: Partial<DockArmy> = {}): DockArmy =>
  ({ explorerId: 201, stamina: { current: 20, max: 150, perExplore: 20 }, ethereal: undefined, ...over }) as DockArmy;

const CAPPED = nativeReleaseConstants.DAILY_REFILLS_RELEASE;

const homeOf = (store: NativeFactStore) => store.require("ExplorerTroops", { game_id: 1, explorer_id: 201n }).owner;

const armySlots = () => {
  const store = transferArmies();
  return store.require("Structure", { game_id: 1, entity_id: homeOf(store) }).base.troop_max_explorer_count;
};

const dailyRefills = (used: number, day = 0) => ({
  model: "DailyRefills",
  key: `0xd7${day}`,
  value: { game_id: 1, home: homeOf(transferArmies()), day, used },
});

const refillLabel = () => host.querySelector<HTMLButtonElement>("[data-held-item=StaminaRefill]")?.textContent;

const render = (
  heldRefills: number,
  shown: DockArmy,
  release: number = nativeReleaseConstants.SEAL_RELEASE,
  selling: boolean | readonly FragmentSpendCommand[] = true,
  shopHere = true,
  signedIn = true,
  refills: readonly ReturnType<typeof dailyRefills>[] = [],
) => {
  const store = transferArmies();
  store.applyFacts([
    ...sellingFragments(store, selling),
    ...refills,
    {
      model: "AccountItem",
      key: "0x17e0",
      value: { game_id: 1, account: PLAYER, item_kind: "StaminaRefill", count: heldRefills },
    },
    {
      model: "GameRelease",
      key: "0x1ab0",
      value: { game_id: 1, release_id: release, created_release_id: release },
    },
  ] as never);
  const useItem = vi.fn().mockResolvedValue({ transaction_hash: "0x2" });
  const openShop = vi.fn();
  act(() =>
    root.render(
      <ShopOpener.Provider value={shopHere ? openShop : null}>
        <GameProvider
          value={{ store, systemCalls: { use_item: useItem } } as never}
          account={(signedIn ? { address: PLAYER, account: { address: PLAYER } } : { account: null }) as never}
        >
          <ArmyRefill army={shown} />
        </GameProvider>
      </ShopOpener.Provider>,
    ),
  );
  return { useItem, openShop };
};

it("uses one held Stamina Refill in a single tap with a compact kit button", async () => {
  const { useItem } = render(3, army());
  const button = host.querySelector<HTMLButtonElement>("[data-held-item=StaminaRefill][data-held-item-press=use]");
  expect(button?.textContent).toBe(SHOP_WORDS.itemShort("StaminaRefill", 3));
  expect(button?.disabled).toBe(false);
  await act(async () => button!.click());
  expect(useItem).toHaveBeenCalledOnce();
  expect(useItem.mock.calls[0][0]).toMatchObject({ itemKind: "StaminaRefill", explorerId: 201 });
});

it("shows Refill ×0 when none is held, and its press opens the shop instead of using one", async () => {
  const { useItem, openShop } = render(0, army());
  expect(host.querySelector("[data-held-item=StaminaRefill][data-held-item-press=use]")).toBeNull();
  const zero = host.querySelector<HTMLButtonElement>("[data-held-item=StaminaRefill][data-held-item-press=shop]");
  expect(zero?.textContent).toBe(SHOP_WORDS.itemShort("StaminaRefill", 0));
  await act(async () => zero!.click());
  expect(openShop).toHaveBeenCalledOnce();
  expect(useItem).not.toHaveBeenCalled();
});

it("hides Refill in the Deep, when stamina is full, while the count is unknown, and at ×0 where no shop can sell one", () => {
  const sold = { useItem: true, shop: true };
  expect(staminaRefillPress(army(), sold, 2)?.action).toBe("use");
  expect(staminaRefillPress(army(), sold, 0)?.action).toBe("shop");
  expect(staminaRefillPress(army(), { useItem: true, shop: false }, 0)).toBeNull();
  expect(staminaRefillPress(army(), { useItem: true, shop: false }, 1)?.action).toBe("use");
  expect(staminaRefillPress(army(), sold, undefined)).toBeNull();
  expect(staminaRefillPress(army({ ethereal: 3 }), sold, 2)).toBeNull();
  expect(staminaRefillPress(army({ stamina: { current: 150, max: 150, perExplore: 20 } }), sold, 2)).toBeNull();
  expect(staminaRefillPress(army({ stamina: { current: 149, max: 150, perExplore: 20 } }), sold, 1)?.action).toBe(
    "use",
  );
  render(3, army({ ethereal: 3 }));
  expect(host.querySelectorAll("button")).toHaveLength(0);
  render(0, army(), nativeReleaseConstants.SEAL_RELEASE, ["UseItem"]);
  expect(host.querySelectorAll("button")).toHaveLength(0);
  render(0, army(), nativeReleaseConstants.SEAL_RELEASE, true, false);
  expect(host.querySelectorAll("button")).toHaveLength(0);
});

it("hides Refill while the account is not known yet, so it never reads ×0 for a player who may hold some", () => {
  render(2, army(), nativeReleaseConstants.SEAL_RELEASE, true, true, false);
  expect(host.querySelectorAll("button")).toHaveLength(0);
});

it("hides stamina refills when UseItem is disabled or before Seal release", () => {
  render(3, army(), nativeReleaseConstants.SEAL_RELEASE, false);
  expect(host.querySelectorAll("button")).toHaveLength(0);
  render(3, army(), nativeReleaseConstants.SEAL_RELEASE, ["BuySeal"]);
  expect(host.querySelectorAll("button")).toHaveLength(0);
  render(3, army(), nativeReleaseConstants.SEAL_RELEASE - 1);
  expect(host.querySelectorAll("button")).toHaveLength(0);
});

const MANY = 20;

it("names the refills the realm can still use today, its daily ones or its held ones if fewer, and uses one", async () => {
  const slots = armySlots();
  const { useItem } = render(MANY, army(), CAPPED, true, true, true, [dailyRefills(1)]);
  const button = host.querySelector<HTMLButtonElement>("[data-held-item=StaminaRefill][data-held-item-press=use]");
  expect(button?.textContent).toBe(DAILY_REFILL_WORDS.button(slots - 1));
  await act(async () => button!.click());
  expect(useItem).toHaveBeenCalledOnce();
  render(1, army(), CAPPED, true, true, true, [dailyRefills(0)]);
  expect(refillLabel()).toBe(DAILY_REFILL_WORDS.button(1));
});

it("tells why when the realm has used today's refills, and sends nothing", async () => {
  const told = vi.spyOn(toast, "info");
  const { useItem } = render(MANY, army(), CAPPED, true, true, true, [dailyRefills(armySlots())]);
  const spent = host.querySelector<HTMLButtonElement>("[data-held-item=StaminaRefill][data-held-item-press=spent]");
  expect(spent?.textContent).toBe(DAILY_REFILL_WORDS.button(0));
  await act(async () => spent!.click());
  expect(useItem).not.toHaveBeenCalled();
  expect(told).toHaveBeenCalledWith(DAILY_REFILL_WORDS.usedToday);
});

it("counts only the army's own day, and names no daily limit before the release that brings it", () => {
  const slots = armySlots();
  render(MANY, army(), CAPPED, true, true, true, [dailyRefills(slots, 1)]);
  expect(refillLabel()).toBe(DAILY_REFILL_WORDS.button(slots));
  render(MANY, army(), CAPPED, true, true, true, [dailyRefills(slots, 1), dailyRefills(2, 0)]);
  expect(refillLabel()).toBe(DAILY_REFILL_WORDS.button(slots - 2));
  render(MANY, army(), CAPPED - 1, true, true, true, [dailyRefills(slots)]);
  expect(refillLabel()).toBe(SHOP_WORDS.itemShort("StaminaRefill", MANY));
});

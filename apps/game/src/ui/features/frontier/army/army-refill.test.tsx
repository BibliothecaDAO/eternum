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
import { nativeReleaseConstants } from "../../../../../../../contracts/l3/world-native/schema/client.gen";
import { GameProvider } from "@/hooks/context/game-context";
import { SHOP_WORDS } from "@/ui/design-system/kit/words";
import type { DockArmy } from "../hud/dock-armies";
import { sellingFragments } from "../value/fragments-fixture";
import { SHOP_ITEM_PRICE } from "@bibliothecadao/eternum/game-client";
import { ArmyRefill, canUseStaminaRefill } from "./army-refill";
import { transferArmies } from "./transfer-fixture";

const PLAYER = "0x111";

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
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

const render = (
  heldRefills: number,
  shown: DockArmy,
  look: "price" | "button" = "price",
  release: number = nativeReleaseConstants.SEAL_RELEASE,
  selling: boolean | readonly FragmentSpendCommand[] = true,
) => {
  const store = transferArmies();
  store.applyFacts([
    ...sellingFragments(store, selling),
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
  act(() =>
    root.render(
      <GameProvider
        value={{ store, systemCalls: { use_item: useItem } } as never}
        account={{ address: PLAYER, account: { address: PLAYER } } as never}
      >
        <ArmyRefill army={shown} look={look} />
      </GameProvider>,
    ),
  );
  return { useItem };
};

it("uses one held Stamina Refill in a single tap to fill stamina straight to max", async () => {
  const { useItem } = render(3, army());
  const button = host.querySelector<HTMLButtonElement>("[data-use-stamina-refill]");
  expect(button?.textContent).toBe(SHOP_WORDS.refillItem(150, 3));
  expect(button?.disabled).toBe(false);
  await act(async () => button!.click());
  expect(useItem).toHaveBeenCalledOnce();
  expect(useItem.mock.calls[0][0]).toMatchObject({ itemKind: "StaminaRefill", explorerId: 201 });
});

it("shows the compact held count on the order bar button", async () => {
  const { useItem } = render(2, army(), "button");
  const button = host.querySelector<HTMLButtonElement>("[data-use-stamina-refill]");
  expect(button?.textContent).toBe(SHOP_WORDS.refillItemShort(2));
  await act(async () => button!.click());
  expect(useItem).toHaveBeenCalledOnce();
});

it("disables the refill button calmly with a shop hint when no Stamina Refill item is held", () => {
  for (const look of ["price", "button"] as const) {
    render(0, army(), look);
    const button = host.querySelector<HTMLButtonElement>("[data-use-stamina-refill]");
    expect(button?.disabled).toBe(true);
    expect(button?.getAttribute("data-tone")).toBeNull();
    expect(button?.title).toBe(SHOP_WORDS.noRefillsHeld(SHOP_ITEM_PRICE.StaminaRefill));
  }
});

it("blocks Stamina Refill in the Deep or when stamina is already full", () => {
  expect(canUseStaminaRefill(army(), true)).toBe(true);
  expect(canUseStaminaRefill(army({ ethereal: 3 }), true)).toBe(false);
  expect(canUseStaminaRefill(army({ stamina: { current: 150, max: 150, perExplore: 20 } }), true)).toBe(false);
  expect(canUseStaminaRefill(army({ stamina: { current: 149, max: 150, perExplore: 20 } }), true)).toBe(true);
  render(3, army({ ethereal: 3 }));
  expect(host.querySelectorAll("button")).toHaveLength(0);
});

it("hides stamina refills when UseItem is disabled or before Seal release", () => {
  render(3, army(), "price", nativeReleaseConstants.SEAL_RELEASE, false);
  expect(host.querySelectorAll("button")).toHaveLength(0);
  render(3, army(), "price", nativeReleaseConstants.SEAL_RELEASE, ["BuySeal"]);
  expect(host.querySelectorAll("button")).toHaveLength(0);
  render(3, army(), "price", nativeReleaseConstants.SEAL_RELEASE - 1);
  expect(host.querySelectorAll("button")).toHaveLength(0);
});

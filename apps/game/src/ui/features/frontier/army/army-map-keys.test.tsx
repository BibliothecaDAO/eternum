import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { type GameClientSetup, type NativeFactStore } from "@bibliothecadao/eternum/game-client";

vi.mock("@/hooks/helpers/use-query", () => ({ useQuery: () => ({ isMapView: true }) }));

import { GameProvider } from "@/hooks/context/game-context";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { DrawnMapKeys } from "@/testing/frontier/drawn-map-keys";
import { sellingFragments } from "@/testing/frontier/fragments-fixture";
import { words } from "@/ui/design-system/kit/words";

import { ArmyMapKeys } from "./army-map-keys";
import { transferArmies } from "./transfer-fixture";

const PLAYER = "0x111";
const ARMY = 201;
const RESTED = 120;

let host: HTMLDivElement;
let root: Root;

const pick = (selectedEntityId: number | null, nextOrder: object | null = null) =>
  useUIStore.setState((ui) => ({
    isSpectating: false,
    entityActions: { ...ui.entityActions, selectedEntityId, nextOrder: nextOrder as never },
  }));

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  pick(ARMY);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  pick(null);
});

const holding = (store: NativeFactStore, count: number) => [
  ...sellingFragments(store),
  {
    model: "AccountItem",
    key: "0x17e0",
    value: { game_id: 1, account: PLAYER, item_kind: "StaminaRefill", count },
  },
];

const stand = (stamina: number, held: number) => {
  const store = transferArmies(stamina);
  store.applyFacts(holding(store, held) as never);
  const use_item = vi.fn(() => new Promise(() => undefined));
  act(() =>
    root.render(
      <GameProvider
        value={{ store, systemCalls: { use_item } } as unknown as GameClientSetup}
        account={{ address: PLAYER, account: { address: PLAYER } } as never}
      >
        <DrawnMapKeys />
        <ArmyMapKeys realm={store.require("Structure", { game_id: 1, entity_id: 7 })} />
      </GameProvider>,
    ),
  );
  return use_item;
};

const refill = (held: number) =>
  [...host.querySelectorAll("button")].find(
    ({ textContent }) => textContent === words.shop.itemShort("StaminaRefill", held),
  );

it("stands a Refill at the picked army that cannot explore, and uses one in a tap", async () => {
  const use_item = stand(1, 5);
  expect(refill(5)).toBeDefined();
  await act(async () => refill(5)!.click());
  expect(use_item).toHaveBeenCalledOnce();
  expect(use_item).toHaveBeenCalledWith(expect.objectContaining({ itemKind: "StaminaRefill", explorerId: ARMY }));
});

it("stands no Refill once the army has a goal or is let go", () => {
  stand(1, 5);
  act(() => pick(ARMY, { entityId: ARMY }));
  expect(refill(5)).toBeUndefined();
  act(() => pick(ARMY));
  expect(refill(5)).toBeDefined();
  act(() => pick(null));
  expect(refill(5)).toBeUndefined();
});

it.each([
  ["the army can explore", RESTED, 5],
  ["the player owns none", 1, 0],
])("stands no Refill while %s", (_, stamina, held) => {
  stand(stamina, held);
  expect(host.querySelector("button")).toBeNull();
});

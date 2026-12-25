import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { type GameClientSetup, type NativeFactStore } from "@bibliothecadao/eternum/game-client";

import { entityMapOccupancy, type GameClient } from "@bibliothecadao/eternum";
import { GameProvider } from "@/hooks/context/game-context";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { disposeGameSyncSession, installActiveGameClient } from "@/sync/active-game-client";
import { DrawnMapKeys } from "@/testing/frontier/drawn-map-keys";
import { sellingFragments } from "@/testing/frontier/fragments-fixture";
import { useMarkFrameOpen } from "@/ui/design-system/kit/open-frames";
import { words } from "@/ui/design-system/kit/words";

import { ArmyMapKeys } from "./army-map-keys";
import { transferArmies } from "./transfer-fixture";

const PLAYER = "0x111";
const ARMY = 201;
const RESTED = 120;

let host: HTMLDivElement;
let root: Root;
let shown: NativeFactStore;

const pick = (selectedEntityId: number | null, nextOrder: object | null = null) =>
  useUIStore.setState((ui) => ({
    isSpectating: false,
    selectedHex: null,
    entityActions: { ...ui.entityActions, selectedEntityId, nextOrder: nextOrder as never },
  }));

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  installActiveGameClient({
    waitForAction: async () => ({ status: "SUCCEEDED" }),
    connect: vi.fn(),
    disconnect: vi.fn(),
    dispose: vi.fn(),
  } as unknown as GameClient);
  pick(ARMY);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  disposeGameSyncSession();
  pick(null);
});

const resting = (store: NativeFactStore, amount: number) => {
  const slot = store.require("RealmSlot", { game_id: 1, structure_id: 7, slot: 0 });
  const stamina = { ...slot.stamina, amount: String(amount) };
  return { model: "RealmSlot", key: store.wireKeyOf("RealmSlot", slot), value: { ...slot, stamina } };
};

const holding = (store: NativeFactStore, count: number) => [
  ...sellingFragments(store),
  {
    model: "AccountItem",
    key: "0x17e0",
    value: { game_id: 1, account: PLAYER, item_kind: "StaminaRefill", count },
  },
];

const stand = (stamina: number, held: number) => {
  const store = transferArmies();
  shown = store;
  store.applyFacts([...holding(store, held), resting(store, stamina)] as never);
  const use_item = vi.fn().mockResolvedValue({ transaction_hash: "0x2" });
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

const keys = () => [...host.querySelectorAll("button")];
const said = () => keys().map(({ textContent }) => textContent);
const refill = words.shop.itemShort("StaminaRefill", 5);

it("stands a Refill at the picked army that cannot explore, and uses one in a tap", async () => {
  const use_item = stand(0, 5);
  expect(said()).toEqual([refill]);
  await act(async () => keys()[0]!.click());
  expect(use_item).toHaveBeenCalledOnce();
  expect(use_item).toHaveBeenCalledWith(expect.objectContaining({ itemKind: "StaminaRefill", explorerId: ARMY }));
});

const Opened = ({ isBesideTheMap }: { isBesideTheMap: boolean }) => {
  useMarkFrameOpen("Opened", undefined, isBesideTheMap);
  return null;
};

it("stands no key on the map while a sheet is open, and stands it again once the sheet closes", () => {
  stand(0, 5);
  const sheet = createRoot(document.createElement("div"));
  act(() => sheet.render(<Opened isBesideTheMap={false} />));
  expect(said()).toEqual([]);
  act(() => sheet.render(<Opened isBesideTheMap />));
  expect(said()).toEqual([refill]);
  act(() => sheet.render(<Opened isBesideTheMap={false} />));
  expect(said()).toEqual([]);
  act(() => sheet.unmount());
  expect(said()).toEqual([refill]);
});

it("stands no Refill once the army has a goal or is let go", () => {
  stand(0, 5);
  act(() => pick(ARMY, { entityId: ARMY }));
  expect(said()).toEqual([]);
  act(() => pick(ARMY));
  expect(said()).toEqual([refill]);
  act(() => pick(null));
  expect(said()).toEqual([]);
});

it("stands no Refill while another hex is picked for the army, and stands it again on the army's own", () => {
  stand(0, 5);
  const { col, row } = entityMapOccupancy(shown, 1, ARMY)!;
  act(() => useUIStore.setState({ selectedHex: { col: 1, row: 1 } }));
  expect(said()).toEqual([]);
  act(() => useUIStore.setState({ selectedHex: { col, row } }));
  expect(said()).toEqual([refill]);
});

it.each([
  ["the army can explore", RESTED, 5],
  ["the player owns none", 0, 0],
])("stands no Refill while %s", (_, stamina, held) => {
  stand(stamina, held);
  expect(said()).toEqual([]);
});

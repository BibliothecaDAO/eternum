import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BuildingType, type HexPosition } from "@bibliothecadao/types";
import type { GameClient } from "@bibliothecadao/eternum";

import { useAccountStore } from "@/hooks/store/use-account-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { LeftView } from "@/types";
import { realmBoard } from "@/ui/features/frontier/build/build-fixture";
import { disposeGameSyncSession, installActiveGameClient } from "./active-game-client";
import { movePets, offerNewPasture } from "./waiting-pet";

const FIRST = { col: 11, row: 10 };

const play = (pastures: readonly HexPosition[], housed: number, waiting: readonly number[]) => {
  const { store, realm } = realmBoard(1);
  const petFact = (id: number, at: HexPosition) => ({
    model: "Pet",
    key: `0x2${id}`,
    value: {
      game_id: 1,
      pet_id: String(id),
      home_id: "7",
      kind: 1,
      looks: "0",
      born_at: "0",
      first_parent: "0",
      second_parent: "0",
      inner_col: at.col,
      inner_row: at.row,
      strength_bps: 500,
    },
  });
  store.applyFacts([
    ...pastures.map(({ col, row }) => ({
      model: "Building",
      key: `0xb${col}${row}`,
      value: {
        game_id: 1,
        structure_id: "7",
        inner_col: col,
        inner_row: row,
        category: BuildingType.Pasture,
        paused: false,
        labor_paid: "0",
      },
    })),
    ...Array.from({ length: housed }, (_, index) => petFact(index + 1, FIRST)),
    ...waiting.map((id) => petFact(id, { col: 0, row: 0 })),
  ] as never);
  const outcomes: (() => void)[] = [];
  const house_pet = vi.fn(async ({ pet_id }: { pet_id: bigint; pasture: HexPosition }) => ({
    transaction_hash: `0x${pet_id}`,
  }));
  installActiveGameClient({
    connect() {},
    disconnect() {},
    dispose() {},
    setup: { store, systemCalls: { house_pet } },
    waitForAction: () => new Promise((resolve) => outcomes.push(() => resolve({ status: "SUCCEEDED" }))),
  } as unknown as GameClient);
  const orders = () => house_pet.mock.calls.map(([{ pet_id, pasture }]) => [Number(pet_id), pasture]);
  const sentInTurn = (expected: readonly unknown[]) =>
    vi.waitFor(() => {
      outcomes.splice(0).forEach((applied) => applied());
      expect(orders()).toEqual(expected);
    });
  return { realm, orders, sentInTurn, outcomes };
};
const opened = () => {
  const { selectedBuildingHex, leftNavigationView } = useUIStore.getState();
  return { at: selectedBuildingHex, view: leftNavigationView };
};

beforeEach(() => {
  useAccountStore.setState({ account: { address: "0x111" } as never });
  useUIStore.setState({ selectedBuildingHex: null, leftNavigationView: LeftView.None });
});
afterEach(() => {
  disposeGameSyncSession();
  useAccountStore.setState({ account: null });
  useUIStore.setState({ selectedBuildingHex: null });
});

it("sends each move of a fill after the game applied the one before", async () => {
  const { realm, orders, sentInTurn, outcomes } = play([FIRST], 0, [8, 9]);
  void movePets(realm, [
    { id: 8n, pasture: FIRST },
    { id: 9n, pasture: FIRST },
  ]);
  await vi.waitFor(() => expect(outcomes).toHaveLength(1));
  expect(orders()).toEqual([[8, FIRST]]);
  await sentInTurn([
    [8, FIRST],
    [9, FIRST],
  ]);
});

it("opens a new Pasture's card when pets wait, and nothing with nobody waiting", () => {
  const nobody = play([FIRST], 1, []);
  offerNewPasture(nobody.realm, FIRST);
  expect(opened().at).toBeNull();
  disposeGameSyncSession();
  const { realm } = play([FIRST], 0, [9]);
  offerNewPasture(realm, FIRST);
  expect(opened()).toEqual({
    at: { structureId: 7, innerCol: FIRST.col, innerRow: FIRST.row },
    view: LeftView.EntityView,
  });
});

import { expect, it } from "vitest";
import { troopTransferOutcome } from "@bibliothecadao/eternum";
import { encodeNativeCommand } from "@bibliothecadao/provider";
import release from "../../../../../contracts/l3/world-native/schema/release-definition.json";
import {
  RealmLevels,
  RESOURCE_PRECISION_BIGINT,
  TROOP_TIERS,
  TROOP_TYPES,
  TroopTier,
  TroopType,
} from "@bibliothecadao/types";
import { nativeBindings } from "@/runtime/world/native-bindings";
import { chainOf, keyedAsHeldOnChain, type LabCommand } from "@/testing/frontier/facts";
import { readArmyTransferLoadout } from "@/ui/features/frontier/troop-transfer-review";
import { firstWinScenario } from "./first-win-scenario";
import { armySpent } from "./spire-scenario";

it("prices City from the release recipe in the opening lesson", () => {
  const { store } = firstWinScenario(1);
  const level = RealmLevels.City;
  const { costs } = store.require("UpgradeRecipe", { game_id: 1, level });
  expect(costs.map(({ resource_type, amount }) => ({ resource_type, amount: String(amount) }))).toEqual(
    release.definition.structures.upgrades[level - 1]!.costs,
  );
});

it.each([500, 1000])("merges %i Knights from an exhausted tutorial army into its neighbour", (sent) => {
  const game = firstWinScenario(1);
  const chain = chainOf(game);
  const now = game.startsAt;
  const play = (command: LabCommand) =>
    chain.applyFacts(game.answer(command, chain, now).map(keyedAsHeldOnChain) as never);
  const slotAt = (slot: number) => chain.require("RealmSlot", { game_id: 1, structure_id: 7, slot });
  const deploy = (slot: number, stamina: number) => {
    const fields = {
      structure_id: "7",
      slot: String(slot),
      direction: String(slot),
      amount: String(1000n * RESOURCE_PRECISION_BIGINT),
      category: String(TROOP_TYPES.indexOf(TroopType.Knight)),
      tier: String(TROOP_TIERS.indexOf(TroopTier.T1)),
    };
    play({ kind: "CreateExplorer", fields, span: [] });
    const row = slotAt(slot);
    chain.applyFacts([armySpent(chain, row.explorer_id, row.stamina.amount - BigInt(stamina), now)] as never);
    return row.explorer_id;
  };
  const from = deploy(0, 0);
  const to = deploy(1, 110);
  const body = (id: bigint) => ({
    kind: "army" as const,
    count: 1000,
    loadout: readArmyTransferLoadout(chain, 1, Number(id), now)!.loadout,
  });
  const span = encodeNativeCommand(nativeBindings.commandAbi, {
    kind: "ManageTroops",
    value: {
      kind: "Transfer",
      value: {
        source: { kind: "Explorer", value: from },
        target: { kind: "Explorer", value: to },
        amount: BigInt(sent) * RESOURCE_PRECISION_BIGINT,
        ...troopTransferOutcome(body(from), body(to), sent).expectation,
      },
    },
  });
  play({ kind: "ManageTroops", fields: {}, span });
  const troops = (explorer_id: bigint) => chain.get("ExplorerTroops", { game_id: 1, explorer_id })?.troops.count;
  expect(troops(to)).toBe(BigInt(1000 + sent) * RESOURCE_PRECISION_BIGINT);
  expect(slotAt(1)).toMatchObject({ explorer_id: to, stamina: { amount: 0n } });
  const emptied = sent === 1000;
  expect(troops(from)).toBe(emptied ? undefined : 500n * RESOURCE_PRECISION_BIGINT);
  expect(slotAt(0)).toMatchObject({ explorer_id: emptied ? 0n : from, stamina: { amount: 0n } });
  expect(Boolean(chain.entityOccupancy(1, from))).toBe(!emptied);
});

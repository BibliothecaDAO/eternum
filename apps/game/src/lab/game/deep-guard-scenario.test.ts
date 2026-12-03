import { expect, it } from "vitest";
import { deepSites, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { encodeNativeCommand } from "@bibliothecadao/provider";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { nativeBindings } from "@/runtime/world/native-bindings";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { chainOf, type LabScenario } from "@/testing/frontier/facts";
import { HELD_SITE } from "@/testing/frontier/deep-scenario";
import { transferOutcome, type TroopEnd } from "@/testing/frontier/troop-transfer";
import { LAB_SCENARIOS } from "./lab-games";

const ALTAR = BigInt(800 + deepSites.find(({ key }) => key === HELD_SITE)!.id);
const SEAT = { structure_id: ALTAR, slot: 2n };
const OPEN_SLOT: TroopEnd = { kind: "Guard", value: SEAT };
const army = (id: bigint): TroopEnd => ({ kind: "Explorer", value: id });

const send = (
  game: LabScenario,
  chain: NativeFactStore,
  source: TroopEnd,
  target: TroopEnd,
  amount: bigint,
  loadout?: string,
) => {
  const expected = transferOutcome(chain, source, target, amount, game.startsAt).expectation;
  const span = encodeNativeCommand(nativeBindings.commandAbi, {
    kind: "ManageTroops",
    value: {
      kind: "Transfer",
      value: { source, target, amount, ...expected, expected_loadout: loadout ?? expected.expected_loadout },
    },
  });
  return game.answer({ kind: "ManageTroops", fields: {}, span }, chain, game.startsAt);
};

it("seats the whole army in an open slot of an ally's altar, then withdraws part of it into another army", () => {
  const game = LAB_SCENARIOS.deep!();
  const chain = chainOf(game);
  const spire = chain.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  const seat = { game_id: 1, structure_id: ALTAR, slot: 2 };
  const oaths = chain.require("ArmyProgress", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) }).oaths;

  chain.applyFacts(send(game, chain, army(BigInt(SPIRE_ARMY)), OPEN_SLOT, spire.troops.count) as never);

  expect(chain.require("Guard", seat).troops.count).toBe(spire.troops.count);
  expect(chain.require("GarrisonSlot", seat).home).toBe(spire.owner);
  expect(chain.require("Guard", seat).oaths).toBe(oaths);
  expect(chain.get("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) })).toBeUndefined();

  const ally = [...chain.inGame("ExplorerTroops", 1)][0]!;
  const withdrawn = 100n * RESOURCE_PRECISION_BIGINT;
  chain.applyFacts(send(game, chain, OPEN_SLOT, army(ally.explorer_id), withdrawn) as never);

  expect(chain.require("Guard", seat).troops.count).toBe(spire.troops.count - withdrawn);
  expect(chain.require("ExplorerTroops", { game_id: 1, explorer_id: ally.explorer_id }).troops.count).toBe(
    ally.troops.count + withdrawn,
  );
});

it("refuses a whole-army guard whose loadout commitment no longer matches, as the contract does", () => {
  const game = LAB_SCENARIOS.deep!();
  const chain = chainOf(game);
  const spire = chain.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  expect(() => send(game, chain, army(BigInt(SPIRE_ARMY)), OPEN_SLOT, spire.troops.count, "0")).toThrow(
    "Transfer outcome changed",
  );
});

it.each(["deep", "deep-spire-settling"] as const)("refuses in %s a command the Deep lab does not apply", (scenario) => {
  const game = LAB_SCENARIOS[scenario]!();
  expect(() => game.answer({ kind: "Research", fields: {}, span: [] }, chainOf(game), game.startsAt)).toThrow(
    "The Deep lab does not apply Research",
  );
});

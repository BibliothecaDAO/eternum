import { ResourcesIds, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { nativeResearchConstants as research } from "@bibliothecadao/eternum/game-client";
import { realmSlotKey } from "@bibliothecadao/eternum/troop-stamina";
import { expect, it } from "vitest";

import { chainOf, type LabCommand, type LabFact } from "@/testing/frontier/facts";
import { nonEmpty } from "@/testing/non-empty";
import { townScenario } from "./town-scenario";
import { scoutsScenario } from "./scouts-scenario";
import { researchScenario } from "./research-scenario";

const whole = (amount: number) => String(BigInt(amount) * RESOURCE_PRECISION_BIGINT);
const command = (kind: string, fields: Record<string, string>): LabCommand => ({ kind, fields, span: [] });
const researchOrder = (fields: Record<string, string>) => command("Research", fields);
const balance = (facts: LabFact[], resource: ResourcesIds) =>
  facts.find(
    ({ model, value }) =>
      model === "ResourceBalance" && (value as { resource_type: number }).resource_type === resource,
  )?.value as { balance: string } | undefined;
const held = (game: ReturnType<typeof researchScenario>, resource: ResourcesIds) =>
  game.store.get("ResourceBalance", { game_id: 1, entity_id: 7n, resource_type: resource })!.balance;

it("answers a deploy with a new army of the troops sent beside the realm, its troops and wheat paid", () => {
  const game = researchScenario();
  const wheat = held(game, ResourcesIds.Wheat);
  const chain = chainOf(game);
  const facts = game.answer(
    command("CreateExplorer", {
      structure_id: "7",
      slot: "1",
      category: "0",
      tier: "0",
      amount: whole(420),
      direction: "0",
    }),
    chain,
    game.startsAt + 30,
  );

  const army = facts.find(({ model }) => model === "ExplorerTroops")!.value as {
    explorer_id: string;
    owner: string;
    troops: { count: string };
  };
  expect([army.owner, army.troops.count]).toEqual(["7", whole(420)]);
  expect(army.troops).toMatchObject({ stamina: { Slot: 1 } });
  expect(facts.find(({ model }) => model === "ArmyDay")!.value).toMatchObject({
    explorer_id: army.explorer_id,
    day: 0,
  });
  expect(facts.find(({ model }) => model === "RealmSlot")!.value).toMatchObject({
    explorer_id: army.explorer_id,
    slot: 1,
  });
  expect(facts.find(({ model }) => model === "ArmyProgress")!.value).toMatchObject({
    explorer_id: army.explorer_id,
  });
  const tile = facts.find(({ model }) => model === "TileOccupancy")!.value as { entity_id: string };
  expect(tile.entity_id).toBe(army.explorer_id);
  expect(balance(facts, ResourcesIds.Knight)?.balance).toBe("0");
  expect(BigInt(balance(facts, ResourcesIds.Wheat)!.balance)).toBe(wheat - BigInt(whole(42)));
  chain.applyFacts(facts as never);
  const slotKey = realmSlotKey(
    chain.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(army.explorer_id) }),
    1,
  );
  const before = chain.require("RealmSlot", slotKey).stamina.amount;
  const moved = game.answer(
    { kind: "Move", fields: {}, span: ["0", army.explorer_id, "1", "1"] },
    chain,
    game.startsAt + 31,
  );
  chain.applyFacts(moved as never);
  const cost = chain.require("SliceRules", { game_id: 1 }).troop_stamina_config.stamina_travel_stamina_cost;
  expect(chain.require("RealmSlot", slotKey).stamina.amount).toBe(before - BigInt(cost));
  expect(chain.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(army.explorer_id) }).troops.stamina).toEqual(
    { Slot: 1 },
  );
});

it("answers a research with the row's next level and its Essence alone paid", () => {
  const game = researchScenario();
  const essence = held(game, ResourcesIds.Essence);
  const facts = game.answer(
    researchOrder({ structure_id: "7", row: String(research.FIELDS_RESEARCH) }),
    chainOf(game),
    game.startsAt,
  );
  expect(facts.find(({ model }) => model === "RealmResearch")!.value).toMatchObject({
    row: research.FIELDS_RESEARCH,
    level: 7,
  });
  expect(BigInt(balance(facts, ResourcesIds.Essence)!.balance)).toBe(essence - BigInt(whole(37_000)));
  expect(balance(facts, ResourcesIds.Labor)).toBeUndefined();
});

it("deploys an army with the realm's Stamina level and Oath slots of that moment", () => {
  const game = researchScenario({
    essence: 0,
    levels: { [research.STAMINA_RESEARCH]: 6, [research.OATH_SLOTS_RESEARCH]: 2 },
  });
  const facts = game.answer(
    command("CreateExplorer", {
      structure_id: "7",
      slot: "1",
      category: "0",
      tier: "0",
      amount: whole(420),
      direction: "0",
    }),
    chainOf(game),
    game.startsAt,
  );
  expect(facts.find(({ model }) => model === "ArmyStamina")!.value).toMatchObject({ level: 6 });
  expect(facts.find(({ model }) => model === "ArmyProgress")!.value).toMatchObject({ oath_slots: 3 });
});

it("answers native Paladin index 1 with Scouts and debits only their stock and wheat", () => {
  const game = scoutsScenario();
  const facts = game.answer(
    command("CreateExplorer", {
      structure_id: "7",
      slot: "0",
      category: "1",
      tier: "0",
      amount: whole(400),
      direction: "0",
    }),
    chainOf(game),
    game.startsAt,
  );
  expect(facts.find(({ model }) => model === "ExplorerTroops")!.value).toMatchObject({
    troops: { category: "Paladin", tier: "T1", count: whole(400) },
  });
  expect(balance(facts, ResourcesIds.Paladin)?.balance).toBe(whole(200));
  expect(balance(facts, ResourcesIds.Wheat)?.balance).toBe(whole(200));
  expect(balance(facts, ResourcesIds.Knight)).toBeUndefined();
  expect(nonEmpty(facts).find(({ model }) => model === "ArmyStamina")).toBeUndefined();
});

it("deploys Archers through the town recipe with the Rations discount", () => {
  const game = townScenario();
  const facts = game.answer(
    command("CreateExplorer", {
      structure_id: "7",
      slot: "0",
      category: "2",
      tier: "0",
      amount: whole(400),
      direction: "0",
    }),
    chainOf(game),
    game.startsAt,
  );
  expect(facts.find(({ model }) => model === "ExplorerTroops")!.value).toMatchObject({
    troops: { category: "Archer", tier: "T1", count: whole(400) },
  });
  expect(balance(facts, ResourcesIds.Archer)?.balance).toBe(whole(200));
  expect(balance(facts, ResourcesIds.Wheat)?.balance).toBe(whole(240));
  expect(balance(facts, ResourcesIds.Knight)).toBeUndefined();
});

it("keeps the troop kind a Doctrine level was bought for", () => {
  const game = researchScenario();
  const facts = game.answer(
    researchOrder({
      structure_id: "7",
      row: String(research.DOCTRINE_RESEARCH),
      troop: String(research.DOCTRINE_ARCHERS),
    }),
    chainOf(game),
    game.startsAt + 30,
  );
  const levels = facts
    .filter(({ model }) => model === "RealmResearch")
    .map(({ value }) => [(value as { row: number }).row, (value as { level: number }).level]);
  expect(levels).toEqual([
    [research.DOCTRINE_RESEARCH, 1],
    [research.DOCTRINE_KIND, research.DOCTRINE_ARCHERS],
  ]);
});

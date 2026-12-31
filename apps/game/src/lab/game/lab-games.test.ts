import { encodeNativeCommand } from "@bibliothecadao/provider";
import { nativeBindings } from "@/runtime/world/native-bindings";
import { guardTheTake, readArmyTransferLoadout } from "@/ui/features/frontier/troop-transfer-review";
import { HELD_SITE, siteId } from "./deep-scenario";
import { nonEmpty } from "@/testing/non-empty";
import { BuildingType, BUILDINGS_CENTER, RESOURCE_PRECISION, orderAspect, ordersOfAspect } from "@bibliothecadao/types";
import { expect, it, vi } from "vitest";

import {
  configManager,
  getBuildingQuantity,
  readDailyQuest,
  readRealmBoard,
  isInTheDark,
  readExpeditionRules,
  TileManager,
} from "@bibliothecadao/eternum";

import { identityClient } from "@/hooks/context/identity-session";
import { NEWEST_NOTE_LINE } from "@/shell/news/newest-note";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { layerArrivals } from "./ethereal-depths-scenario";
import { chainOf, wire } from "@/testing/frontier/facts";
import { installLabChain } from "./lab-chain";
import { LAB_SCENARIOS } from "./lab-games";

it("gives the actions benchmark a daily quest to open", () => {
  const game = LAB_SCENARIOS.actions!();
  expect(readDailyQuest(game.store, 1, 7, game.startsAt)?.day).toBe(0);
});

// Each lab game writes its facts over the spire's: a row written twice under two keys stops the game from opening.
// The settle game's player has no realm until they found it.
it.each(Object.keys(LAB_SCENARIOS))("builds the %s lab game", (name) => {
  const scenario = LAB_SCENARIOS[name]!();
  const chain = chainOf(scenario);
  if (name === "settle" || name.startsWith("aspect-settle")) {
    expect(chain.get("Structure", { game_id: 1, entity_id: 7 })).toBeUndefined();
    chain.applyFacts(
      scenario.answer(
        {
          kind: "SettleSeason",
          fields: {},
          span: name.startsWith("aspect-settle") ? ["10", "1", "0", String(ordersOfAspect(3)[0]!.orderId)] : [],
        },
        chain,
        scenario.startsAt,
      ) as never,
    );
  }
  if (name.startsWith("aspect-settle")) {
    expect(chain.require("HomeAspect", { game_id: 1, home: 7 }).aspect).toBe(3);
    expect(chain.require("AspectMembers", { game_id: 1, aspect: 3 }).members).toBe(1);
  }
  expect(chain.require("Structure", { game_id: 1, entity_id: 7 }).entity_id).toBe(7n);
  const tiles = TileManager.forStructure(chain, {} as never, 7);
  expect(tiles.isHexOccupied({ col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] })).toBe(true);
  if (readExpeditionRules(chain, 1))
    for (const [, army] of chain.entries("ExplorerTroops"))
      if (army.troops.count > 0n)
        expect(
          chain.get("ArmyDay", { game_id: 1, explorer_id: army.explorer_id }),
          `army ${army.explorer_id}`,
        ).toBeDefined();
});

it("gives a realm an Order of the Aspect it stands under, as founding does", () => {
  const chain = chainOf(LAB_SCENARIOS["stamina-wind"]!());
  const { aspect } = chain.require("HomeAspect", { game_id: 1, home: 7 });
  const { metadata } = chain.require("Structure", { game_id: 1, entity_id: 7 });
  expect(orderAspect(metadata.order)).toBe(aspect);
});

it("leaves the Starknet Bunker ask unseen only in the lab game whose scenario asks for it", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ shard: { chainId: "0x1" } }), { status: 200 })),
  );
  await installLabChain(LAB_SCENARIOS["bunker-ask"]!, Date.now());
  const { seen } = await identityClient.addOpeningProgress({}, null);
  expect(seen).toContain(NEWEST_NOTE_LINE);
  expect(seen).not.toContain("starknet-bunker-ask");
});

it("uncovers the arrivals down the Spire but leaves unoccupied ground in the Dark covered", () => {
  const scenario = LAB_SCENARIOS["ethereal-depths"]!();
  const chain = chainOf(scenario);
  const rules = readExpeditionRules(chain, 1)!;
  for (const at of nonEmpty(layerArrivals(chain, scenario.startsAt))) {
    expect(chain.require("TileOpt", { game_id: 1, alt: false, ...at }).data).not.toBe(0n);
  }
  const orphaned = [...chain.entries("TileOpt")].filter(
    ([, at]) => !at.alt && at.data !== 0n && isInTheDark(rules, at) && !chain.get("TileOccupancy", at),
  );
  expect(orphaned).toEqual([]);
});

it("covers the Dark when the army walks off its tile", () => {
  const scenario = LAB_SCENARIOS["rings-veil"]!();
  const chain = chainOf(scenario);
  const from = chain.entityOccupancy(1, SPIRE_ARMY)!;
  expect(chain.require("TileOpt", from).data).not.toBe(0n);
  chain.applyFacts(
    scenario.answer(
      { kind: "Move", fields: {}, span: ["0", String(SPIRE_ARMY), "1", "0"] },
      chain,
      scenario.startsAt,
    ) as never,
  );
  expect(chain.get("TileOccupancy", from)).toBeUndefined();
  expect(chain.require("TileOpt", from).data).toBe(0n);
});

it("reveals occupied tiles in the Dark in the layer sites view", () => {
  const chain = chainOf(LAB_SCENARIOS["layer-sites"]!());
  const rules = readExpeditionRules(chain, 1)!;
  const occupied = [...chain.entries("TileOccupancy")]
    .map(([, row]) => row)
    .filter((at) => !at.alt && isInTheDark(rules, at));
  for (const tile of nonEmpty(occupied)) expect(chain.require("TileOpt", tile).data).not.toBe(0n);
});

it("leaves no Oaths on the army slot after the whole army swears them to an empty guard", () => {
  const game = LAB_SCENARIOS["deep-take"]!();
  const chain = chainOf(game);
  const army = chain.require("ExplorerTroops", { game_id: 1, explorer_id: SPIRE_ARMY });
  const slot = chain.require("RealmSlot", { game_id: 1, structure_id: army.owner, slot: 0 });
  expect(slot.explorer_id).toBe(army.explorer_id);
  chain.applyFacts([
    {
      model: "ExplorerTroops",
      key: chain.wireKeyOf("ExplorerTroops", army)!,
      value: wire({ ...army, troops: { ...army.troops, stamina: { Slot: slot.slot } } }),
    },
  ] as never);
  const { loadout } = readArmyTransferLoadout(chain, 1, SPIRE_ARMY, game.startsAt)!;
  expect(loadout.oaths).toBeGreaterThan(0);
  const amount = army.troops.count;
  const { expectation } = guardTheTake({ kind: "army", count: Number(amount) / RESOURCE_PRECISION, loadout });
  const guard = { structure_id: siteId(HELD_SITE), slot: 0 };
  const span = encodeNativeCommand(nativeBindings.commandAbi, {
    kind: "ManageTroops",
    value: {
      kind: "Transfer",
      value: {
        source: { kind: "Explorer", value: army.explorer_id },
        target: { kind: "Guard", value: guard },
        amount,
        ...expectation,
      },
    },
  });
  chain.applyFacts(game.answer({ kind: "ManageTroops", fields: {}, span }, chain, game.startsAt) as never);
  expect(chain.require("Guard", { game_id: 1, ...guard }).oaths).toBe(loadout.oaths);
  expect(chain.require("RealmSlot", slot)).toMatchObject({ explorer_id: 0n, oaths: 0 });
});

it("counts and removes Farms and Stables on the same stores board", () => {
  const game = LAB_SCENARIOS.stores!();
  const chain = chainOf(game);
  configManager.setActiveGame(1);
  configManager.setStore(chain);
  const copies = (category: BuildingType) => getBuildingQuantity(7, category, chain, 1);
  const play = (kind: string, span: string[]) =>
    chain.applyFacts(game.answer({ kind, fields: {}, span }, chain, game.startsAt) as never);
  const farm = BuildingType.ResourceWheat;
  const stable = BuildingType.DonkeyStable;
  const raise = (category: BuildingType, side: number) =>
    play("CreateBuilding", ["0", "7", "2", String(side), String(side), String(category), "0", "0"]);
  const remove = (category: BuildingType) => {
    const realm = chain.require("Structure", { game_id: 1, entity_id: 7 });
    const building = readRealmBoard(chain, realm).plots.find((plot) => plot.category === category)!;
    play("DestroyBuilding", ["0", "7", "0", String(building.col), String(building.row)]);
  };
  expect([copies(farm), copies(stable)]).toEqual([1, 0]);
  raise(farm, 0);
  raise(stable, 1);
  expect([copies(farm), copies(stable)]).toEqual([2, 1]);
  remove(farm);
  expect([copies(farm), copies(stable)]).toEqual([1, 1]);
  remove(stable);
  expect([copies(farm), copies(stable)]).toEqual([1, 0]);
});

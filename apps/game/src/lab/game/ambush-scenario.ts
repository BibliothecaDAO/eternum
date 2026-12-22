import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";
import { ResourcesIds, RESOURCE_PRECISION_BIGINT, StructureType, TroopType } from "@bibliothecadao/types";

import {
  labBattleEvent,
  labBattleSide,
  type LabCommand,
  type LabFact,
  type LabScenario,
  wire,
} from "@/testing/frontier/facts";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";

import { actionsScenario, exploreTile } from "./actions-scenario";
import { siteAt } from "./after-battle-scenario";
import { troopStock } from "./troop-stock";

type Hex = { col: number; row: number };
type Army = NativeRows["ExplorerTroops"];
type AmbushEnd = "survived" | "won" | "lost";

interface Ambush {
  army: Army;
  site: number;
  tile: Hex;
  guard: Army["troops"];
  armyAfter: bigint;
  guardAfter: bigint;
  player: string;
  now: number;
}

const ENDS: readonly AmbushEnd[] = ["survived", "won", "lost"];
const FIRST_SITE = 9_501;
const GUARD_TROOPS = 900n * RESOURCE_PRECISION_BIGINT;
const GUARD_LEFT = 300n * RESOURCE_PRECISION_BIGINT;
const CAMP_PAY = 4_800n * RESOURCE_PRECISION_BIGINT;
const TROOPS_LOST = 40n * RESOURCE_PRECISION_BIGINT;

export const ambushScenario = (armyCategory: TroopType, foeCategory: TroopType): LabScenario => {
  const actions = actionsScenario();
  armTheArmy(actions.store, armyCategory);
  let explores = 0;
  return {
    ...actions,
    answer: (command, chain, now) => {
      if (command.kind !== "Explore") return actions.answer(command, chain, now);
      const ends = ENDS[explores % ENDS.length]!;
      const site = FIRST_SITE + explores;
      explores += 1;
      return exploreIntoAnAmbush(command, chain, { ends, site, foeCategory, player: actions.player, now });
    },
  };
};

const armTheArmy = (store: NativeFactStore, category: TroopType) => {
  const army = armyOn(store);
  const recipe = category === TroopType.Archer ? troopStock(store, army.owner, ResourcesIds.Archer, 0n) : [];
  store.applyFacts([armyFact(store, { ...army, troops: { ...army.troops, category } }), ...recipe] as never);
};

const exploreIntoAnAmbush = (
  command: LabCommand,
  chain: NativeFactStore,
  met: { ends: AmbushEnd; site: number; foeCategory: TroopType; player: string; now: number },
): LabFact[] => {
  const explored = exploreTile(command, chain, met.now).filter(({ model }) => model !== "TileOccupancy");
  const army = armyOn(chain);
  const { col, row } = explored[0]!.value as Hex;
  const ambush: Ambush = {
    ...met,
    army,
    tile: { col, row },
    guard: { ...army.troops, category: met.foeCategory, count: GUARD_TROOPS },
    armyAfter: met.ends === "lost" ? 0n : army.troops.count - TROOPS_LOST,
    guardAfter: met.ends === "won" ? 0n : GUARD_LEFT,
  };
  const battle = ambushBattle(ambush);
  if (met.ends === "lost") return [...explored, ...foeStanding(chain, ambush), ...armyFallen(chain), battle];
  const survivor = armyLessItsLosses(chain, explored, ambush);
  return met.ends === "won"
    ? [...survivor, ...campCleared(chain, ambush), battle]
    : [...survivor, ...foeStanding(chain, ambush), battle];
};

const armyOn = (store: NativeFactStore) =>
  store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });

const armyFact = (store: NativeFactStore, army: Army): LabFact => ({
  model: "ExplorerTroops",
  key: store.wireKeyOf("ExplorerTroops", army)!,
  value: wire(army),
});

const armyLessItsLosses = (chain: NativeFactStore, explored: LabFact[], { army, armyAfter }: Ambush): LabFact[] => {
  const paid = explored.find(({ model }) => model === "ExplorerTroops")?.value as { troops: object } | undefined;
  const after = wire({ ...army, troops: { ...army.troops, count: armyAfter } }) as { troops: { count: unknown } };
  const troops = { ...after.troops, ...paid?.troops, count: after.troops.count };
  return [
    ...explored.filter(({ model }) => model !== "ExplorerTroops"),
    { ...armyFact(chain, army), value: { ...after, troops } },
  ];
};

const armyFallen = (chain: NativeFactStore): LabFact[] => [
  {
    model: "TileOccupancy",
    key: chain.wireKeyOf("TileOccupancy", chain.entityOccupancy(1, SPIRE_ARMY)!)!,
    value: null,
  },
  { ...armyFact(chain, armyOn(chain)), value: null },
  { model: "ArmyDay", key: chain.wireKeyOf("ArmyDay", { game_id: 1, explorer_id: SPIRE_ARMY })!, value: null },
];

const foeStanding = (chain: NativeFactStore, { site, tile, guard, guardAfter }: Ambush): LabFact[] =>
  siteAt(chain, tile, { ...guard, count: guardAfter }, StructureType.Camp).map(({ model, key, value }) => ({
    model,
    key: `${key}${site.toString(16)}`,
    value: { ...(value as object), [model === "Guard" ? "structure_id" : "entity_id"]: String(site) },
  }));

const campCleared = (chain: NativeFactStore, { army, site, tile, player, now }: Ambush): LabFact[] => {
  const reward = { resource_type: ResourcesIds.Essence, amount: CAMP_PAY };
  const essence = { game_id: 1, entity_id: army.owner, resource_type: ResourcesIds.Essence };
  const held = chain.get("ResourceBalance", essence)?.balance ?? 0n;
  return [
    {
      model: "ExpeditionSite",
      key: `0x72${site.toString(16)}`,
      value: wire({
        game_id: 1,
        entity_id: site,
        category: StructureType.Camp,
        initial_guard_count: GUARD_TROOPS,
        alt: false,
        ...tile,
        clear: { explorer_id: army.explorer_id, home_id: army.owner, reward },
      }),
    },
    {
      model: "ResourceBalance",
      key: chain.wireKeyOf("ResourceBalance", essence) ?? `0xe55e${site.toString(16)}`,
      value: wire({ ...essence, balance: held + CAMP_PAY }),
    },
    {
      model: "StoryEvent",
      key: `payout-${site}`,
      value: wire({
        version: 1,
        game_id: 1,
        owner: player,
        entity_id: army.owner,
        tx_hash: "0x0",
        story: {
          SitePayout: {
            structure_id: army.owner,
            explorer_id: army.explorer_id,
            site_id: site,
            category: StructureType.Camp,
            reward,
          },
        },
        timestamp: now,
      }),
    },
  ];
};

const ambushBattle = ({ army, site, tile, guard, armyAfter, guardAfter, player, now }: Ambush): LabFact =>
  labBattleEvent({
    attackerId: site,
    defenderId: army.explorer_id,
    attackerOwner: 0,
    defenderOwner: army.owner,
    winnerId: guardAfter === 0n ? army.owner : armyAfter === 0n ? site : 0,
    coord: { x: tile.col, y: tile.row },
    attacker: labBattleSide("0x0", guard, guard.count, guardAfter),
    defender: labBattleSide(player, army.troops, army.troops.count, armyAfter),
    timestamp: now,
  });

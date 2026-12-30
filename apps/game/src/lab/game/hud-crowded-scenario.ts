import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { ResourcesIds, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";

import { type LabFact, type LabScenario, wire } from "@/testing/frontier/facts";
import { withBoonToday } from "@/lab/game/boon-scenario";
import { labQuestRulesFact } from "@/lab/game/quest-scenario";
import { spireScenario } from "@/lab/game/spire-scenario";
import { staminaScenario } from "@/lab/game/stamina-scenario";
import { asEmpire } from "./reinforce-scenario";

const DEPLOY_STOCK = 999_999n;
const DEPLOY_CAP_SCALE = 1_000;
const CROWDED_ARMIES = [202, 203, 204, 205, 206];
const CROWDED_TROOPS = [9_850n, 6_120n, 8_400n, 5_300n, 4_910n];
const CROWDED_STOCKS = [
  [ResourcesIds.Essence, 108_400n],
  [ResourcesIds.Labor, 142_800n],
  [ResourcesIds.Wheat, 128_500n],
] as const;

export const hudDeployScenario = (): LabScenario => {
  const scenario = spireScenario();
  const { store } = scenario;
  store.applyFacts([
    withoutDeployCap(store),
    stock(store, ResourcesIds.Knight, DEPLOY_STOCK),
    stock(store, ResourcesIds.Wheat, DEPLOY_STOCK * 100n),
  ] as never);
  return scenario;
};

const withoutDeployCap = (store: NativeFactStore): LabFact => {
  const rules = store.require("SliceRules", { game_id: 1 });
  const caps = { ...rules.troop_limit_config };
  for (const level of ["settlement", "city", "kingdom", "empire"] as const)
    caps[`${level}_deployment_cap`] = caps[`${level}_deployment_cap`] * DEPLOY_CAP_SCALE;
  return {
    model: "SliceRules",
    key: store.wireKeyOf("SliceRules", { game_id: 1 })!,
    value: wire({ ...rules, troop_limit_config: caps }),
  };
};

export const hudCrowdedScenario = (): LabScenario => {
  const scenario = asEmpire(staminaScenario({}));
  const { store } = scenario;
  CROWDED_ARMIES.forEach((explorerId, index) =>
    store.applyFacts(armyLike(store, explorerId, index + 1, CROWDED_TROOPS[index]) as never),
  );
  store.applyFacts(CROWDED_STOCKS.map(([resource, amount]) => stock(store, resource, amount)) as never);
  store.applyFacts([labQuestRulesFact()]);
  return withBoonToday(scenario, {
    boon: "Hunter",
    banes: [
      { kind: "Traveller", sender: 1 },
      { kind: "Worker", sender: 3 },
      { kind: "Warrior", sender: 4 },
    ],
  });
};

const armyLike = (store: NativeFactStore, explorerId: number, slot: number, troops: bigint): LabFact[] => {
  const [troopsKey, army] = [...store.entries("ExplorerTroops")].find(
    ([, row]) => row.explorer_id === BigInt(SPIRE_ARMY),
  )!;
  const tile = nearestOpenLand(store, store.entityOccupancy(1, SPIRE_ARMY)!);
  return [
    {
      model: "ExplorerTroops",
      key: `${troopsKey}${explorerId}`,
      value: wire({
        ...army,
        explorer_id: explorerId,
        troops: { ...army.troops, count: troops * RESOURCE_PRECISION_BIGINT, stamina: { Slot: slot } },
      }),
    },
    armySlot(store, army.owner, slot, explorerId),
    ...["ArmyDay", "ArmyProgress", "ArmyCombat"].flatMap((model) => sameAsSpireArmy(store, model, explorerId)),
    {
      model: "TileOccupancy",
      key: `0x5b${explorerId}`,
      value: { game_id: 1, alt: false, ...tile, entity_id: explorerId, category: 15, is_structure: false },
    },
  ];
};

const nearestOpenLand = (store: NativeFactStore, from: { col: number; row: number }) => {
  const taken = new Set([...store.entries("TileOccupancy")].map(([, row]) => `${row.col},${row.row}`));
  const distance = ({ col, row }: { col: number; row: number }) => Math.abs(col - from.col) + Math.abs(row - from.row);
  const open = [...store.entries("TileOpt")]
    .map(([, row]) => row)
    .filter((row) => !row.alt && !taken.has(`${row.col},${row.row}`))
    .sort((a, b) => distance(a) - distance(b))[0];
  if (!open) throw new Error("The lab finds no open land for the crowded HUD's armies");
  return { col: open.col, row: open.row };
};

const armySlot = (store: NativeFactStore, home: bigint, slot: number, explorerId: number): LabFact => {
  const [firstKey, first] = [...store.entries("RealmSlot")].find(
    ([, row]) => row.structure_id === home && row.slot === 0,
  )!;
  const held = [...store.entries("RealmSlot")].find(([, row]) => row.structure_id === home && row.slot === slot);
  return {
    model: "RealmSlot",
    key: held?.[0] ?? `${firstKey}${slot}`,
    value: wire({ ...first, slot, explorer_id: explorerId }),
  };
};

const sameAsSpireArmy = (store: NativeFactStore, model: string, explorerId: number): LabFact[] => {
  const row = store.get(model as never, { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) } as never);
  return row
    ? [{ model, key: `0x5c${model.length}${explorerId}`, value: wire({ ...(row as object), explorer_id: explorerId }) }]
    : [];
};

const stock = (store: NativeFactStore, resource: ResourcesIds, amount: bigint): LabFact => {
  const keys = { game_id: 1, entity_id: 7, resource_type: resource };
  return {
    model: "ResourceBalance",
    key: store.wireKeyOf("ResourceBalance", keys) ?? `0x5d${resource}`,
    value: wire({ ...keys, balance: amount * RESOURCE_PRECISION_BIGINT }),
  };
};

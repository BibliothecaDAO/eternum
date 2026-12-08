import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { dayOf, readExpeditionRules } from "@bibliothecadao/eternum";
import { nativeBaneConstants, nativeRaceConstants, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { ResourcesIds, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";

import { type LabFact, type LabScenario, wire } from "@/testing/frontier/facts";
import { withWorldBane } from "@/testing/frontier/bane-scenario";
import { raceRules } from "@/testing/frontier/race-scenario";
import { besideOnOpenLand } from "@/testing/frontier/spire-scenario";
import { empireArmiesScenario } from "./reinforce-scenario";

const CROWDED_ARMIES = [202, 203, 204, 205, 206];
const CROWDED_TROOPS = [9_850n, 6_120n, 8_400n, 5_300n, 4_910n];
const CROWDED_STOCKS = [
  [ResourcesIds.Essence, 108_400n],
  [ResourcesIds.Labor, 142_800n],
  [ResourcesIds.Wheat, 128_500n],
] as const;

export const hudCrowdedScenario = (): LabScenario => {
  const scenario = empireArmiesScenario();
  const { store } = scenario;
  CROWDED_ARMIES.forEach((explorerId, index) =>
    store.applyFacts(armyLike(store, explorerId, index + 1, CROWDED_TROOPS[index]) as never),
  );
  store.applyFacts([
    ...CROWDED_STOCKS.map(([resource, amount]) => stock(store, resource, amount)),
    ...triumphToday(scenario),
  ] as never);
  return withWorldBane(scenario, nativeBaneConstants.ASH_FALL);
};

const armyLike = (store: NativeFactStore, explorerId: number, slot: number, troops: bigint): LabFact[] => {
  const [troopsKey, army] = [...store.entries("ExplorerTroops")].find(
    ([, row]) => row.explorer_id === BigInt(SPIRE_ARMY),
  )!;
  const tile = besideOnOpenLand(store, store.entityOccupancy(1, SPIRE_ARMY)!);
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

const armySlot = (store: NativeFactStore, home: bigint, slot: number, explorerId: number): LabFact => {
  const [firstKey, first] = [...store.entries("ArmySlot")].find(
    ([, row]) => row.structure_id === home && row.slot === 0,
  )!;
  const held = [...store.entries("ArmySlot")].find(([, row]) => row.structure_id === home && row.slot === slot);
  return {
    model: "ArmySlot",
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

const triumphToday = ({ store, startsAt }: LabScenario): LabFact[] => {
  const { index: day } = dayOf(readExpeditionRules(store, 1)!, startsAt)!;
  const aspect = store.get("HomeAspect", { game_id: 1, home: 7 })?.aspect ?? 1;
  return [
    { model: "RaceRules", key: "0x5e1", value: wire(raceRules()) },
    { model: "HomeAspect", key: "0x5e2", value: { game_id: 1, home: "7", aspect } },
    {
      model: "TriumphDay",
      key: "0x5e3",
      value: { game_id: 1, aspect, stage: nativeRaceConstants.SECOND_WIND_STAGE, day },
    },
  ];
};

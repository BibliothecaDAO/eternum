import { dayOf, readExpeditionRules } from "@bibliothecadao/eternum";
import type { BoonKind, NativeFactStore } from "@bibliothecadao/eternum/game-client";
import type { GameSyncFact } from "@bibliothecadao/eternum/game-sync";
import type { AspectId } from "@bibliothecadao/types";

import type { LabScenario } from "@/testing/frontier/facts";

import { frontierSeasonOnePreset } from "../../../../../config/source/frontier/season-one";
import { questScenario } from "./quest-scenario";
import { withRealmEconomy } from "./day-end-scenario";
import { homeCampBesideArmy } from "./site-effects-scenario";
import { staminaScenario } from "./stamina-scenario";

const OWN_HOME = 7;
const OWN_ASPECT: AspectId = 2;

export interface LabBoonDay {
  boon?: BoonKind;
  banes?: readonly { kind: BoonKind; sender: AspectId }[];
}

export const boonDayFacts = (
  store: NativeFactStore,
  aspect: number,
  day: number,
  { boon, banes = [] }: LabBoonDay,
): GameSyncFact[] => {
  const { boons } = frontierSeasonOnePreset;
  return [
    {
      model: "BoonRules",
      key: store.wireKeyOf("BoonRules", { game_id: 1 }) ?? "0xb30",
      value: {
        game_id: 1,
        traveller_percent: boons.travellerPercent,
        hunter_percent: boons.hunterPercent,
        worker_percent: boons.workerPercent,
        warrior_percent: boons.warriorPercent,
      },
    },
    {
      model: "BoonDay",
      key: store.wireKeyOf("BoonDay", { game_id: 1, aspect, day }) ?? `0xb4${aspect}${day.toString(16)}`,
      value: { game_id: 1, aspect, day, boon: boon ?? null, banes },
    },
  ];
};

export function withBoonToday(scenario: LabScenario, today: LabBoonDay): LabScenario {
  const { store, startsAt } = scenario;
  const { index: day } = dayOf(readExpeditionRules(store, 1)!, startsAt)!;
  const held = store.get("HomeAspect", { game_id: 1, home: OWN_HOME });
  const aspect = held?.aspect ?? OWN_ASPECT;
  store.applyFacts([
    ...(held ? [] : [{ model: "HomeAspect", key: "0xb32", value: { game_id: 1, home: OWN_HOME, aspect } }]),
    ...boonDayFacts(store, aspect, day, today),
  ] as never);
  return scenario;
}

export function workerBaneScenario(): LabScenario {
  const scenario = questScenario();
  withRealmEconomy(scenario.store);
  return withBoonToday(scenario, { banes: [{ kind: "Worker", sender: 1 }] });
}

export function warriorBaneScenario(): LabScenario {
  const scenario = staminaScenario({});
  scenario.store.applyFacts(homeCampBesideArmy(scenario.store) as never);
  return withBoonToday(scenario, { banes: [{ kind: "Warrior", sender: 3 }] });
}

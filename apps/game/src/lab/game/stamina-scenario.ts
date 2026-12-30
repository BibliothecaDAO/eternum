import { dayAtIndex, readExpeditionRules } from "@bibliothecadao/eternum";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { chainOf, wire, type LabFact, type LabScenario } from "@/testing/frontier/facts";
import { upkeepScenario } from "./upkeep-scenario";
import { raceGoal } from "./race-scenario";
import { boonDayFacts, type LabBoonDay } from "./boon-scenario";

const BOON_DAY = 3;
const ASPECT = 1;

export function staminaScenario(today: LabBoonDay): LabScenario {
  const scenario = upkeepScenario();
  const store = chainOf(scenario);
  const calendar = readExpeditionRules(store, 1)!;
  const day = dayAtIndex(calendar, BOON_DAY);
  const elapsed = day.start - calendar.startMainAt;
  const startsAt = scenario.startsAt + elapsed;
  const rowOffset = BOON_DAY * 4 * calendar.spacing;
  const facts: LabFact[] = [];
  const relocated: LabFact[] = [];
  for (const model of ["TileOpt", "TileOccupancy"] as const) {
    for (const [key, row] of store.entries(model)) {
      if (!row.alt) {
        relocated.push({ model, key, value: null });
        facts.push({ model, key, value: wire({ ...row, row: row.row + rowOffset }) });
      }
    }
  }
  for (const [key, row] of store.entries("ArmyDay"))
    facts.push({ model: "ArmyDay", key, value: wire({ ...row, day: BOON_DAY }) });
  for (const [key, row] of store.entries("RealmSlot")) {
    relocated.push({ model: "RealmSlot", key, value: null });
    facts.push({
      model: "RealmSlot",
      key,
      value: wire({
        ...row,
        day: BOON_DAY,
        stamina: { ...row.stamina, settled_at: startsAt - 60 },
      }),
    });
  }
  const rules = store.require("SliceRules", { game_id: 1 });
  const army = store.require("ExplorerTroops", { game_id: 1, explorer_id: SPIRE_ARMY });
  facts.push(
    {
      model: "SliceRules",
      key: store.wireKeyOf("SliceRules", { game_id: 1 })!,
      value: wire({
        ...rules,
        tick_config: { ...rules.tick_config, armies_tick_in_seconds: 60 },
        troop_stamina_config: { ...rules.troop_stamina_config, stamina_gain_per_tick: 20 },
      }),
    },
    {
      model: "HomeAspect",
      key: store.wireKeyOf("HomeAspect", { game_id: 1, home: army.owner }) ?? "0xd01",
      value: wire({ game_id: 1, home: army.owner, aspect: ASPECT }),
    },
    ...boonDayFacts(store, ASPECT, BOON_DAY, today),
    { model: "RaceGoal", key: "0xd05", value: wire(raceGoal()) },
  );
  store.applyFacts(relocated as never);
  store.applyFacts(facts as never);
  store.setSnapshot({ gameId: 1, actor: scenario.player, complete: true, timestamp: startsAt });
  return {
    ...scenario,
    store,
    startsAt,
    opensOn: { ...scenario.opensOn, row: scenario.opensOn.row + rowOffset },
    startDevice: () => window.localStorage.setItem(`frontier.day-done.1.${scenario.player}`, "1"),
  };
}

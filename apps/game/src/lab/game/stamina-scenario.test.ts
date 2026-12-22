import { expect, it } from "vitest";
import { resolveExplorerTroops, staminaAt, affordableAt } from "@bibliothecadao/eternum/troop-stamina";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { chainOf } from "@/testing/frontier/facts";
import type { LabBoonDay } from "./boon-scenario";
import { staminaScenario } from "./stamina-scenario";

const boon = "Traveller" as const;
const banes = [{ kind: boon, sender: 2 }] as const;

it.each([
  [{}, 60, 240],
  [{ boon }, 65, 180],
  [{ banes }, 55, 340],
  [{ boon, banes }, 60, 240],
] as readonly [LabBoonDay, number, number][])(
  "shows the army's bar and the exact second it is full on a day of %o",
  (today, amount, seconds) => {
    const scenario = staminaScenario(today);
    const chain = chainOf(scenario);
    const army = chain.require("ExplorerTroops", { game_id: 1, explorer_id: SPIRE_ARMY });
    const troops = resolveExplorerTroops(chain, army)!;
    const rules = chain.require("SliceRules", { game_id: 1 }).troop_stamina_config;
    expect(staminaAt(troops, scenario.startsAt, rules, 60).amount).toBe(BigInt(amount));
    expect(affordableAt(troops, scenario.startsAt, rules, 60, 140)).toBe(scenario.startsAt + seconds);
  },
);

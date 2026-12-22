import { nativeResearchConstants as research, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { nextResearchLevel, readResearchRow, researchLevel } from "@bibliothecadao/eternum";
import { RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { frontierSeasonOnePreset } from "../../../../../../../config/source/frontier/season-one";

const HOME = 7;

export const researchedFact = (row: number, level: number, home: number | bigint = HOME) => ({
  model: "RealmResearch",
  key: `0x5ea${home.toString(16)}${row}`,
  value: { game_id: 1, structure_id: String(home), row, level },
});

export const spireLoreFact = (home: number | bigint = HOME) =>
  researchedFact(research.LORE_RESEARCH, research.LORE_SPIRES, home);

export function researchRulesFact() {
  const rules = frontierSeasonOnePreset.researchRules;
  return {
    model: "ResearchRules",
    key: "0x5eb",
    value: {
      game_id: 1,
      first_essence: rules.firstEssence.map((essence) => String(BigInt(essence) * RESOURCE_PRECISION_BIGINT)),
      doctrine_step_bps: rules.doctrineStepBps,
      homecoming_step_bps: rules.homecomingStepBps,
      rows: rules.rows.map(({ row, opensAt, lastLevel, ladder }) => ({
        row,
        opens_at: opensAt,
        last_level: lastLevel,
        ladder,
      })),
    },
  };
}

export function nextResearch(store: NativeFactStore, home: bigint, row: number): { level: number; essence: bigint } {
  const rule = readResearchRow(store, 1, row);
  const held = researchLevel(store, 1, home, row);
  if (!rule || held === undefined) throw new Error(`Research row ${row} is not known yet`);
  const level = nextResearchLevel(rule, held);
  if (level === undefined) throw new Error("Research row is complete");
  return { level, essence: rule.essence(level) };
}

export const armyStaminaFact = (explorerId: number | bigint, level: number) => ({
  model: "ArmyStamina",
  key: `0x5ec${explorerId.toString(16)}`,
  value: { game_id: 1, explorer_id: String(explorerId), level },
});

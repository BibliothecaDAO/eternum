export const CONTRACT_LINES = [
  { key: "daysPerBag", file: "day_schedule.cairo", source: "pub const DAYS_PER_BAG: u64 = 5;", value: 5 },
  { key: "unitsPerBag", file: "day_schedule.cairo", source: "pub const UNITS_PER_BAG: u64 = 20;", value: 20 },
  {
    key: "relicSecondsPerRank",
    file: "balance/rules.cairo",
    source: "pub const RELIC_SECONDS_PER_RANK: u32 = 1800;",
    value: 1800,
  },
  { key: "armyRelicSlots", file: "army_relics.cairo", source: "pub const RELIC_KIND_COUNT: u8 = 5;", value: 5 },
  { key: "castleLaborStep", file: "logic/resources.cairo", source: "rate *= 2;", value: 2 },
  { key: "questLevelStep", file: "quests.cairo", source: "multiplier *= 2;", value: 2 },
  {
    key: "herdGuardMultiplier",
    file: "expeditions.cairo",
    source: "Some(ResourceAmount { resource_type: WHEAT, amount: site.initial_guard_count * 4 })",
    value: 4,
  },
  { key: "oathDrawCount", file: "oaths.cairo", source: "for index in 0_u8..3 {", value: 3 },
  {
    key: "combatBetaTenths",
    file: "combat.cairo",
    source: "return FixedTrait::new_unscaled(2, false) / FixedTrait::new_unscaled(10, false);",
    value: 2,
  },
  {
    key: "blitzTiredDefenderPercent",
    file: "combat.cairo",
    source: "BRAVO_STAMINA_DAMAGE_MULTIPLIER = Self::_combat_percent_multiplier(70);",
    value: 70,
  },
  {
    key: "blitzKnightOnGuardPercent",
    file: "combat.cairo",
    source: "ALPHA_DAMAGE_DEALT *= Self::_combat_percent_multiplier(115);",
    value: 115,
  },
  {
    key: "blitzGuardingKnightPercent",
    file: "combat.cairo",
    source: `            ALPHA_DAMAGE_DEALT *= Self::_combat_percent_multiplier(85);
        }
        if context.attacker_is_structure_guard && alpha.category == TroopType::Knight {
            BRAVO_DAMAGE_DEALT *= Self::_combat_percent_multiplier(85);`,
    value: 85,
  },
] as const;

export const CONTRACT = Object.fromEntries(CONTRACT_LINES.map(({ key, value }) => [key, value])) as Record<
  (typeof CONTRACT_LINES)[number]["key"],
  number
>;

import { buildingName, formatPercent, sharedWords, TroopType } from "@bibliothecadao/types";
import { oathBit } from "@bibliothecadao/eternum";
import { nativeOathConstants as oaths } from "@bibliothecadao/eternum/game-client";
import { afterEach, describe, expect, it } from "vitest";

import release from "../../../../../../../contracts/l3/world-native/schema/release-definition.json";
import { drawPart } from "@/testing/drawn-part";
import { hudLook } from "@/three/ui/hud-look";
import { words } from "@/ui/design-system/kit/words";
import { oathName, oathRule } from "../army/oath-details";
import { troopTraits } from "../deploy/troop-figures";
import { PRESET_TROOP_FIGURES } from "../research/progression-fixture";
import { buildingForTroop } from "./troop-traits-card";
import type { UnitDetailsSubject } from "./unit-details";
import { unitDetailsCard } from "./unit-details-screen";

const look = hudLook("frontier", true);
let clear: (() => void) | undefined;
afterEach(() => clear?.());

const drawn = (subject: UnitDetailsSubject): HTMLElement => {
  clear?.();
  const part = drawPart(look, unitDetailsCard(subject, look));
  clear = part.clear;
  return part.surface;
};

const unitOf = (category: TroopType): UnitDetailsSubject => ({
  role: "player",
  name: sharedWords.frontierTroopNames[category].other,
  art: "knight-t1",
  category,
  strength: 2_000,
  figures: PRESET_TROOP_FIGURES,
});

const saysNoRawSigns = (said: string) => {
  expect(said).not.toMatch(/full damage|hits together/i);
  expect(said).not.toContain("· -");
  expect(said).not.toContain("—");
};

describe("a unit's details", () => {
  it.each([TroopType.Knight, TroopType.Archer, TroopType.Paladin])(
    "tell a player's %s by class, traits and the building that trains it",
    (category) => {
      const said = drawn(unitOf(category)).textContent ?? "";
      const traits = troopTraits(category);
      const headline = words.unitDetails.headline(traits, PRESET_TROOP_FIGURES);
      expect(said).toContain(words.unitDetails.classUnit(traits.mark));
      if (headline) expect(said).toContain(headline);
      expect(said).toContain(words.unitDetails.strikeRule[traits.mark]);
      expect(said.includes(words.unitDetails.rows.damage)).toBe(Boolean(traits.damageCut));
      if (traits.damageCut)
        expect(said).toContain(words.troopTrait.damageValue(traits.damageCut, PRESET_TROOP_FIGURES));
      expect(said).toContain(buildingName(buildingForTroop(category), true));
      saysNoRawSigns(said);
    },
  );

  it.each([
    { role: "beast", category: TroopType.Archer, against: TroopType.Knight, mark: "bow", matchup: "defender" },
    { role: "deepBeast", category: TroopType.Knight, against: TroopType.Archer, mark: "blade", matchup: "attacker" },
    {
      role: "enemyGuard",
      category: TroopType.Knight,
      against: TroopType.Knight,
      mark: "blade",
      matchup: "simultaneous",
    },
  ] as const)("tell a $role by role, class and who strikes first", ({ role, category, against, mark, matchup }) => {
    const said = drawn({ ...unitOf(category), role, name: "Vex", vsCategory: against }).textContent ?? "";
    expect(said).toContain("Vex");
    expect(said).toContain(words.combatMark[mark]);
    expect(said).toContain(words.unitDetails.role[role]);
    expect(said).toContain(words.unitDetails.matchup[matchup]);
    saysNoRawSigns(said);
  });

  it("read a held Enlightenment as its share of the game's own regen, and Perfection's loss limit after an if", () => {
    const { troop_stamina_config, tick_config } = release.definition.rules;
    const staminaPerSecond = troop_stamina_config.stamina_gain_per_tick / tick_config.armies_tick_in_seconds;
    const card = drawn({
      ...unitOf(TroopType.Knight),
      oaths: oathBit(oaths.ENLIGHTENMENT) | oathBit(oaths.PERFECTION),
      oathBase: { staminaPerSecond, clockScale: 1 },
    });
    const rowOf = (oath: number) => card.querySelector(`[data-unit-oath="${oath}"]`)?.textContent;
    expect(rowOf(oaths.ENLIGHTENMENT)).toBe(
      `${oathName(oaths.ENLIGHTENMENT)}${formatPercent(oaths.ENLIGHTENMENT_REGEN_STAMINA / 3600 / staminaPerSecond, { signed: true })} ${words.pickEffect.oathStaminaRegen}${oathRule(oaths.ENLIGHTENMENT)}`,
    );
    expect(rowOf(oaths.PERFECTION)).toBe(
      `${oathName(oaths.PERFECTION)}${formatPercent((oaths.PERFECTION_PAY_PERCENT - 100) / 100, { signed: true })} ${words.pickEffect.siteRewardsUnderLoss(formatPercent(oaths.PERFECTION_LOSS_PERCENT / 100))}${oathRule(oaths.PERFECTION)}`,
    );
  });

  it("show an army's own reveal and attack stamina", () => {
    const said = drawn({ ...unitOf(TroopType.Knight), staminaCosts: { reveal: 10, attack: 15 } }).textContent;
    expect(said).toContain(words.unitDetails.staminaPerTile(10));
    expect(said).toContain(words.unitDetails.staminaCost(15));
  });
});

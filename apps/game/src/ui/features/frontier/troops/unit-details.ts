import type { ReactNode } from "react";

import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { words, type TroopFigures } from "@/ui/design-system/kit/words";
import { resolveFirstStrike, troopMark } from "@bibliothecadao/eternum";
import { buildingName, formatExact, type TroopType } from "@bibliothecadao/types";

import { type ArmyStaminaCosts, troopTraits } from "../deploy/troop-figures";
import type { PickEffectBase } from "../pick-effect-format";
import type { GuardRelicKind } from "../relics/relic-catalog";
import { combatMarkOf } from "../sites/combat-mark";
import { buildingForTroop } from "./troop-traits-card";

export type UnitDetailsRole = keyof typeof words.unitDetails.role;

const ROLE_META = {
  player: { enemy: false, guard: false },
  ownGuard: { enemy: false, guard: true },
  allyGuard: { enemy: false, guard: true },
  beast: { enemy: true, guard: false },
  deepBeast: { enemy: true, guard: false },
  enemyGuard: { enemy: true, guard: true },
  enemyArmy: { enemy: true, guard: false },
} as const satisfies Record<UnitDetailsRole, { enemy: boolean; guard: boolean }>;

interface UnitDetailsRow {
  label: string;
  value: string;
  tone?: "good" | "warn" | "bad";
}

export type UnitRelicBoost =
  | { kind: GuardRelicKind; percentBps: number; secondsLeft: number }
  | { kind: "Antidote"; rank: number; secondsLeft: number };

export interface UnitDetailsSubject {
  role: UnitDetailsRole;
  name: string;
  art: IconMeaning;
  category: TroopType;
  strength?: number;
  cap?: number;
  figures?: TroopFigures;
  staminaCosts?: ArmyStaminaCosts;
  vsCategory?: TroopType;
  oaths?: number;
  oathBase?: PickEffectBase;
  relics?: readonly UnitRelicBoost[];
  occupiedOwnSlot?: boolean;
  deepPoison?: { base: number; rate: string };
  share?: string;
  timeLeft?: string;
  actions?: (close: () => void) => ReactNode;
}

export interface UnitDetails {
  role: string;
  side: "good" | "bad";
  mark: IconMeaning;
  callout: string;
  rule: string;
  rows: readonly UnitDetailsRow[];
}

export const unitDetailsOf = (subject: UnitDetailsSubject): UnitDetails => {
  const markKey = troopMark(subject.category);
  const mark = combatMarkOf(subject.category);
  const traits = troopTraits(subject.category);
  return {
    role: `${words.unitDetails.role[subject.role]} · ${mark.label}`,
    side: ROLE_META[subject.role].enemy ? "bad" : "good",
    mark: mark.icon,
    callout: buildCalloutHead(subject, markKey, traits),
    rule: words.unitDetails.strikeRule[markKey],
    rows: buildDetailRows(subject, traits),
  };
};

function buildCalloutHead(
  subject: UnitDetailsSubject,
  markKey: ReturnType<typeof troopMark>,
  traits: ReturnType<typeof troopTraits>,
): string {
  const { guard: isGuard } = ROLE_META[subject.role];
  const prefix = isGuard ? words.unitDetails.classGuard(markKey) : words.unitDetails.classUnit(markKey);
  if (subject.role === "beast" || subject.role === "deepBeast" || !subject.figures) {
    return prefix;
  }
  const headline = words.unitDetails.headline(traits, subject.figures);
  return headline ? `${prefix} · ${headline}` : prefix;
}

function buildDetailRows(subject: UnitDetailsSubject, traits: ReturnType<typeof troopTraits>): UnitDetailsRow[] {
  const rows: UnitDetailsRow[] = [];
  if (subject.strength !== undefined) {
    const value =
      subject.cap !== undefined
        ? `${formatExact(subject.strength)} / ${formatExact(subject.cap)}`
        : formatExact(subject.strength);
    rows.push({ label: words.unitDetails.rows.strength, value });
  }
  if (subject.role === "player" && subject.figures) {
    if (traits.damageCut) {
      rows.push({
        label: words.unitDetails.rows.damage,
        value: words.troopTrait.damageValue(traits.damageCut, subject.figures),
        tone: "warn",
      });
    }
    const revealStamina =
      subject.staminaCosts?.reveal ?? (traits.scout ? subject.figures.scoutReveal : subject.figures.baseReveal);
    const attackStamina = subject.staminaCosts?.attack ?? subject.figures.attackStamina;
    rows.push({
      label: words.unitDetails.rows.revealStamina,
      value: words.unitDetails.staminaPerTile(revealStamina),
      tone: revealStamina < subject.figures.baseReveal ? "good" : undefined,
    });
    rows.push({
      label: words.unitDetails.rows.attackStamina,
      value: words.unitDetails.staminaCost(attackStamina),
      tone: attackStamina < subject.figures.attackStamina ? "good" : undefined,
    });
    rows.push({
      label: words.unitDetails.rows.trainedAt,
      value: buildingName(buildingForTroop(subject.category), true),
    });
  } else {
    if (subject.share) {
      rows.push({ label: words.unitDetails.rows.share, value: subject.share });
    }
    if (subject.deepPoison) {
      rows.push({ label: words.unitDetails.rows.poison, value: subject.deepPoison.rate });
    }
    if (subject.timeLeft) {
      rows.push({ label: words.unitDetails.rows.timeLeft, value: subject.timeLeft });
    }
    if (subject.vsCategory !== undefined) {
      const strike = resolveFirstStrike(subject.vsCategory, subject.category);
      rows.push({
        label: words.unitDetails.rows.matchup,
        value:
          strike === "attacker"
            ? words.unitDetails.matchup.attacker
            : strike === "defender"
              ? words.unitDetails.matchup.defender
              : words.unitDetails.matchup.simultaneous,
        tone: strike === "attacker" ? "good" : strike === "defender" ? "warn" : undefined,
      });
    }
  }
  return rows;
}

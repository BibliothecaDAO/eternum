import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { relicMeaning } from "@/ui/design-system/domain-icon-meaning";
import { type IconMeaning, iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { heldOaths } from "@bibliothecadao/eternum";
import { formatDuration } from "@bibliothecadao/types";

import { oathEffectDescription, oathName, oathRule } from "../army/oath-details";
import { relicBoostCompactStat, relicCompactStat } from "../relics/relic-catalog";
import { type UnitDetails, type UnitDetailsSubject, unitDetailsOf, type UnitRelicBoost } from "./unit-details";

const CARD_WIDTH = { phone: 400, computer: 304 };
const PORTRAIT = 44;

export const unitDetailsCard = (subject: UnitDetailsSubject, look: HudLook): UiBox => {
  const { chip, panel, portrait } = kitOf(look);
  const { type, tone } = look;
  const { role, side, mark, callout, rule, rows } = unitDetailsOf(subject);
  return panel({
    face: "panel",
    width: look.phone ? CARD_WIDTH.phone : CARD_WIDTH.computer,
    gap: 10,
    pad: [10, 10, 20, 10],
    label: subject.name,
    attributes: { role: "note", "data-unit-details-popover": "" },
    body: [
      row(
        [
          portrait(iconUrl(subject.art, 128), false, PORTRAIT, {
            side: "none",
            marks: { bottomRight: { iconUrl: courtIcon(mark), label: role, size: 20 } },
          }),
          column([text(subject.name, type.title, tone.ink), row([chip(role, { tint: side })])], { gap: 2, grow: 1 }),
        ],
        { gap: 10, align: "center" },
      ),
      panel({
        face: "well",
        gap: 2,
        pad: [8, 10, 8, 10],
        body: [
          row([image(courtIcon(mark), 16), text(callout, type.strong, tone.ink, { shrink: true })], {
            gap: 6,
            align: "center",
          }),
          text(rule, type.label, tone.muted),
        ],
      }),
      ...rows.map((each, index) => detailRow(each, index > 0, look)),
      subject.oaths !== undefined && heldOathRows(subject, subject.oaths, look),
      subject.relics && activeRelicRows(subject.relics, look),
      subject.occupiedOwnSlot && text(words.deep.gainsNoLoadout, type.label, tone.muted),
    ],
  });
};

export const unitDetailsTip = (unit: UnitDetailsSubject, look: HudLook): { label: string; tip: UiNode } => ({
  label: words.unitDetails.inspectLabel(unit.name),
  tip: unitDetailsCard(unit, look),
});

const heldOathRows = ({ oathBase, deepPoison }: UnitDetailsSubject, oaths: number, look: HudLook): UiBox =>
  effectRows(
    { title: words.unitDetails.oaths, none: words.unitDetails.noOaths },
    heldOaths(oaths).map((id) => ({
      icon: orderMeaning(id),
      name: oathName(id),
      effect: oathEffectDescription(id, { ...oathBase, deepLossPerTick: deepPoison?.base }),
      rule: oathRule(id),
      mark: { "data-unit-oath": String(id) },
    })),
    look,
  );

const activeRelicRows = (relics: readonly UnitRelicBoost[], look: HudLook): UiBox =>
  effectRows(
    { title: words.unitDetails.relics, none: words.unitDetails.noRelics },
    relics.map((relic) => {
      const effect =
        relic.kind === "Antidote" ? relicCompactStat(relic) : relicBoostCompactStat(relic.kind, relic.percentBps);
      const left = words.relic.timeLeft(formatDuration(relic.secondsLeft, { days: false }));
      return {
        icon: relicMeaning(relic.kind),
        name: words.relic.kinds[relic.kind],
        effect: `${effect} · ${left}`,
        mark: { "data-unit-relic": relic.kind },
      };
    }),
    look,
  );

interface EffectRow {
  icon: IconMeaning;
  name: string;
  effect: string;
  rule?: string;
  mark: Readonly<Record<string, string>>;
}

const effectRows = (
  { title, none }: { title: string; none: string },
  held: readonly EffectRow[],
  look: HudLook,
): UiBox => {
  const { type, tone } = look;
  return column(
    [
      kitOf(look).rule(),
      text(title, type.labelStrong, tone.gold),
      held.length === 0 && text(none, type.label, tone.muted),
      ...held.map(({ icon, name, effect, rule, mark }) =>
        row(
          [
            image(courtIcon(icon), 16),
            column(
              [
                row([text(name, type.labelStrong, tone.ink), text(effect, type.label, tone.good, { shrink: true })], {
                  gap: 6,
                }),
                rule !== undefined && text(rule, type.label, tone.muted),
              ],
              { gap: 2, grow: 1 },
            ),
          ],
          { gap: 6, element: { tag: "div", attributes: mark } },
        ),
      ),
    ],
    { gap: 6 },
  );
};

const VALUE_TONE = { good: "good", warn: "gold", bad: "bad" } as const;

const detailRow = ({ label, value, tone: said }: UnitDetails["rows"][number], ruled: boolean, look: HudLook): UiBox => {
  const { type, tone } = look;
  return column(
    [
      ruled && kitOf(look).rule(),
      row(
        [
          text(label, type.label, tone.muted),
          text(value, type.labelStrong, said ? tone[VALUE_TONE[said]] : tone.ink, { align: "end", grow: 1 }),
        ],
        { gap: 12 },
      ),
    ],
    { gap: 6 },
  );
};

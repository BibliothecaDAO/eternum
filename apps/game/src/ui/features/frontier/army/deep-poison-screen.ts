import { nativeOathConstants, type DeepArmyLife } from "@bibliothecadao/eternum/game-client";
import { formatDuration, formatShortDuration, RESOURCE_PRECISION, tierNumeral } from "@bibliothecadao/types";

import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox } from "@/three/ui/ui-node";
import { words, type Rank } from "@/ui/design-system/kit/words";

import { art, INFO_MARK } from "../frame/frame-marks";

const troopsOf = (precise: bigint): number => Number(precise) / RESOURCE_PRECISION;

export const deepPoison = (drain: DeepArmyLife, look: HudLook, width: number): UiBox => {
  const { type, tone } = look;
  const loss = troopsOf(drain.lossPerTick);
  const cadence = formatShortDuration(drain.tickSeconds);
  const line = words.deep.poisonPanel(loss, cadence, drain.ticksLeft, formatDuration(drain.secondsLeft));
  return column(
    [
      row(
        [
          art("poison", 16),
          text(line, type.label, tone.poison, { grow: 1, shrink: true }),
          drain.breakdown &&
            kitOf(look).mark({
              ...INFO_MARK,
              label: words.deep.poisonBreakdownLabel,
              tip: breakdownCard(drain.breakdown, loss, cadence, look),
            }),
        ],
        { gap: 4, align: "center" },
      ),
      kitOf(look).bar({ value: drain.ticksToEmpty, max: drain.ticksInDay, tint: tone.poison, width }),
    ],
    {
      gap: 2,
      element: {
        tag: "div",
        label: line,
        attributes: {
          role: "group",
          "data-poison": "",
          "data-deep-drain": String(loss),
          "data-ticks-left": String(drain.ticksLeft),
        },
      },
    },
  );
};

const breakdownCard = (
  parts: NonNullable<DeepArmyLife["breakdown"]>,
  loss: number,
  cadence: string,
  look: HudLook,
): UiBox => {
  const { type, tone } = look;
  const entry = (label: string, rate: string, total = false): UiBox => {
    const [style, color] = total ? ([type.labelStrong, tone.ink] as const) : ([type.label, tone.muted] as const);
    return row([text(label, style, color), text(rate, style, color)], { gap: 8, justify: "between" });
  };
  const rate = (precise: bigint) => words.deep.poisonRate(troopsOf(precise), cadence);
  return kitOf(look).tip({
    lines: [
      entry(words.deep.poisonBase, rate(parts.baseLossPerTick)),
      parts.vitriolActive &&
        entry(words.deep.poisonVitriol(nativeOathConstants.VITRIOL_TROOPS_PER_TICK), rate(parts.afterVitriolPerTick)),
      parts.antidoteRank > 0 &&
        entry(
          words.deep.poisonAntidote(tierNumeral(parts.antidoteRank as Rank), parts.antidoteReductionTroops),
          rate(parts.lossPerTick),
        ),
      kitOf(look).rule(),
      entry(words.deep.poisonTotal, words.deep.poisonTotalRate(loss, cadence), true),
    ],
    attributes: { "data-deep-poison-breakdown": "" },
  });
};

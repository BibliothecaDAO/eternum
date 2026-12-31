import { iconUrl } from "@/ui/design-system/icon-meaning";
import { ratePeriod } from "../deep/rate-period";
import { nativeOathConstants, type DeepArmyLife } from "@bibliothecadao/eternum/game-client";
import { formatDuration, formatShortDuration, RESOURCE_PRECISION, tierNumeral } from "@bibliothecadao/types";

import type { HudLook } from "@/three/ui/hud-look";
import { icon as kitIcon, kitOf } from "@/three/ui/ui-kit";
import { row, text, type UiBox } from "@/three/ui/ui-node";
import { words, type Rank } from "@/ui/design-system/kit/words";

import { INFO_MARK } from "../frame/frame-marks";

const troopsOf = (precise: bigint): number => Number(precise) / RESOURCE_PRECISION;

export const deepPoison = (drain: DeepArmyLife, look: HudLook): UiBox => {
  const { type, tone } = look;
  const loss = troopsOf(drain.lossPerTick);
  const period = ratePeriod(drain.tickSeconds);
  const line = words.deep.poisonPanel(loss, formatShortDuration(drain.tickSeconds), formatDuration(drain.secondsLeft));
  return row(
    [
      kitIcon(iconUrl("poison"), 16),
      text(line, type.label, tone.poison, { grow: 1, shrink: true }),
      drain.breakdown &&
        kitOf(look).mark({
          ...INFO_MARK,
          label: words.deep.poisonBreakdownLabel,
          tip: breakdownCard(drain.breakdown, loss, period, look),
        }),
    ],
    {
      gap: 6,
      align: "center",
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
  period: string,
  look: HudLook,
): UiBox => {
  const { type, tone } = look;
  const entry = (label: string, rate: string, total = false): UiBox => {
    const [style, color] = total ? ([type.labelStrong, tone.ink] as const) : ([type.label, tone.muted] as const);
    return row([text(label, style, color), text(rate, style, color)], { gap: 8, justify: "between" });
  };
  const rate = (precise: bigint) => words.deep.poisonRate(troopsOf(precise), period);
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
      entry(words.deep.poisonTotal, words.deep.poisonTotalRate(loss, period), true),
    ],
    attributes: { "data-deep-poison-breakdown": "" },
  });
};

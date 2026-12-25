import { formatExact, formatShort } from "@bibliothecadao/types";

import { words } from "@/ui/design-system/kit/words";

const SHORT_FROM = 10_000_000;

interface FightFigures {
  before: string;
  kept: string;
  taken?: string;
  lost?: string;
}

export const fightFigures = (before: number | undefined, kept: number | undefined): FightFigures => {
  const known = [before, kept].filter((value): value is number => value !== undefined);
  const readsAlike = known.some((a) => known.some((b) => a !== b && formatShort(a) === formatShort(b)));
  const format = Math.max(0, ...known) < SHORT_FROM || readsAlike ? formatExact : formatShort;
  const write = (value: number | undefined) => (value === undefined ? formatExact(undefined) : format(value));
  const figures = { before: write(before), kept: write(kept) };
  if (before === undefined || kept === undefined) return figures;
  const lost = Math.max(0, before - kept);
  if (lost === 0) return { ...figures, taken: words.noneLost, lost: words.noneLost };
  return {
    ...figures,
    taken: `−${format(lost)}`,
    lost: words.fightLost(format(lost), String(lostShare(before, kept))),
  };
};

export const spokenFightSide = (label: string, before: number | undefined, kept: number | undefined): string =>
  [`${label} ${formatExact(before)} → ${formatExact(kept)}`, fightFigures(before, kept).lost]
    .filter(Boolean)
    .join(", ");

const lostShare = (before: number, kept: number): number => {
  if (before <= 0 || kept >= before) return 0;
  if (kept <= 0) return 100;
  return Math.min(99, Math.max(1, Math.round(((before - kept) / before) * 100)));
};

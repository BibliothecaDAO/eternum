import type { AspectId } from "../types";

export const aspects = [
  { id: 1, name: "Prowess" },
  { id: 2, name: "Luminary" },
  { id: 3, name: "Havoc" },
  { id: 4, name: "Insight" },
] as const satisfies readonly { id: AspectId; name: string }[];

export const leastJoinedAspect = (membersOf: (aspect: AspectId) => number): AspectId =>
  aspects.reduce<AspectId>((least, { id }) => (membersOf(id) < membersOf(least) ? id : least), aspects[0].id);

export const ASPECT_REWARD = { lordsPerHeight: 10, finishBonus: 100_000, gloryToShare: 100 } as const;

const LORDS = 10n ** 18n;

export const raceFinishers = (
  heights: readonly { aspect: number; height: number }[],
  winner: number | null,
): number[] => {
  const finished = heights.find(({ aspect }) => aspect === winner)?.height;
  return finished === undefined ? [] : heights.filter(({ height }) => height === finished).map(({ aspect }) => aspect);
};

export const aspectRaceWei = (height: number, bonusSharers: number): bigint =>
  BigInt(height * ASPECT_REWARD.lordsPerHeight) * LORDS +
  (bonusSharers > 0 ? (BigInt(ASPECT_REWARD.finishBonus) * LORDS) / BigInt(bonusSharers) : 0n);

export const aspectLordsWorth = (height: number, bonusSharers: number): number =>
  Number(aspectRaceWei(height, bonusSharers) / LORDS);

export const raceLordsCeiling = (finishHeight: number): number =>
  aspects.length * aspectLordsWorth(finishHeight, 0) + aspectLordsWorth(0, 1);

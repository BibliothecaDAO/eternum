import type { AspectId } from "../types";

export const aspects = [
  { id: 1, name: "Prowess" },
  { id: 2, name: "Luminary" },
  { id: 3, name: "Havoc" },
  { id: 4, name: "Insight" },
] as const satisfies readonly { id: AspectId; name: string }[];

export const ASPECT_REWARD = { lordsPerHeight: 10, finishBonus: 100_000, gloryToShare: 100 } as const;

export const aspectLordsWorth = (height: number, finishedFirst: boolean): number =>
  height * ASPECT_REWARD.lordsPerHeight + (finishedFirst ? ASPECT_REWARD.finishBonus : 0);

export const raceLordsCeiling = (finishHeight: number): number =>
  aspects.length * aspectLordsWorth(finishHeight, false) + ASPECT_REWARD.finishBonus;

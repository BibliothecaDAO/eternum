import type { ID } from "@bibliothecadao/types";
import { create } from "zustand";

const NO_FIGHT_CAME_AFTER_MS = 5_000;

export const useFightHoldStore = create<{ presses: readonly { fighter: string }[]; isVictoryTold: boolean }>(() => ({
  presses: [],
  isVictoryTold: false,
}));

const letGo = (press: { fighter: string }): void => {
  if (useFightHoldStore.getState().presses.includes(press))
    useFightHoldStore.setState(({ presses }) => ({ presses: presses.filter((each) => each !== press) }));
};

const takenByFights = new WeakSet<{ fighter: string }>();

export const holdFightFigures = (fighters: readonly ID[]) => {
  const held = fighters.map((fighter) => ({ fighter: `${fighter}` }));
  useFightHoldStore.setState(({ presses }) => ({ presses: [...presses, ...held] }));
  const leaveToTheFight = () => held.filter((press) => !takenByFights.has(press)).forEach(letGo);
  return {
    letGo: () => held.forEach(letGo),
    chainSettled: () => void setTimeout(leaveToTheFight, NO_FIGHT_CAME_AFTER_MS),
  };
};

export const takeFightHold = (fighter: ID): (() => void) => {
  const press = useFightHoldStore
    .getState()
    .presses.find((each) => each.fighter === `${fighter}` && !takenByFights.has(each));
  if (!press) return () => {};
  takenByFights.add(press);
  return () => letGo(press);
};

export const letGoOfAllFights = (): void => useFightHoldStore.setState({ presses: [] });

export const areAnyFiguresHeld = (): boolean => useFightHoldStore.getState().presses.length > 0;

export const areFightFiguresHeld = (fighter: ID): boolean =>
  useFightHoldStore.getState().presses.some((press) => press.fighter === `${fighter}`);

export const onceFightIsShown = (fighters: readonly ID[], tell: () => void): void => {
  if (!fighters.some(areFightFiguresHeld)) return tell();
  const stop = useFightHoldStore.subscribe(() => {
    if (fighters.some(areFightFiguresHeld)) return;
    stop();
    tell();
  });
};

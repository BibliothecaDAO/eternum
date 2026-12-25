import type { ID } from "@bibliothecadao/types";
import { create } from "zustand";

const RELEASE_AFTER_MS = 5_000;

export const useFightHoldStore = create<{ presses: readonly { fighter: string }[]; isVictoryTold: boolean }>(() => ({
  presses: [],
  isVictoryTold: false,
}));

const letGo = (press: { fighter: string }): void => {
  if (useFightHoldStore.getState().presses.includes(press))
    useFightHoldStore.setState(({ presses }) => ({ presses: presses.filter((each) => each !== press) }));
};

export const holdFightFigures = (fighters: readonly ID[]): (() => void) => {
  const held = fighters.map((fighter) => ({ fighter: `${fighter}` }));
  useFightHoldStore.setState(({ presses }) => ({ presses: [...presses, ...held] }));
  const release = () => held.forEach(letGo);
  setTimeout(release, RELEASE_AFTER_MS);
  return release;
};

const takenByFights = new WeakSet<{ fighter: string }>();

export const takeFightHold = (fighter: ID): (() => void) => {
  const press = useFightHoldStore
    .getState()
    .presses.find((each) => each.fighter === `${fighter}` && !takenByFights.has(each));
  if (!press) return () => {};
  takenByFights.add(press);
  return () => letGo(press);
};

export const areAnyFiguresHeld = (): boolean => useFightHoldStore.getState().presses.length > 0;

export const areFightFiguresHeld = (fighter: ID): boolean =>
  useFightHoldStore.getState().presses.some((press) => press.fighter === `${fighter}`);

export const onceFightIsShown = (fighter: ID, tell: () => void): void => {
  if (!areFightFiguresHeld(fighter)) return tell();
  const stop = useFightHoldStore.subscribe(() => {
    if (areFightFiguresHeld(fighter)) return;
    stop();
    tell();
  });
};

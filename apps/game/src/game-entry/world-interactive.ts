import { useSyncExternalStore } from "react";

let interactive = false;
let waiting: Array<() => void> = [];
const listeners = new Set<() => void>();

export const markWorldInteractive = (): void => {
  if (interactive) return;
  interactive = true;
  const run = waiting;
  waiting = [];
  run.forEach((task) => task());
  listeners.forEach((listener) => listener());
};

export const isWorldInteractive = (): boolean => interactive;

/** Runs `task` now when the world is interactive, else once it is. */
export const afterWorldInteractive = (task: () => void): void => {
  if (interactive) task();
  else waiting.push(task);
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useWorldInteractive = (): boolean => useSyncExternalStore(subscribe, isWorldInteractive);

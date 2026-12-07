import { useRef } from "react";

export const sameEach =
  <T>(same: (left: T, right: T) => boolean) =>
  (left: readonly T[], right: readonly T[]): boolean =>
    left.length === right.length && left.every((item, index) => same(item, right[index]));

export const useKept = <T>(value: T, same: (kept: T, next: T) => boolean): T => {
  const kept = useRef(value);
  if (!same(kept.current, value)) kept.current = value;
  return kept.current;
};

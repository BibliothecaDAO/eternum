import { useRef } from "react";

const isPlain = (value: object): boolean => {
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === Array.prototype || prototype === null;
};

const sameSet = (left: ReadonlySet<unknown>, right: ReadonlySet<unknown>): boolean =>
  left.size === right.size && [...left].every((member) => right.has(member));

const sameFields = (left: object, right: object): boolean => {
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const fields = Object.keys(left);
  return (
    fields.length === Object.keys(right).length &&
    fields.every((field) =>
      sameValue((left as Record<string, unknown>)[field], (right as Record<string, unknown>)[field]),
    )
  );
};

export const sameValue = (left: unknown, right: unknown): boolean => {
  if (Object.is(left, right)) return true;
  if (typeof left !== "object" || typeof right !== "object" || left === null || right === null) return false;
  if (left instanceof Set && right instanceof Set) return sameSet(left, right);
  return isPlain(left) && isPlain(right) && sameFields(left, right);
};

export const sameEach =
  <T>(same: (left: T, right: T) => boolean) =>
  (left: readonly T[], right: readonly T[]): boolean =>
    left.length === right.length && left.every((item, index) => same(item, right[index]));

export const useKept = <T>(value: T, same: (kept: T, next: T) => boolean): T => {
  const kept = useRef(value);
  if (!same(kept.current, value)) kept.current = value;
  return kept.current;
};

export const useKeptSelector = <S, I, T>(
  pick: (state: S) => I,
  derive: (input: I) => T,
  same: (kept: T, next: T) => boolean,
) => {
  const kept = useRef<{ input: I; derive: (input: I) => T; value: T } | null>(null);
  return (state: S): T => {
    const input = pick(state);
    const last = kept.current;
    if (last && Object.is(last.input, input) && last.derive === derive) return last.value;
    const next = derive(input);
    kept.current = { input, derive, value: last && same(last.value, next) ? last.value : next };
    return kept.current.value;
  };
};

import { expect, test } from "bun:test";
import { flickers, type Message } from "./streams";

const FLICKER_CASES: { name: string; values: [number, string | undefined, boolean][]; flickers: boolean }[] = [
  {
    name: "a revert between two pre-confirmed facts",
    values: [
      [1, "t1", true],
      [2, "t2", true],
      [0, undefined, true],
      [2, "t2", true],
    ],
    flickers: true,
  },
  {
    name: "a carried receipt re-sent before the last",
    values: [
      [1, "t1", true],
      [2, "t2", true],
      [1, "t1", true],
      [2, "t2", true],
    ],
    flickers: true,
  },
  {
    name: "a revert before its confirmation",
    values: [
      [1, "t1", true],
      [0, undefined, true],
      [1, undefined, false],
    ],
    flickers: true,
  },
  {
    name: "a confirmed head before its receipt returns",
    values: [
      [1, "t1", true],
      [0, undefined, false],
      [1, "t1", true],
    ],
    flickers: true,
  },
  {
    name: "three pre-confirmed moves",
    values: [
      [1, "t1", true],
      [0, "t2", true],
      [1, "t3", true],
    ],
    flickers: false,
  },
  {
    name: "three confirmed moves",
    values: [
      [1, undefined, false],
      [0, undefined, false],
      [1, undefined, false],
    ],
    flickers: false,
  },
  {
    name: "a pre-confirmed fact confirmed",
    values: [
      [1, "t1", true],
      [1, undefined, false],
    ],
    flickers: false,
  },
];

test.each(FLICKER_CASES)("$name: flickers $flickers", ({ values, flickers: expected }) => {
  const snapshot: Message = { type: "snapshot", model: "M", rows: [{ key: "k", value: 0 }] };
  const diffs = values.map(
    ([value, transaction_hash, preconfirmed]): Message => ({
      type: "diff",
      block: 1,
      preconfirmed,
      transaction_hash,
      set: [{ model: "M", key: "k", value }],
      del: [],
    }),
  );
  expect(flickers([snapshot, ...diffs]).length > 0).toBe(expected);
});

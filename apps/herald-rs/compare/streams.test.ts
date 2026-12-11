import { describe, expect, test } from "bun:test";
import { compareHeadStates, headStates, type Message } from "./streams";

const balance = (amount: number) => ({
  model: "ResourceBalance",
  key: "0x1:0x7",
  value: { balance: `0x${amount.toString(16)}` },
});

const snapshot = (amount: number): Message[] => [
  { type: "hello", seq: 0, epoch: "e" },
  { type: "snapshot", model: "ResourceBalance", rows: [{ key: "0x1:0x7", value: balance(amount).value }] },
  { type: "snapshot_end", seq: 0, epoch: "e" },
];

const confirmedDiff = (block: number, amount: number): Message => ({
  type: "diff",
  block,
  preconfirmed: false,
  set: [balance(amount)],
  del: [],
});

const receipt = (block: number, amount: number): Message => ({
  type: "diff",
  block,
  preconfirmed: true,
  transaction_hash: "0xa",
  set: [balance(amount)],
  del: [],
});

const head = (block: number): Message => ({ type: "head", block, preconfirmed: false });

const sequenced = (messages: Message[]) => {
  let seq = 0;
  return messages.map((message) =>
    message.type === "diff" || message.type === "head" ? { ...message, seq: ++seq } : message,
  );
};

const states = (messages: Message[]) => {
  const stream = sequenced(messages);
  return headStates(
    stream,
    stream.map((_, index) => index * 10),
  );
};

describe("a stream's state at a confirmed head", () => {
  test("sets aside a row a later block's receipt touched before one Herald published the head", () => {
    const receiptBeforeHead = states([...snapshot(1), confirmedDiff(11, 2), receipt(12, 3), head(11), head(12)]);
    const receiptAfterHead = states([...snapshot(1), confirmedDiff(11, 2), head(11), receipt(12, 3), head(12)]);

    expect(receiptBeforeHead[0]!.rows.get("ResourceBalance:0x1:0x7")).not.toBe(
      receiptAfterHead[0]!.rows.get("ResourceBalance:0x1:0x7"),
    );
    expect(compareHeadStates(receiptBeforeHead, receiptAfterHead)).toEqual({ heads: 2, setAside: 1, differences: [] });
  });

  test("still reports a confirmed change one Herald never sent, with each stream's last diff on the row", () => {
    const sent = states([...snapshot(1), confirmedDiff(11, 2), head(11)]);
    const missed = states([...snapshot(1), head(11)]);

    expect(compareHeadStates(sent, missed)).toEqual({
      heads: 1,
      setAside: 0,
      differences: [
        'at head 11: 1 rows differ, e.g. ResourceBalance:0x1:0x7: ts {"balance":"0x2"} rs {"balance":"0x1"}; ts last confirmed diff seq 1 block 11, 10 ms before the head; rs never touched by a diff',
      ],
    });
  });

  test("compares a set-aside row again at the head its receipt was confirmed in", () => {
    const shown = states([...snapshot(1), receipt(12, 3), head(11), head(12)]);
    const lost = states([...snapshot(1), head(11), head(12)]);

    const compared = compareHeadStates(shown, lost);

    expect(compared.setAside).toBe(1);
    expect(compared.differences).toHaveLength(1);
    expect(compared.differences[0]).toStartWith("at head 12: 1 rows differ");
  });
});

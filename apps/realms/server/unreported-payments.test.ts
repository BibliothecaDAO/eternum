import { expect, it, vi } from "vitest";

import { claimUnreported, type UnreportedRail } from "./unreported-payments";

interface Quote {
  id: string;
}

const railOf = (options: {
  open: string[];
  payments: { id: string; pays: string | null | Error }[];
  held?: string[];
}) => {
  const claims: [string, string][] = [];
  const rail: UnreportedRail<Quote> = {
    name: "test",
    openQuotes: async () => options.open.map((id) => ({ id })),
    recentPayments: async () =>
      options.payments.map(({ id, pays }) => ({
        id,
        quoteFor: async (waiting) => {
          if (pays instanceof Error) throw pays;
          return waiting.find((quote) => quote.id === pays) ?? null;
        },
      })),
    isHeld: async (id) => (options.held ?? []).includes(id),
    claim: async (quote, id) => {
      claims.push([quote.id, id]);
      return true;
    },
  };
  return { rail, claims };
};

it("claims each open quote a recent payment pays, once, and leaves held payments and unpaid quotes alone", async () => {
  const { rail, claims } = railOf({
    open: ["q1", "q2", "q3"],
    payments: [
      { id: "tx-held", pays: "q1" },
      { id: "tx-1", pays: "q1" },
      { id: "tx-again", pays: "q1" },
      { id: "tx-none", pays: null },
      { id: "tx-2", pays: "q2" },
    ],
    held: ["tx-held"],
  });
  await claimUnreported(rail);
  expect(claims).toEqual([
    ["q1", "tx-1"],
    ["q2", "tx-2"],
  ]);
});

it("goes on past a payment whose read fails, and reads nothing while no quote is open", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const failing = railOf({
    open: ["q1"],
    payments: [
      { id: "tx-bad", pays: new Error("rpc 429") },
      { id: "tx-1", pays: "q1" },
    ],
  });
  await claimUnreported(failing.rail);
  expect(failing.claims).toEqual([["q1", "tx-1"]]);
  const idle = railOf({ open: [], payments: [{ id: "tx-1", pays: "q1" }] });
  const recent = vi.spyOn(idle.rail, "recentPayments");
  await claimUnreported(idle.rail);
  expect(recent).not.toHaveBeenCalled();
});

it("marks its payments read only once every one of them was handled, so a failed read is read again", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const runOf = async (options: Parameters<typeof railOf>[0]) => {
    const { rail } = railOf(options);
    let marked = 0;
    await claimUnreported({
      ...rail,
      markRead: async () => {
        marked += 1;
      },
    });
    return marked;
  };
  expect(await runOf({ open: ["q1"], payments: [{ id: "tx-none", pays: null }] })).toBe(1);
  expect(
    await runOf({
      open: ["q1"],
      payments: [
        { id: "tx-1", pays: "q1" },
        { id: "tx-after", pays: new Error("rpc 429") },
      ],
    }),
  ).toBe(1);
  expect(
    await runOf({
      open: ["q1"],
      payments: [
        { id: "tx-bad", pays: new Error("rpc 429") },
        { id: "tx-1", pays: "q1" },
      ],
    }),
  ).toBe(0);
  expect(await runOf({ open: [], payments: [{ id: "tx-1", pays: "q1" }] })).toBe(0);
});

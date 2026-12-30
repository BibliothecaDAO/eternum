import { describe, expect, it } from "vitest";

import { seasonPrizeOf, seasonWinner } from "./season-pool";

describe("what a season pays", () => {
  const PLAYERS = ["0xa1", "0xb2", "0xc3", "0xd4"];
  const entry = (address: string, sites: number) => ({
    address,
    sites_cleared: { total: sites, camps: sites, rifts: 0, ruins: 0, beasts: 0, veil_bosses: 0, deep_shadows: 0 },
  });
  const entries = [entry("0xa1", 5), entry("0xb2", 3), entry("0xc3", 1), entry("0xd4", 0)];
  const prize = (count: number | null, awards: { rank: number; address: string; lords: string }[] = []) => ({
    pool: "300",
    top_n: 3,
    count,
    awards,
  });
  const read = (board: Parameters<typeof seasonWinner>[0]) => ({
    winner: seasonWinner(board),
    prizes: PLAYERS.map((address) => seasonPrizeOf(board, address)),
  });

  it("pays no one while no prize pool is published, and its board's leader still wins", () => {
    expect(read({ prize: null, entries })).toEqual({
      winner: { address: "0xa1" },
      prizes: [undefined, undefined, undefined, undefined],
    });
  });

  it("shows what each of the top 3 would take during the season, by the ledger's curve", () => {
    expect(read({ prize: prize(null), entries })).toEqual({
      winner: { address: "0xa1" },
      prizes: [150, 100, 50, undefined],
    });
  });

  it("gives no place to a player who cleared no site", () => {
    const fewer = [entry("0xa1", 2), entry("0xb2", 0), entry("0xc3", 0)];
    expect(read({ prize: prize(null), entries: fewer }).prizes).toEqual([150, undefined, undefined, undefined]);
    expect(seasonWinner({ prize: prize(null), entries: [entry("0xb2", 0)] })).toBeUndefined();
  });

  it("once the winners are fixed, pays each by their award receipt, never by today's board", () => {
    const paid = [
      { rank: 2, address: "0xc3", lords: "100" },
      { rank: 1, address: "0xb2", lords: "150" },
      { rank: 3, address: "0xd4", lords: "50" },
    ];
    expect(read({ prize: prize(3, paid), entries })).toEqual({
      winner: { address: "0xb2" },
      prizes: [undefined, 150, 100, 50],
    });
  });

  it("pays only what the ledger fixed, and names no winner until the receipt lands", () => {
    expect(read({ prize: prize(2, [{ rank: 1, address: "0xa1", lords: "200" }]), entries })).toEqual({
      winner: { address: "0xa1" },
      prizes: [200, undefined, undefined, undefined],
    });
    expect(read({ prize: prize(3), entries })).toEqual({
      winner: "awarding",
      prizes: [undefined, undefined, undefined, undefined],
    });
    expect(seasonWinner({ prize: prize(0), entries })).toBeUndefined();
  });
});

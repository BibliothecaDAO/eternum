import { expect, it } from "vitest";

import { SEASON_ONE_CARRY } from "@realms-world/identity";

import { seasonOneCarryPlan, type KeptAccount } from "./season-one-carry";

const REALMS = "0x5245414c4d53";
const shard = (names: string[], chainId = REALMS) => ({
  chainId,
  games: names.map((name, index) => ({ game_id: index + 1, name })),
});
const kept = (realms_id: string | null, glory_raw: string, fragments: number, sealed: boolean): KeptAccount => ({
  realms_id,
  glory_raw,
  fragments,
  seal_granted_at: sealed ? 1797000000 : null,
});

it("carries a linked account's Glory to its last fraction, and its Fragments and Seal into the one Season game, the same requests on every run", () => {
  const accounts = [
    kept("0xAB", "629250000000", 150, true),
    kept(null, "18000000000", 40, true),
    kept("0xcd", "0", 0, false),
  ];
  const plan = seasonOneCarryPlan(accounts, shard(["testnet-1797276600", "frontier-1798000000"]));
  const label = SEASON_ONE_CARRY.label;
  expect(plan).toEqual([
    { path: "/api/operator/glory-carry", body: { chainId: REALMS, realmsId: "0xAB", glory: "629250000000" } },
    {
      path: "/api/operator/credits/fragments",
      body: { chainId: REALMS, gameId: 2, realmsId: "0xAB", id: "season-1-carry:fragments:0xab", amount: 150, label },
    },
    {
      path: "/api/operator/credits/direct-seal",
      body: { chainId: REALMS, gameId: 2, realmsId: "0xAB", id: "season-1-carry:seal:0xab", label },
    },
  ]);
  expect(seasonOneCarryPlan(accounts, shard(["testnet-1797276600", "frontier-1798000000"]))).toEqual(plan);
});

it("refuses a chain that is not permanent, and a chain with no Season game or more than one", () => {
  expect(() => seasonOneCarryPlan([], shard(["frontier-1798000000"], "0x1"))).toThrow("0x1 is not a permanent chain");
  expect(() => seasonOneCarryPlan([], shard(["testnet-1797276600"]))).toThrow(
    "the chain lists 0 Season games, not one",
  );
  expect(() => seasonOneCarryPlan([], shard(["frontier-1798000000", "frontier-1799000000"]))).toThrow(
    "the chain lists 2 Season games, not one",
  );
});

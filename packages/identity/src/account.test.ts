import { hash, shortString } from "starknet";
import { describe, expect, it } from "vitest";

import { playerAccountOn, type AccountChain } from "./account";

const PLAYER = "0x4dcc";
const chainNamed = (name: string, contracts: Record<string, string>): AccountChain => ({
  chainId: shortString.encodeShortString(name),
  accountClassHash: "0xc1a55",
  guardianPublicKey: "0x94a2d",
  contracts,
});
const placedBy = (approver: string) => hash.calculateContractAddressFromHash(PLAYER, "0xc1a55", [PLAYER, approver], 0);

describe("a player's account", () => {
  it("is placed by Games on a permanent chain, so a new guardian key never moves it", () => {
    for (const name of ["REALMS", "REALMS_DEV", "REALMS_DEV_2"]) {
      const chain = chainNamed(name, { games: "0x6a3e5" });
      expect(playerAccountOn(chain, PLAYER)).toBe(placedBy("0x6a3e5"));
      expect(playerAccountOn({ ...chain, guardianPublicKey: "0x1" }, PLAYER)).toBe(placedBy("0x6a3e5"));
    }
  });

  it("is placed by the guardian on every other chain", () => {
    expect(playerAccountOn(chainNamed("REALMS_S1", { games: "0x6a3e5" }), PLAYER)).toBe(placedBy("0x94a2d"));
  });

  it("has no address on a permanent chain whose Games is unknown", () => {
    expect(() => playerAccountOn(chainNamed("REALMS", {}), PLAYER)).toThrow("permanent_chain_without_games");
  });
});

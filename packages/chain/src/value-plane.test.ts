import { describe, expect, it } from "vitest";

import dev from "../../../contracts/common/addresses/dev.json";
import production from "../../../contracts/common/addresses/production.json";
import { ChainId } from "./chains";
import { LORDS, StakingAddresses, StakingContracts } from "./contracts";
import {
  assertAllowedEvmPaymentChain,
  environmentL2,
  evmPaymentRail,
  isVeLordsBurner,
  ledgerDeploymentBlock,
  raceRewardsBeside,
  shopReceiver,
  valuePlaneAddress,
  veLordsBurnerOf,
} from "./value-plane";

describe("environment address books", () => {
  it("runs both environments on mainnet with the real Realms collection", () => {
    for (const environment of ["staging", "production"] as const) {
      expect(environmentL2(environment)).toMatchObject({
        network: "mainnet",
        chain: "SN_MAIN",
      });
      expect(valuePlaneAddress("realms", environment)).toBe(production.realms);
    }
  });

  it("uses canonical LORDS in production and test LORDS in staging", () => {
    expect(BigInt(valuePlaneAddress("lords", "production"))).toBe(
      BigInt(LORDS[ChainId.SN_MAIN]!.address),
    );
    expect(valuePlaneAddress("lords", "staging")).toBe(dev.lords);
  });

  it.each(["ledger", "mmrToken", "lootChests", "cosmetics"] as const)(
    "keeps each environment's own %s separate without falling back when absent",
    (contract) => {
      const books: Record<
        "staging" | "production",
        Partial<Record<typeof contract, string>>
      > = {
        staging: dev,
        // Production's own contracts are published by its setup; until then its book names none of them.
        production: production as Partial<Record<typeof contract, string>>,
      };
      for (const environment of ["staging", "production"] as const) {
        const value = books[environment][contract];
        if (value && BigInt(value) !== BigInt(0)) {
          expect(valuePlaneAddress(contract, environment)).toBe(value);
          const other =
            books[environment === "staging" ? "production" : "staging"][
              contract
            ];
          if (other) expect(BigInt(value)).not.toBe(BigInt(other));
        } else
          expect(() => valuePlaneAddress(contract, environment)).toThrow(
            "not deployed yet",
          );
      }
    },
  );
});

it("names a deployment block only for a published ledger and refuses undeployed lookups", () => {
  for (const [environment, book] of [
    ["staging", dev],
    ["production", production],
  ] as const) {
    if (BigInt(book.ledger) === BigInt(0)) {
      expect(book).not.toHaveProperty("ledgerDeploymentBlock");
      expect(() => ledgerDeploymentBlock(environment)).toThrow(
        "not deployed yet",
      );
    } else {
      expect(ledgerDeploymentBlock(environment)).toBeGreaterThan(0);
      expect(ledgerDeploymentBlock(environment)).toBe(
        "ledgerDeploymentBlock" in book
          ? book.ledgerDeploymentBlock
          : undefined,
      );
    }
  }
});

describe("race rewards", () => {
  it("names no race rewards beside a ledger no environment book holds", () => {
    expect(() => raceRewardsBeside("0x1")).toThrow(
      "No race rewards address is written beside the ledger 0x1",
    );
  });
});

describe("the veLORDS share's address", () => {
  it("names the Lords Burner in production, none in staging whose LORDS the burner cannot forward, and knows the burner from the reward pool", () => {
    const burner =
      StakingAddresses[StakingContracts.VELORDS_BURNER][ChainId.SN_MAIN]!;
    const rewardPool =
      StakingAddresses[StakingContracts.REWARD_POOL][ChainId.SN_MAIN]!;
    expect(BigInt(veLordsBurnerOf("production")!)).toBe(BigInt(burner));
    expect(veLordsBurnerOf("staging")).toBeNull();
    expect(isVeLordsBurner(burner)).toBe(true);
    expect(isVeLordsBurner(rewardPool)).toBe(false);
  });

  it("names one shop receiver, production's, which dev pays too", () => {
    expect(shopReceiver()).toBe(production.shopReceiver);
    expect(dev).not.toHaveProperty("shopReceiver");
  });
});

describe("multi-rail payment addresses", () => {
  it("reads production's Ethereum LORDS rail from its address book, and none in staging", () => {
    expect(valuePlaneAddress("treasury", "production")).toBe(
      "0x038190434b4afa188bdfa0b671c079d7772f84b90318b89e6d2a97f30374e231",
    );
    expect(evmPaymentRail("production")).toEqual({
      chainId: 1,
      treasury: "0x7a57925fAbDD81fc3Ac7e858d45fe9C364ab7688",
      tokens: [
        {
          key: "lords",
          symbol: "LORDS",
          decimals: 18,
          address: "0x686f2404e77Ab0d9070a46cdfb0B7feCDD2318b0",
        },
      ],
    });
    expect(valuePlaneAddress("treasury", "staging")).toBe(
      "0x047dc688Abc3E6e58ed9F0171dE5aeCd22C08E8A08c469B2bb2267C9E7af1813",
    );
    expect(evmPaymentRail("staging")).toBeNull();
  });

  it("enforces exact per-environment EVM chains and refuses cross-environment or unsupported chains", () => {
    expect(() => assertAllowedEvmPaymentChain(1, 1)).not.toThrow();
    expect(() =>
      assertAllowedEvmPaymentChain(11155111, 11155111),
    ).not.toThrow();

    for (const chainId of [11155111, 8453, 42161, 10, 0]) {
      expect(() => assertAllowedEvmPaymentChain(chainId, 1)).toThrow(
        `Unsupported EVM payment chainId ${chainId}`,
      );
    }
    for (const chainId of [1, 8453, 42161, 10, 0]) {
      expect(() => assertAllowedEvmPaymentChain(chainId, 11155111)).toThrow(
        `Unsupported EVM payment chainId ${chainId}`,
      );
    }
  });
});

import { describe, expect, it } from "vitest";

import dev from "../../../contracts/common/addresses/dev.json";
import production from "../../../contracts/common/addresses/production.json";
import { ChainId } from "./chains";
import { LORDS, StakingAddresses, StakingContracts } from "./contracts";
import {
  assertAllowedEvmPaymentChain,
  environmentL2,
  EVM_NATIVE_TOKEN,
  evmPaymentRail,
  isAllowedEvmPaymentChain,
  isAllowedSolanaPaymentCluster,
  isTestLords,
  isTestnetEvmPaymentChain,
  isTestnetSolanaPaymentCluster,
  ledgerDeploymentBlock,
  raceRewardsBeside,
  SOLANA_NATIVE_TOKEN,
  solanaPaymentRail,
  valuePlaneAddress,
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
    expect(isTestLords(valuePlaneAddress("lords", "staging"))).toBe(true);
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

describe("test LORDS", () => {
  it("is any token but Starknet's LORDS, however its address is written", () => {
    expect(isTestLords(dev.lords)).toBe(true);
    expect(
      isTestLords(
        "0x124aeb495b947201f5fac96fd1138e326ad86195b98df6dec9009158a533b49",
      ),
    ).toBe(false);
    expect(
      isTestLords(
        "0x0124AEB495B947201F5FAC96FD1138E326AD86195B98DF6DEC9009158A533B49",
      ),
    ).toBe(false);
  });

  it("names no race rewards beside a ledger no environment book holds", () => {
    expect(() => raceRewardsBeside("0x1")).toThrow(
      "No race rewards address is written beside the ledger 0x1",
    );
  });
});

describe("multi-rail payment addresses", () => {
  it("reads mainnet rails in production and testnet rails in staging from the address books", () => {
    const rewardPool =
      StakingAddresses[StakingContracts.REWARD_POOL][ChainId.SN_MAIN]!;
    for (const environment of ["staging", "production"] as const) {
      expect(BigInt(valuePlaneAddress("veLords", environment))).toBe(
        BigInt(rewardPool),
      );
    }

    expect(valuePlaneAddress("treasury", "production")).toBe(
      "0x038190434b4afa188bdfa0b671c079d7772f84b90318b89e6d2a97f30374e231",
    );
    expect(evmPaymentRail("production")).toEqual({
      chainId: 1,
      usdc: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
      treasury: "0x7a57925fAbDD81fc3Ac7e858d45fe9C364ab7688",
      ethUsdFeed: "0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419",
      tokens: [
        {
          key: "usdc",
          symbol: "USDC",
          decimals: 6,
          address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
        },
        { key: "eth", symbol: "ETH", decimals: 18, address: EVM_NATIVE_TOKEN },
      ],
    });
    expect(solanaPaymentRail("production")).toEqual({
      cluster: "mainnet-beta",
      usdc: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      treasury: "9JKLWyKA3FrTae4wRcaSK6TDu8n1GNdhJSjpBAPrcpNQ",
      solUsdFeed: "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE",
      tokens: [
        {
          key: "usdc",
          symbol: "USDC",
          decimals: 6,
          address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
        },
        {
          key: "sol",
          symbol: "SOL",
          decimals: 9,
          address: SOLANA_NATIVE_TOKEN,
        },
      ],
    });

    expect(valuePlaneAddress("treasury", "staging")).toBe(
      "0x047dc688Abc3E6e58ed9F0171dE5aeCd22C08E8A08c469B2bb2267C9E7af1813",
    );
    expect(evmPaymentRail("staging")).toEqual({
      chainId: 11155111,
      usdc: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
      treasury: "0x7a57925fAbDD81fc3Ac7e858d45fe9C364ab7688",
      ethUsdFeed: "0x694AA1769357215DE4FAC081bf1f309aDC325306",
      tokens: [
        {
          key: "usdc",
          symbol: "USDC",
          decimals: 6,
          address: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
        },
        { key: "eth", symbol: "ETH", decimals: 18, address: EVM_NATIVE_TOKEN },
      ],
    });
    expect(solanaPaymentRail("staging")).toEqual({
      cluster: "devnet",
      usdc: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
      treasury: "9JKLWyKA3FrTae4wRcaSK6TDu8n1GNdhJSjpBAPrcpNQ",
      solUsdFeed: "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE",
      tokens: [
        {
          key: "usdc",
          symbol: "USDC",
          decimals: 6,
          address: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
        },
        {
          key: "sol",
          symbol: "SOL",
          decimals: 9,
          address: SOLANA_NATIVE_TOKEN,
        },
      ],
    });
  });

  it("enforces exact per-environment EVM chains and refuses cross-environment or unsupported chains", () => {
    expect(() => assertAllowedEvmPaymentChain(1, 1)).not.toThrow();
    expect(() =>
      assertAllowedEvmPaymentChain(11155111, 11155111),
    ).not.toThrow();
    expect(isAllowedEvmPaymentChain(1)).toBe(true);
    expect(isAllowedEvmPaymentChain(11155111)).toBe(true);
    expect(isAllowedEvmPaymentChain(8453)).toBe(false);
    expect(isTestnetEvmPaymentChain(1)).toBe(false);
    expect(isTestnetEvmPaymentChain(11155111)).toBe(true);
    expect(isAllowedSolanaPaymentCluster("mainnet-beta")).toBe(true);
    expect(isAllowedSolanaPaymentCluster("devnet")).toBe(true);
    expect(isAllowedSolanaPaymentCluster("testnet")).toBe(false);
    expect(isTestnetSolanaPaymentCluster("mainnet-beta")).toBe(false);
    expect(isTestnetSolanaPaymentCluster("devnet")).toBe(true);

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

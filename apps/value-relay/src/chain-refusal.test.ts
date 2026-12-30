import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { Account, byteArray, RpcProvider, shortString } from "starknet";
import { gamesAbi } from "../../../packages/value-ledger/test-support/abi";
import { mapOperatorChainError, REALM_REGISTRATION_REFUSALS } from "./chain-refusal";
import { creditFriendPack, grantDirectSeal } from "./fragment-credit";
import { PlayerRequestError } from "@realms-world/value-ledger/player-request";

afterEach(() => {
  vi.restoreAllMocks();
});

const sealOptions = {
  unavailable: "seal_grant_unavailable",
  invalid: "invalid_direct_seal",
};

const packOptions = {
  unavailable: "pack_credit_unavailable",
  invalid: "invalid_pack_credit",
};

const fragmentOptions = {
  unavailable: "fragment_credit_unavailable",
  invalid: "invalid_fragment_credit",
};

const realmOptions = {
  unavailable: "realm_registration_unavailable",
  invalid: "invalid_realm_entry",
  rules: REALM_REGISTRATION_REFUSALS,
};

function extractFunctionAsserts(source: string, names: readonly string[]): string[] {
  const found: string[] = [];
  for (const name of names) {
    const matches = [...source.matchAll(new RegExp(`\\bfn\\s+${name}\\s*\\(`, "g"))];
    expect(matches.length, `Cairo function ${name} must exist`).toBeGreaterThan(0);
    for (const fnMatch of matches) {
      const start = fnMatch.index!;
      const open = source.indexOf("{", start);
      expect(open).toBeGreaterThan(start);
      let depth = 0;
      let end = open;
      for (let index = open; index < source.length; index += 1) {
        if (source[index] === "{") depth += 1;
        else if (source[index] === "}") {
          depth -= 1;
          if (depth === 0) {
            end = index;
            break;
          }
        }
      }
      const body = source.slice(open, end + 1);
      for (const match of body.matchAll(/assert!\([\s\S]*?,\s*"([^"]+)"\s*,?\s*\)/g)) {
        found.push(match[1]!);
      }
    }
  }
  return found;
}

function formatCairoByteArrayRevert(reason: string): string {
  const encoded = byteArray.byteArrayFromString(reason);
  const felts = [
    BigInt(encoded.data.length),
    ...encoded.data.map((word) => BigInt(word)),
    BigInt(encoded.pending_word),
    BigInt(encoded.pending_word_len),
  ].map((felt) => `0x${felt.toString(16)}`);
  return `Execution failed. Failure reason: [${felts.join(", ")}]`;
}

function extractConfiguredReasons(source: string): string[] {
  const reasons = new Set<string>();
  const arrayNames = ["OPERATOR_INFRA_REASONS", "INVALID_INPUT_REASONS"];
  for (const name of arrayNames) {
    const block = source.match(new RegExp(`const\\s+${name}[^=]*=\\s*\\[([\\s\\S]*?)\\];`));
    expect(block, `${name} block must exist`).not.toBeNull();
    for (const match of block![1]!.matchAll(/"([^"]+)"/g)) reasons.add(match[1]!);
  }
  for (const match of source.matchAll(/reason:\s*"([^"]+)"/g)) reasons.add(match[1]!);
  return [...reasons].sort();
}

it("stays in exact bidirectional parity with every assert! string in the Cairo admin entrypoints", () => {
  const srcDir = resolve(import.meta.dirname, "../../../contracts/l3/world-native/src");
  const logicDir = resolve(srcDir, "logic");
  const games = readFileSync(resolve(srcDir, "games.cairo"), "utf8");
  const gameRules = readFileSync(resolve(srcDir, "game.cairo"), "utf8");
  const release = readFileSync(resolve(logicDir, "release.cairo"), "utf8");
  const game = readFileSync(resolve(logicDir, "game.cairo"), "utf8");
  const entry = readFileSync(resolve(logicDir, "entry.cairo"), "utf8");
  const fragments = readFileSync(resolve(logicDir, "fragments.cairo"), "utf8");
  const skins = readFileSync(resolve(logicDir, "skins.cairo"), "utf8");
  const settlementDomain = readFileSync(resolve(logicDir, "settlement_domain.cairo"), "utf8");
  const settlement = readFileSync(resolve(logicDir, "settlement.cairo"), "utf8");

  const cairoReasons = [
    ...new Set([
      ...extractFunctionAsserts(games, [
        "credit_fragments",
        "credit_pack",
        "credit_boon_pack",
        "credit_seal",
        "grant_skin",
        "register_entitlement",
      ]),
      ...extractFunctionAsserts(release, ["class_of"]),
      ...extractFunctionAsserts(game, ["game"]),
      ...extractFunctionAsserts(gameRules, ["assert_not_ended"]),
      ...extractFunctionAsserts(entry, [
        "assert_ledger_operator",
        "credit_fragments",
        "credit_pack",
        "credit_boon_pack",
        "credit_seal",
        "grant_skin",
        "catch_up_seal_drip",
      ]),
      ...extractFunctionAsserts(skins, ["grant"]),
      ...extractFunctionAsserts(fragments, [
        "credit",
        "credit_offer",
        "credit_seal",
        "claim_offer",
        "item_game",
        "checked_item_sum",
      ]),
      ...extractFunctionAsserts(settlementDomain, ["register_entitlement"]),
      ...extractFunctionAsserts(settlement, ["register_entitlement", "reserve_held_realm", "claim_held_realm"]),
    ]),
  ].sort();

  expect(cairoReasons).toEqual(
    expect.arrayContaining([
      "game does not exist",
      "game has no release",
      "game id zero is reserved",
      "prepare an existing game",
      "invalid entitlement owner",
      "invalid seal account",
      "Realm reserved for another owner",
    ]),
  );

  const relaySource = readFileSync(resolve(import.meta.dirname, "chain-refusal.ts"), "utf8");
  expect(extractConfiguredReasons(relaySource)).toEqual(cairoReasons);

  for (const reason of cairoReasons) {
    for (const cause of [reason, formatCairoByteArrayRevert(reason)]) {
      const mapped = mapOperatorChainError(new Error("shard_invoke_reverted", { cause }), realmOptions);
      if (reason === "only ledger operator" || reason === "no Blitz season is open") {
        expect(mapped).toMatchObject({ status: 503, code: "realm_registration_unavailable" });
      } else {
        expect([400, 409]).toContain(mapped.status);
      }
    }
  }
});

it("extracts Cairo revert reasons from ShardOperator's error.cause in ASCII trace and hex felt forms", () => {
  const sealHex = shortString.encodeShortString("seal already held");
  const packHex = shortString.encodeShortString("pack already claimed");
  const creditDiffersHex = shortString.encodeShortString("fragment credit differs");
  const paddedSealHex = `0x${sealHex.slice(2).padStart(64, "0")}`;

  expect(
    mapOperatorChainError(
      new Error("shard_invoke_reverted", {
        cause: `Transaction execution has failed:\n0: Error in the called contract:\nExecution failed. Failure reason: ${sealHex} ('seal already held').`,
      }),
      sealOptions,
    ),
  ).toMatchObject({ status: 409, code: "seal_already_held" });

  expect(
    mapOperatorChainError(
      new Error("shard_invoke_reverted", { cause: `Execution failed. Failure reason: [0x0, ${paddedSealHex}, 0x11]` }),
      sealOptions,
    ),
  ).toMatchObject({ status: 409, code: "seal_already_held" });

  expect(
    mapOperatorChainError(
      new Error("shard_invoke_reverted", { cause: `Execution failed. Failure reason: [0x0, ${packHex}, 0x14]` }),
      packOptions,
    ),
  ).toMatchObject({ status: 409, code: "pack_already_claimed" });

  expect(
    mapOperatorChainError(
      new Error("shard_invoke_reverted", {
        cause: `Execution failed. Failure reason: [0x0, ${creditDiffersHex}, 0x17]`,
      }),
      fragmentOptions,
    ),
  ).toMatchObject({ status: 409, code: "already_credited" });
});

it("maps nested RPC revert_error payloads and explicit domain asserts to 4xx", () => {
  const rpcError = Object.assign(new Error("RPC: starknet_addInvokeTransaction failed"), {
    baseError: {
      code: 40,
      message: "Contract error",
      data: {
        revert_error: {
          contract_address: "0x10",
          error: { error: "Execution failed. Failure reason: 0x0 ('pack credit differs')." },
        },
      },
    },
  });
  expect(mapOperatorChainError(rpcError, packOptions)).toMatchObject({ status: 409, code: "already_credited" });

  expect(
    mapOperatorChainError(new Error("shard_invoke_reverted", { cause: "invalid seal account" }), sealOptions),
  ).toMatchObject({ status: 400, code: "invalid_direct_seal" });

  expect(
    mapOperatorChainError(new Error("shard_invoke_reverted", { cause: "item count overflow" }), packOptions),
  ).toMatchObject({ status: 409, code: "item_count_overflow" });

  expect(
    mapOperatorChainError(new Error("shard_invoke_reverted", { cause: "invalid entitlement owner" }), realmOptions),
  ).toMatchObject({ status: 400, code: "invalid_realm_entry" });

  expect(
    mapOperatorChainError(
      new Error("shard_invoke_reverted", { cause: formatCairoByteArrayRevert("Realm reserved for another owner") }),
      realmOptions,
    ),
  ).toMatchObject({ status: 409, code: "realm_registration_refused" });

  expect(
    mapOperatorChainError(new Error("shard_invoke_reverted", { cause: "game does not exist" }), sealOptions),
  ).toMatchObject({ status: 409, code: "game_not_found" });
});

it("fails safe to 503 for transport, timeout, nonce, operator misconfiguration, and unrecognized reverts", () => {
  for (const error of [
    new Error("shard_receipt_unavailable"),
    new TypeError("fetch failed"),
    new Error("rpc timeout"),
    { baseError: { code: 52, message: "Invalid transaction nonce" } },
    { baseError: { code: 55, message: "Account validation failed" } },
    new Error("shard_invoke_reverted", {
      cause: "Execution failed. Failure reason: 0x0 ('only ledger operator').",
    }),
    new Error("shard_invoke_reverted", {
      cause: "Execution failed. Failure reason: 0x0 ('caller is not ledger operator').",
    }),
  ]) {
    expect(mapOperatorChainError(error, sealOptions)).toMatchObject({
      status: 503,
      code: "seal_grant_unavailable",
    });
  }

  const cyclic: Record<string, unknown> = { message: "transient" };
  cyclic.self = cyclic;
  expect(mapOperatorChainError(cyclic, fragmentOptions)).toMatchObject({
    status: 503,
    code: "fragment_credit_unavailable",
  });

  const existing = new PlayerRequestError(404, "account_unavailable");
  expect(mapOperatorChainError(existing, sealOptions)).toBe(existing);
});

it("maps real ShardOperator reverted receipts on grantDirectSeal and creditFriendPack to 409 instead of 503", async () => {
  vi.spyOn(RpcProvider.prototype, "getChainId").mockResolvedValue("0x1" as never);
  vi.spyOn(RpcProvider.prototype, "getBlock").mockResolvedValue({
    block_number: 10,
    block_hash: "0xa",
    timestamp: 100,
    status: "ACCEPTED_ON_L2",
  } as never);
  vi.spyOn(RpcProvider.prototype, "getClassHashAt").mockResolvedValue("0xabc");
  vi.spyOn(RpcProvider.prototype, "getClassByHash").mockResolvedValue({ abi: gamesAbi } as never);
  vi.spyOn(RpcProvider.prototype, "callContract").mockResolvedValue(["1000000"]);
  vi.spyOn(RpcProvider.prototype, "getNonceForAddress").mockResolvedValue("0x0");
  vi.spyOn(Account.prototype, "execute").mockResolvedValue({ transaction_hash: "0xdead" } as never);
  const receipt = vi.spyOn(RpcProvider.prototype, "getTransactionReceipt");

  const target = {
    connection: { chainId: "0x1", gamesAddress: "0x10", rpcUrl: "https://shard.test/rpc", firstRelease: 1 },
    operatorAddress: "0x20",
    privateKey: "0x1",
    identity: { accountForRealmsId: async () => "0x123" },
  };

  receipt.mockResolvedValueOnce({
    finality_status: "ACCEPTED_ON_L2",
    isReverted: () => true,
    revert_reason: `Execution failed. Failure reason: ${shortString.encodeShortString("seal already held")} ('seal already held').`,
  } as never);
  await expect(
    grantDirectSeal(target, { chainId: "0x1", gameId: 7, realmsId: "0x2", id: "stripe:pi_seal_real" }),
  ).rejects.toMatchObject({ status: 409, code: "seal_already_held" });

  receipt.mockResolvedValueOnce({
    finality_status: "ACCEPTED_ON_L2",
    isReverted: () => true,
    revert_reason: `Execution failed. Failure reason: [0x0, ${shortString.encodeShortString("pack already claimed")}, 0x14]`,
  } as never);
  await expect(
    creditFriendPack(target, {
      chainId: "0x1",
      gameId: 7,
      realmsId: "0x2",
      id: "stripe:pi_pack_real",
      packId: "Welcome",
    }),
  ).rejects.toMatchObject({ status: 409, code: "pack_already_claimed" });
});

import { afterEach, expect, it, vi } from "vitest";
import { Account, RpcProvider, shortString } from "starknet";
import { gamesAbi } from "../../../packages/value-ledger/test-support/abi";
import { mapOperatorChainError } from "./chain-refusal";
import { creditFriendPack, grantDirectSeal } from "./fragment-credit";
import { PlayerRequestError } from "./player-request";

afterEach(() => {
  vi.restoreAllMocks();
});

const sealOptions = {
  unavailable: "seal_grant_unavailable",
  refused: "seal_grant_refused",
  invalid: "invalid_direct_seal",
};

const packOptions = {
  unavailable: "pack_credit_unavailable",
  refused: "pack_credit_refused",
  invalid: "invalid_pack_credit",
};

const fragmentOptions = {
  unavailable: "fragment_credit_unavailable",
  refused: "fragment_credit_refused",
  invalid: "invalid_fragment_credit",
};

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

it("maps RPC contract execution errors and nested revert_error payloads to 4xx without leaking 503", () => {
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

  const unknownRevert = new Error("shard_invoke_reverted", { cause: "Execution failed. Failure reason: ('custom')." });
  expect(mapOperatorChainError(unknownRevert, sealOptions)).toMatchObject({ status: 409, code: "seal_grant_refused" });

  const rpcCode41 = { baseError: { code: 41, data: { execution_error: "unknown contract assert" } } };
  expect(mapOperatorChainError(rpcCode41, packOptions)).toMatchObject({ status: 409, code: "pack_credit_refused" });

  expect(mapOperatorChainError(new Error("gameplay_refused:not allowed"), fragmentOptions)).toMatchObject({
    status: 409,
    code: "fragment_credit_refused",
  });

  expect(
    mapOperatorChainError(new Error("shard_invoke_reverted", { cause: "invalid seal account" }), sealOptions),
  ).toMatchObject({ status: 400, code: "invalid_direct_seal" });

  expect(
    mapOperatorChainError(new Error("shard_invoke_reverted", { cause: "item count overflow" }), packOptions),
  ).toMatchObject({ status: 409, code: "item_count_overflow" });
});

it("reserves 503 strictly for transport, timeout, nonce, and operator misconfiguration failures", () => {
  for (const error of [
    new Error("shard_receipt_unavailable"),
    new TypeError("fetch failed"),
    new Error("rpc timeout"),
    { baseError: { code: 52, message: "Invalid transaction nonce" } },
    { baseError: { code: 55, message: "Account validation failed" } },
    new Error("shard_invoke_reverted", {
      cause: "Execution failed. Failure reason: 0x0 ('only ledger operator').",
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

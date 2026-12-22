import { expect, it, vi } from "vitest";
import { creditIdOf } from "@realms-world/identity/account";
import { CallData } from "starknet";
import { starknetWalletCredit } from "@bibliothecadao/eternum/starknet-wallet-grant";
import { nativeOffers } from "../../../contracts/l3/world-native/schema/balance.gen";
import { nativeIdentifiers } from "../../../contracts/l3/world-native/schema/client.gen";
import { gamesAbi } from "../../../packages/value-ledger/test-support/abi";
import {
  carryGlory,
  creditFriendFragments,
  creditFriendPack,
  grantDirectSeal,
  grantSkin,
  grantStarknetWallet,
  type PackCredit,
} from "./fragment-credit";

const admin = vi.hoisted(() => vi.fn());
vi.mock("@realms-world/value-ledger/shard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@realms-world/value-ledger/shard")>()),
  ShardOperator: class {
    admin = admin;
  },
}));

const target = (account: string | null) => ({
  connection: { chainId: "0x1", gamesAddress: "0x10", rpcUrl: "https://shard.test/rpc", firstRelease: 1 },
  operatorAddress: "0x20",
  privateKey: "0x1",
  identity: { accountForRealmsId: async () => account },
});
const credit = { chainId: "0x1", gameId: 7, realmsId: "0x2", id: "friend:0x1:7:0xabc", amount: 100 };
const packCredit = {
  chainId: "0x1",
  gameId: 7,
  realmsId: "0x2",
  id: "stripe:pi_pack_1",
  packId: "FillRelics10" as const,
};
const directSeal = { chainId: "0x1", gameId: 7, realmsId: "0x2", id: "stripe:pi_seal_1" };

it("credits the sharer's account under the payout's own id as a friend's Fragments, the same id on every retry", async () => {
  admin.mockReset();
  admin.mockImplementation(async (method: string, args: never) => void new CallData(gamesAbi).compile(method, args));
  await creditFriendFragments(target("0x123"), credit);
  await creditFriendFragments(target("0x123"), credit);
  const sent = {
    game_id: 7,
    credit: {
      id: creditIdOf(credit.id).toString(),
      account: "0x123",
      amount: 100,
    },
  };
  expect(admin.mock.calls).toEqual([
    ["credit_fragments", sent],
    ["credit_fragments", sent],
  ]);
});

it("carries Season 1's Glory, to its last fraction, into the account's lifetime Glory, the same carry on every retry, with no game", async () => {
  admin.mockReset();
  admin.mockImplementation(async (method: string, args: never) => void new CallData(gamesAbi).compile(method, args));
  const carry = { chainId: "0x1", realmsId: "0x2", glory: "629250000000" };
  await carryGlory(target("0x123"), carry);
  await carryGlory(target("0x123"), carry);
  const sent = { carry: { account: "0x123", glory: "629250000000" } };
  expect(admin.mock.calls).toEqual([
    ["carry_glory", sent],
    ["carry_glory", sent],
  ]);
  await expect(carryGlory(target(null), carry)).rejects.toMatchObject({ code: "account_unavailable" });
});

it("grants an account a skin with no game, the same grant on every retry, and says which refusals no retry will change", async () => {
  admin.mockReset();
  admin.mockImplementation(async (method: string, args: never) => void new CallData(gamesAbi).compile(method, args));
  const grant = { chainId: "0x1", realmsId: "0x2", skin: 4 };
  expect(await grantSkin(target("0x123"), grant)).toEqual({ skin: 4 });
  await grantSkin(target("0x123"), grant);
  const sent = { grant: { account: "0x123", skin: 4 } };
  expect(admin.mock.calls).toEqual([
    ["grant_skin", sent],
    ["grant_skin", sent],
  ]);
  await expect(grantSkin(target(null), grant)).rejects.toMatchObject({ code: "account_unavailable" });
  admin
    .mockReset()
    .mockRejectedValue(
      new Error("shard_invoke_reverted", { cause: "Failure reason: ('skin is not granted by hand')." }),
    );
  await expect(grantSkin(target("0x123"), { ...grant, skin: 3 })).rejects.toMatchObject({
    status: 400,
    code: "invalid_skin_grant",
  });
  admin.mockReset().mockRejectedValue(new Error("shard_receipt_unavailable"));
  await expect(grantSkin(target("0x123"), grant)).rejects.toMatchObject({
    status: 503,
    code: "skin_grant_unavailable",
  });
});

it("gives a Starknet wallet's account the Starknet Bunker, then its 100 Fragments under one id, the same on every retry", async () => {
  admin.mockReset();
  admin.mockImplementation(async (method: string, args: never) => void new CallData(gamesAbi).compile(method, args));
  const grant = { chainId: "0x1", gameId: 7, realmsId: "0x2" };
  const id = starknetWalletCredit(0x123n).id.toString();
  expect(await grantStarknetWallet(target("0x123"), grant)).toEqual({ id, account: "0x123", amount: 100 });
  const skin = ["grant_skin", { grant: { account: "0x123", skin: nativeIdentifiers.realmSkin.STARKNET_REALM_SKIN } }];
  const fragments = ["credit_fragments", { game_id: 7, credit: { id, account: "0x123", amount: 100 } }];
  expect(admin.mock.calls).toEqual([skin, fragments]);

  admin.mockReset().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("shard_receipt_unavailable"));
  await expect(grantStarknetWallet(target("0x123"), grant)).rejects.toMatchObject({ status: 503 });
  await grantStarknetWallet(target("0x123"), grant);
  expect(admin.mock.calls).toEqual([skin, fragments, skin, fragments]);

  admin.mockReset().mockRejectedValue(new Error("shard_receipt_unavailable"));
  await expect(grantStarknetWallet(target("0x123"), grant)).rejects.toMatchObject({ code: "skin_grant_unavailable" });
  expect(admin.mock.calls).toEqual([skin]);
  await expect(grantStarknetWallet(target(null), grant)).rejects.toMatchObject({ status: 404 });
});

it("returns 503 only on transient outages, maps chain reverts in error.cause to 409, and credits nothing for an unknown account or another chain", async () => {
  admin.mockReset().mockRejectedValue(new Error("shard_receipt_unavailable"));
  await expect(creditFriendFragments(target("0x123"), credit)).rejects.toMatchObject({
    status: 503,
    code: "fragment_credit_unavailable",
  });
  admin.mockReset().mockRejectedValue(
    new Error("shard_invoke_reverted", {
      cause: "Execution failed. Failure reason: 0x0 ('fragment credit differs').",
    }),
  );
  await expect(creditFriendFragments(target("0x123"), credit)).rejects.toMatchObject({
    status: 409,
    code: "already_credited",
  });
  admin
    .mockReset()
    .mockRejectedValue(
      new Error("shard_invoke_reverted", { cause: "Execution failed. Failure reason: ('only ledger operator')." }),
    );
  await expect(creditFriendFragments(target("0x123"), credit)).rejects.toMatchObject({
    status: 503,
    code: "fragment_credit_unavailable",
  });
  admin.mockReset();
  await expect(creditFriendFragments(target(null), credit)).rejects.toMatchObject({ code: "account_unavailable" });
  await expect(creditFriendFragments(target("0x123"), { ...credit, chainId: "0x2" })).rejects.toMatchObject({
    code: "shard_chain_differs",
  });
  expect(admin).not.toHaveBeenCalled();
});

it("credits a direct shop pack idempotently and maps already-claimed reverts to 409", async () => {
  admin.mockReset();
  admin.mockImplementation(async (method: string, args: never) => void new CallData(gamesAbi).compile(method, args));
  await creditFriendPack(target("0x123"), packCredit);
  await creditFriendPack(target("0x123"), { ...packCredit, packId: "Welcome" });
  expect(admin.mock.calls).toEqual([
    [
      "credit_pack",
      {
        game_id: 7,
        credit: {
          id: creditIdOf(packCredit.id).toString(),
          account: "0x123",
          pack_id: 4,
        },
      },
    ],
    [
      "credit_pack",
      {
        game_id: 7,
        credit: {
          id: creditIdOf(packCredit.id).toString(),
          account: "0x123",
          pack_id: 0,
        },
      },
    ],
  ]);

  admin.mockReset().mockRejectedValue(
    new Error("shard_invoke_reverted", {
      cause: "Execution failed. Failure reason: 0x0 ('pack already claimed').",
    }),
  );
  await expect(creditFriendPack(target("0x123"), { ...packCredit, packId: "Welcome" })).rejects.toMatchObject({
    status: 409,
    code: "pack_already_claimed",
  });

  admin.mockReset().mockRejectedValue(
    new Error("shard_invoke_reverted", {
      cause: "Execution failed. Failure reason: 0x0 ('pack credit differs').",
    }),
  );
  await expect(creditFriendPack(target("0x123"), packCredit)).rejects.toMatchObject({
    status: 409,
    code: "already_credited",
  });

  admin.mockReset().mockRejectedValue(new Error("rpc timeout"));
  await expect(creditFriendPack(target("0x123"), packCredit)).rejects.toMatchObject({
    status: 503,
    code: "pack_credit_unavailable",
  });
});

it("sends every offer of the table under the contract's own number, and a Boon's pack with its day", async () => {
  admin.mockReset();
  admin.mockImplementation(async (method: string, args: never) => void new CallData(gamesAbi).compile(method, args));
  const id = creditIdOf(packCredit.id).toString();
  const offers = Object.entries(nativeOffers) as [PackCredit["packId"], { repeat: string }][];
  for (const [packId, { repeat }] of offers)
    await creditFriendPack(target("0x123"), { ...packCredit, packId, ...(repeat === "boon" ? { boonDay: 4 } : {}) });
  expect(admin.mock.calls).toEqual(
    offers.map(([, { repeat }], pack_id) => {
      const credit = { id, account: "0x123", pack_id };
      return repeat === "boon"
        ? ["credit_boon_pack", { game_id: 7, credit, day: 4 }]
        : ["credit_pack", { game_id: 7, credit }];
    }),
  );
});

it("credits a direct Seal idempotently via credit_seal, maps seal_already_held, already_credited, and game_ended from error.cause to 409, and rejects unknown accounts or mismatched chains", async () => {
  admin.mockReset();
  admin.mockImplementation(async (method: string, args: never) => void new CallData(gamesAbi).compile(method, args));
  const expectedId = creditIdOf(directSeal.id).toString();
  expect(await grantDirectSeal(target("0x123"), directSeal)).toEqual({
    id: expectedId,
    granted: true,
    account: "0x123",
  });
  expect(await grantDirectSeal(target("0x123"), directSeal)).toEqual({
    id: expectedId,
    granted: true,
    account: "0x123",
  });
  expect(admin.mock.calls).toEqual([
    ["credit_seal", { game_id: 7, credit: { id: expectedId, account: "0x123" } }],
    ["credit_seal", { game_id: 7, credit: { id: expectedId, account: "0x123" } }],
  ]);

  admin.mockReset().mockRejectedValue(
    new Error("shard_invoke_reverted", {
      cause: "Execution failed. Failure reason: 0x0 ('seal already held').",
    }),
  );
  await expect(grantDirectSeal(target("0x123"), directSeal)).rejects.toMatchObject({
    status: 409,
    code: "seal_already_held",
  });

  admin.mockReset().mockRejectedValue(
    new Error("shard_invoke_reverted", {
      cause: "Execution failed. Failure reason: 0x0 ('seal credit differs').",
    }),
  );
  await expect(grantDirectSeal(target("0x123"), directSeal)).rejects.toMatchObject({
    status: 409,
    code: "already_credited",
  });

  admin.mockReset().mockRejectedValue(
    new Error("shard_invoke_reverted", {
      cause: "Execution failed. Failure reason: 0x0 ('game ended').",
    }),
  );
  await expect(creditFriendFragments(target("0x123"), credit)).rejects.toMatchObject({
    status: 409,
    code: "game_ended",
  });
  await expect(creditFriendPack(target("0x123"), packCredit)).rejects.toMatchObject({
    status: 409,
    code: "game_ended",
  });
  await expect(grantDirectSeal(target("0x123"), directSeal)).rejects.toMatchObject({
    status: 409,
    code: "game_ended",
  });

  admin.mockReset().mockRejectedValue(new Error("shard_receipt_unavailable"));
  await expect(grantDirectSeal(target("0x123"), directSeal)).rejects.toMatchObject({
    status: 503,
    code: "seal_grant_unavailable",
  });

  admin.mockReset();
  await expect(grantDirectSeal(target(null), directSeal)).rejects.toMatchObject({
    status: 404,
    code: "account_unavailable",
  });
  await expect(grantDirectSeal(target("0x123"), { ...directSeal, chainId: "0x2" })).rejects.toMatchObject({
    status: 409,
    code: "shard_chain_differs",
  });
  expect(admin).not.toHaveBeenCalled();
});

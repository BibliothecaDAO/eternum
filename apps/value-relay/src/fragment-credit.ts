import { Schema } from "effect";
import { STARKNET_WALLET_FRAGMENTS, starknetWalletCreditId } from "@bibliothecadao/eternum/starknet-wallet-grant";
import { ShardOperator, type ShardTarget } from "@realms-world/value-ledger/shard";
import { CairoCustomEnum, hash } from "starknet";
import { nativeFactModels, type NativeRows } from "../../../contracts/l3/world-native/schema/client.gen";
import { sameFelt, type ShardConnection } from "./shard-rpc";
import { mapOperatorChainError } from "./chain-refusal";
import { PlayerRequestError } from "./player-request";

const HEX_ID = /^0x[0-9a-f]{1,64}$/i;
const SHOP_PACK_IDS = nativeFactModels.PackClaimed.fields.pack_id
  .enum as readonly NativeRows["PackClaimed"]["pack_id"][];

export const FriendCredit = Schema.Struct({
  chainId: Schema.String.pipe(Schema.check(Schema.isPattern(HEX_ID))),
  gameId: Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum: 1, maximum: 0xffffffff }))),
  realmsId: Schema.String.pipe(Schema.check(Schema.isPattern(HEX_ID))),
  id: Schema.String.pipe(Schema.check(Schema.isPattern(/^[!-~]{1,200}$/))),
  amount: Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum: 1, maximum: 1_000_000 }))),
});
export type FriendCredit = typeof FriendCredit.Type;

export const PackCredit = Schema.Struct({
  chainId: Schema.String.pipe(Schema.check(Schema.isPattern(HEX_ID))),
  gameId: Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum: 1, maximum: 0xffffffff }))),
  realmsId: Schema.String.pipe(Schema.check(Schema.isPattern(HEX_ID))),
  id: Schema.String.pipe(Schema.check(Schema.isPattern(/^[!-~]{1,200}$/))),
  packId: Schema.Literals(SHOP_PACK_IDS),
});
export type PackCredit = typeof PackCredit.Type;

export const DirectSealGrant = Schema.Struct({
  chainId: Schema.String.pipe(Schema.check(Schema.isPattern(HEX_ID))),
  gameId: Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum: 1, maximum: 0xffffffff }))),
  realmsId: Schema.String.pipe(Schema.check(Schema.isPattern(HEX_ID))),
  id: Schema.String.pipe(Schema.check(Schema.isPattern(/^[!-~]{1,200}$/))),
});
export type DirectSealGrant = typeof DirectSealGrant.Type;

export const StarknetWalletGrant = Schema.Struct({
  chainId: Schema.String.pipe(Schema.check(Schema.isPattern(HEX_ID))),
  gameId: Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum: 1, maximum: 0xffffffff }))),
  realmsId: Schema.String.pipe(Schema.check(Schema.isPattern(HEX_ID))),
});
export type StarknetWalletGrant = typeof StarknetWalletGrant.Type;

interface FragmentCreditTarget {
  connection: ShardConnection;
  operatorAddress: string;
  privateKey: string;
  identity: { accountForRealmsId(id: string): Promise<string | null> };
}

async function resolveOperator(target: FragmentCreditTarget, chainId: string, realmsId: string) {
  if (!sameFelt(target.connection.chainId, chainId)) throw new PlayerRequestError(409, "shard_chain_differs");
  const account = await target.identity.accountForRealmsId(realmsId);
  if (!account) throw new PlayerRequestError(404, "account_unavailable");
  const operator = new ShardOperator({
    ...target.connection,
    accountAddress: target.operatorAddress,
    privateKey: target.privateKey,
  } satisfies ShardTarget);
  return { account, operator };
}

export async function creditFriendFragments(target: FragmentCreditTarget, credit: FriendCredit) {
  const { account, operator } = await resolveOperator(target, credit.chainId, credit.realmsId);
  const onChain = {
    id: hash.starknetKeccak(credit.id).toString(),
    account,
    amount: credit.amount,
  };
  try {
    await operator.admin("credit_fragments", { game_id: credit.gameId, credit: onChain });
  } catch (error) {
    throw mapOperatorChainError(error, {
      unavailable: "fragment_credit_unavailable",
      invalid: "invalid_fragment_credit",
    });
  }
  return { id: onChain.id };
}

export async function creditFriendPack(target: FragmentCreditTarget, credit: PackCredit) {
  const { account, operator } = await resolveOperator(target, credit.chainId, credit.realmsId);
  const onChain = {
    id: hash.starknetKeccak(credit.id).toString(),
    account,
    pack_id: new CairoCustomEnum({ [credit.packId]: {} }),
  };
  try {
    await operator.admin("credit_pack", { game_id: credit.gameId, credit: onChain });
  } catch (error) {
    throw mapOperatorChainError(error, {
      unavailable: "pack_credit_unavailable",
      invalid: "invalid_pack_credit",
    });
  }
  return { id: onChain.id };
}

export async function grantDirectSeal(target: FragmentCreditTarget, grant: DirectSealGrant) {
  const { account, operator } = await resolveOperator(target, grant.chainId, grant.realmsId);
  const onChain = {
    id: hash.starknetKeccak(grant.id).toString(),
    account,
  };
  try {
    await operator.admin("credit_seal", { game_id: grant.gameId, credit: onChain });
  } catch (error) {
    throw mapOperatorChainError(error, {
      unavailable: "seal_grant_unavailable",
      invalid: "invalid_direct_seal",
    });
  }
  return { id: onChain.id, granted: true, account };
}

export async function grantStarknetWallet(target: FragmentCreditTarget, grant: StarknetWalletGrant) {
  const { account, operator } = await resolveOperator(target, grant.chainId, grant.realmsId);
  const onChain = {
    id: starknetWalletCreditId(BigInt(account)).toString(),
    account,
    amount: STARKNET_WALLET_FRAGMENTS,
  };
  try {
    await operator.admin("credit_fragments", { game_id: grant.gameId, credit: onChain });
  } catch (error) {
    throw mapOperatorChainError(error, {
      unavailable: "fragment_credit_unavailable",
      invalid: "invalid_fragment_credit",
    });
  }
  return { id: onChain.id, account };
}

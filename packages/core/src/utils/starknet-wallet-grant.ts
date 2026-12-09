import { hash } from "starknet";
import { nativeFragmentConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";

export const STARKNET_REALM_SKIN = 6;
export const STARKNET_WALLET_FRAGMENTS = nativeFragmentConstants.STARKNET_WALLET_FRAGMENTS;

export const starknetWalletCreditId = (account: bigint): bigint =>
  BigInt(hash.computePoseidonHashOnElements([STARKNET_REALM_SKIN, account]));

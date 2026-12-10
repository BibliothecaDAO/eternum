import { nativeFragmentConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";
import { poseidonOf } from "./hashing";

export const STARKNET_REALM_SKIN = 6;

export const starknetWalletCredit = (account: bigint) => ({
  id: BigInt(poseidonOf([STARKNET_REALM_SKIN, account])),
  account,
  amount: nativeFragmentConstants.STARKNET_WALLET_FRAGMENTS,
});

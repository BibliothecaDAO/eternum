import { hash } from "starknet";
import { nativeFragmentConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";

export const STARKNET_REALM_SKIN = 6;

export const starknetWalletCredit = (account: bigint) => ({
  id: BigInt(hash.computePoseidonHashOnElements([STARKNET_REALM_SKIN, account])),
  account,
  amount: nativeFragmentConstants.STARKNET_WALLET_FRAGMENTS,
});

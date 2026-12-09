import { RACE_CLAIM_WINDOW_SECONDS } from "../../../../packages/value-ledger/src/codecs";
import { PAYOUT_WALLET_CHANGE_SECONDS } from "../../../../packages/value-ledger/src/payout-wallet";
import { STARKNET_WALLETS } from "../../../game/src/ui/modules/identity/starknet-wallets";

const walletNames = [...new Set(STARKNET_WALLETS.map(({ name }) => name))];

export const PAYOUT_WALLET = {
  changeHoldHours: PAYOUT_WALLET_CHANGE_SECONDS / 3600,
  claimWindowDays: RACE_CLAIM_WINDOW_SECONDS / 86400,
  wallets:
    walletNames.length > 2
      ? `${walletNames.slice(0, -1).join(", ")}, or ${walletNames.at(-1)}`
      : walletNames.join(" or "),
};

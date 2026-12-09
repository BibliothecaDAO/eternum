import { RACE_CLAIM_WINDOW_SECONDS } from "../../../../packages/value-ledger/src/codecs";
import { PAYOUT_WALLET_CHANGE_SECONDS } from "../../../../packages/value-ledger/src/payout-wallet";
import { words } from "../../../game/src/ui/design-system/kit/words";

const walletNames = [words.wallet.ready, words.wallet.braavos, words.wallet.bramble, words.wallet.controller];

export const PAYOUT_WALLET = {
  changeHoldHours: PAYOUT_WALLET_CHANGE_SECONDS / 3600,
  claimWindowDays: RACE_CLAIM_WINDOW_SECONDS / 86400,
  wallets: `${walletNames.slice(0, -1).join(", ")}, or ${walletNames.at(-1)}`,
};

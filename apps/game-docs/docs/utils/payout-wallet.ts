import { WALLET_SENDS_PER_DAY } from "../../../../packages/identity/src/account-rules";
import { RACE_CLAIM_WINDOW_SECONDS } from "../../../../packages/value-ledger/src/codecs";
import { PAYOUT_WALLET_CHANGE_SECONDS } from "../../../../packages/value-ledger/src/payout-wallet";
import { CONTROLLER_MIGRATION_HOST, words } from "../../../game/src/ui/design-system/kit/words";
import { STARKNET_WALLET_NAME_LIST, WALLET_TO_GET } from "../../../game/src/ui/modules/identity/starknet-wallets";

export const PAYOUT_WALLET = {
  changeHoldHours: PAYOUT_WALLET_CHANGE_SECONDS / 3600,
  claimWindowDays: RACE_CLAIM_WINDOW_SECONDS / 86400,
  sendsPerDay: WALLET_SENDS_PER_DAY,
  afterDeletion: words.accountDeletion.walletStays.join(" "),
  sendNeeds: words.wallet.sendNeeds,
  wallets: new Intl.ListFormat("en", { type: "disjunction" }).format(STARKNET_WALLET_NAME_LIST),
  walletToGet: {
    name: WALLET_TO_GET.name,
    button: words.wallet.getWallet(WALLET_TO_GET.name),
    about: words.wallet.brambleLine,
  },
  controller: {
    name: words.wallet.controller,
    notice: words.wallet.switchWallet,
    change: words.wallet.changePayout,
    replace: words.wallet.replace,
    create: words.wallet.createWallet,
    link: words.wallet.linkOwnWallet,
    copy: words.wallet.copyAddress,
    move: words.wallet.controllerAssets,
    host: CONTROLLER_MIGRATION_HOST,
    url: `https://${CONTROLLER_MIGRATION_HOST}/`,
  },
};

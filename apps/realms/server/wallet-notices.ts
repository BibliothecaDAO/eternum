import {
  payoutWalletEmail,
  walletRecoveredEmail,
  walletRecoveryEmail,
} from "@bibliothecadao/notifications/player-emails";
import { REALMS_DISCORD_URL } from "@realms-world/chain";
import { sendIdentityEmail } from "./sign-in-codes";
import type { SendWalletNotice } from "./wallet-changes";

/** A queued notice as its email: the payout wallet's change, or a recovery of the default wallet at `address`. */
export const resendWalletNotices =
  (apiKey: string, appUrl: string): SendWalletNotice =>
  (email, address, id, kind) => {
    if (kind === "payout")
      return sendIdentityEmail(apiKey, payoutWalletEmail({ to: email, address, appUrl, idempotencyKey: id }));
    // Thrown, the notice stays queued and its failure is logged at each retry.
    if (address === null) throw new Error("recovery_notice_without_wallet");
    const notice = { to: email, wallet: address, appUrl, idempotencyKey: id };
    return sendIdentityEmail(
      apiKey,
      kind === "recovery"
        ? walletRecoveryEmail(notice)
        : walletRecoveredEmail({ ...notice, contactUrl: REALMS_DISCORD_URL }),
    );
  };

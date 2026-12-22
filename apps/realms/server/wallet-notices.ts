import {
  backupAddedEmail,
  backupRemovedEmail,
  backupStartedEmail,
  payoutWalletEmail,
  walletRecoveredEmail,
  walletRecoveryEmail,
} from "@bibliothecadao/notifications/player-emails";
import { REALMS_DISCORD_URL } from "@realms-world/chain";
import type { IdentityEnv } from "./env";
import { sendIdentityEmail } from "./sign-in-codes";
import type { SendWalletNotice } from "./wallet-changes";

/** A queued notice as its email: the payout wallet's change, or a recovery of the default wallet at `address`. */
export const resendWalletNotices =
  ({
    RESEND_API_KEY: apiKey,
    BASE_URL: appUrl,
    WALLET_BACKUP_PAGE: backupPage,
  }: Pick<IdentityEnv, "RESEND_API_KEY" | "BASE_URL" | "WALLET_BACKUP_PAGE">): SendWalletNotice =>
  (email, address, id, kind, readyAt) => {
    if (kind === "payout")
      return sendIdentityEmail(apiKey, payoutWalletEmail({ to: email, address, appUrl, idempotencyKey: id }));
    // Thrown, the notice stays queued and its failure is logged at each retry.
    if (address === null) throw new Error("recovery_notice_without_wallet");
    const change = { to: email, backup: address, appUrl, idempotencyKey: id };
    if (kind === "backup-removed") return sendIdentityEmail(apiKey, backupRemovedEmail(change));
    if (kind === "backup-added") {
      if (!backupPage) throw new Error("backup_notice_without_page");
      return sendIdentityEmail(apiKey, backupAddedEmail({ ...change, backupPage }));
    }
    if (kind === "backup-started") {
      if (readyAt === null) throw new Error("backup_notice_without_date");
      return sendIdentityEmail(apiKey, backupStartedEmail({ ...change, readyAt }));
    }
    const notice = { to: email, wallet: address, appUrl, idempotencyKey: id };
    return sendIdentityEmail(
      apiKey,
      kind === "recovery"
        ? walletRecoveryEmail(notice)
        : walletRecoveredEmail({ ...notice, contactUrl: REALMS_DISCORD_URL }),
    );
  };

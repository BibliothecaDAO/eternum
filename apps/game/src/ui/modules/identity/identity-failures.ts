import { message } from "@bibliothecadao/types";
import { IdentityRequestError, type SocialProvider } from "@realms-world/identity";
import { L2_CHAIN } from "@/runtime/l2-rpc";
import { words } from "@/ui/design-system/kit/words";
import { PasskeyUnavailableError } from "./passkey";
import { UncertainSendNotKeptError } from "./uncertain-sends";

/** What the player asked for; each names its own failure. */
export type IdentityAction =
  | "social"
  | "handoff"
  | "send-code"
  | "code"
  | "link"
  | "unlink"
  | "portrait"
  | "wallet"
  | "send"
  | "wallet-change"
  | "recover"
  | "delete";

export class WrongNetworkError extends Error {}

/**
 * Each failure says what happened, then what to do about it (audit 10-27, F2): a refusal's way past it is an action,
 * never subtext. Where nothing can be done but wait, the wait is the action.
 */
const NAMED_REFUSALS: Record<string, string> = {
  get reauthenticate() {
    return message("identity.reauthenticate");
  },
  get INVALID_OTP() {
    return message("identity.INVALID_OTP");
  },
  get OTP_EXPIRED() {
    return words.signIn.codeExpired;
  },
  get TOO_MANY_ATTEMPTS() {
    return message("identity.TOO_MANY_ATTEMPTS");
  },
  get too_many_codes() {
    return words.signIn.tooManyCodes;
  },
  get code_not_sent() {
    return words.signIn.codeNotSent([]);
  },
  get no_codes_today() {
    return words.signIn.noCodesToday([]);
  },
  get too_many_sign_ins() {
    return words.signIn.networkBusy;
  },
  get WALLET_UNSUPPORTED() {
    return words.wallet.controllerRefused;
  },
  get WALLET_NOT_DEPLOYED() {
    return message("identity.WALLET_NOT_DEPLOYED", { label: L2_CHAIN.label });
  },
  get WALLET_LINKED_ELSEWHERE() {
    return message("identity.WALLET_LINKED_ELSEWHERE");
  },
  get email_not_verified() {
    return message("identity.email_not_verified");
  },
  get email_not_found() {
    return message("identity.email_not_found");
  },
  get account_not_linked() {
    return message("identity.account_not_linked");
  },
  get access_denied() {
    return message("identity.access_denied");
  },
  get please_restart_the_process() {
    return message("identity.please_restart_the_process");
  },
  get HANDOFF_NOT_STARTED() {
    return message("identity.HANDOFF_NOT_STARTED");
  },
  get WALLET_ALREADY_LINKED() {
    return message("identity.WALLET_ALREADY_LINKED");
  },
  get PASSKEY_INVALID() {
    return message("identity.PASSKEY_INVALID");
  },
  get SPONSOR_UNAVAILABLE() {
    return message("identity.SPONSOR_UNAVAILABLE");
  },
  get SPONSOR_CAP_REACHED() {
    return message("identity.SPONSOR_CAP_REACHED");
  },
  get SEND_UNAVAILABLE() {
    return message("identity.SEND_UNAVAILABLE");
  },
  get SEND_CAP_REACHED() {
    return message("identity.SEND_CAP_REACHED");
  },
  get SEND_TOO_COSTLY() {
    return message("identity.SEND_TOO_COSTLY");
  },
  get PAYMASTER_REFUSED() {
    return message("identity.PAYMASTER_REFUSED");
  },
  get RECOVERY_UNDER_WAY() {
    return message("identity.RECOVERY_UNDER_WAY");
  },
  get CANCEL_REFUSED() {
    return message("identity.CANCEL_REFUSED");
  },
  get DELETE_DURING_RECOVERY() {
    return message("identity.DELETE_DURING_RECOVERY");
  },
  // Never "not sent": the paymaster's answer was lost, and it may have gone through.
  get SEND_UNCERTAIN() {
    return message("identity.SEND_UNCERTAIN");
  },
};

const WALLET_CHANGE_REFUSALS: Record<string, string> = {
  get BACKUP_UNAVAILABLE() {
    return words.wallet.backup.closed;
  },
  get BACKUP_ALREADY_SET() {
    return message("walletChange.BACKUP_ALREADY_SET");
  },
  get BACKUP_NOT_PROVEN() {
    return message("walletChange.BACKUP_NOT_PROVEN");
  },
  get RECOVERY_UNDER_WAY() {
    return message("walletChange.RECOVERY_UNDER_WAY");
  },
  get SPONSOR_UNAVAILABLE() {
    return words.wallet.backup.closed;
  },
  get SPONSOR_CAP_REACHED() {
    return message("walletChange.SPONSOR_CAP_REACHED");
  },
  get PAYMASTER_REFUSED() {
    return message("walletChange.PAYMASTER_REFUSED");
  },
  get SEND_UNCERTAIN() {
    return message("walletChange.SEND_UNCERTAIN");
  },
};

const FALLBACK: Record<IdentityAction, string> = {
  get social() {
    return message("identity.social");
  },
  get handoff() {
    return message("identity.handoff");
  },
  get "send-code"() {
    return message("identity.send-code");
  },
  get code() {
    return message("identity.social");
  },
  get link() {
    return message("identity.link");
  },
  get unlink() {
    return message("identity.unlink");
  },
  get portrait() {
    return message("identity.portrait");
  },
  get wallet() {
    return message("identity.wallet");
  },
  get send() {
    return message("identity.send");
  },
  get "wallet-change"() {
    return message("identity.wallet-change");
  },
  get recover() {
    return message("identity.recover");
  },
  get delete() {
    return message("identity.delete");
  },
};

/** One sentence per failure the player can act on; the detail goes to the console. */
export const failureSentence = (action: IdentityAction, cause: unknown): string => {
  console.error("identity_action_failed", { action, error: cause instanceof Error ? cause.message : cause });
  const code = cause instanceof IdentityRequestError ? cause.code : undefined;
  if (action === "wallet-change" && code && WALLET_CHANGE_REFUSALS[code]) return WALLET_CHANGE_REFUSALS[code];
  if (code && NAMED_REFUSALS[code]) return NAMED_REFUSALS[code];
  if (cause instanceof WrongNetworkError) return message("notice.wrongNetwork", { label: L2_CHAIN.label });
  if (cause instanceof UncertainSendNotKeptError) return message("notice.storageFull");
  if (cause instanceof PasskeyUnavailableError) return message("notice.passkeysUnavailable");
  // Asked to make a passkey this device already holds (a recovery's excludeCredentials).
  if ((cause as { name?: unknown } | null)?.name === "InvalidStateError") return message("notice.passkeyExists");
  // The browser's own refusal: the player closed the passkey sheet, or it timed out.
  if ((cause as { name?: unknown } | null)?.name === "NotAllowedError") return message("notice.passkeyCancelled");
  return FALLBACK[action];
};

export const sendCodeFailure = (providers: readonly SocialProvider[], cause: unknown): string => {
  const sentence = failureSentence("send-code", cause);
  const code = cause instanceof IdentityRequestError ? cause.code : undefined;
  if (code === "code_not_sent") return words.signIn.codeNotSent(providers);
  return code === "no_codes_today" ? words.signIn.noCodesToday(providers) : sentence;
};

/** The server names why a name was refused (NAME_TAKEN, NAME_INVALID:<rule>); the player reads one sentence. */
export const nameRefusal = (cause: unknown): string => {
  const reason = cause instanceof Error ? cause.message : "";
  if (reason === "NAME_TAKEN") return message("notice.nameTaken");
  if (reason.startsWith("NAME_INVALID:"))
    return message("notice.nameRule", { rule: reason.slice("NAME_INVALID:".length) });
  console.error("identity_name_claim_failed", { error: reason });
  return message("notice.nameFailed");
};

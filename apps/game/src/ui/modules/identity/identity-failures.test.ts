import { L2_CHAIN } from "@/runtime/l2-rpc";
import { message } from "@bibliothecadao/types";
import { IdentityRequestError } from "@realms-world/identity";
import { afterEach, expect, it, vi } from "vitest";

import { words } from "@/ui/design-system/kit/words";
import { failureSentence, nameRefusal, type IdentityAction, WrongNetworkError } from "./identity-failures";

afterEach(() => vi.restoreAllMocks());

const refused = (action: IdentityAction, code: string) => failureSentence(action, new IdentityRequestError(400, code));

// Every failure the player meets while signing in or linking, as they read it: what happened, then what to do (audit
// 10-27, F2: the recovery steps were cut as subtext; they are the way past the failure).
it.each([
  ["code", "INVALID_OTP", message("identity.INVALID_OTP")],
  ["code", "OTP_EXPIRED", words.signIn.codeExpired],
  ["code", "TOO_MANY_ATTEMPTS", message("identity.TOO_MANY_ATTEMPTS")],
  ["send-code", "too_many_codes", words.signIn.tooManyCodes],
  ["send-code", "code_not_sent", words.signIn.codeNotSent([])],
  ["send-code", "no_codes_today", words.signIn.noCodesToday([])],
  ["send-code", "too_many_sign_ins", words.signIn.networkBusy],
  ["code", "too_many_sign_ins", words.signIn.networkBusy],
  ["handoff", "too_many_sign_ins", words.signIn.networkBusy],
  ["social", "too_many_sign_ins", words.signIn.networkBusy],
  ["link", "WALLET_NOT_DEPLOYED", message("identity.WALLET_NOT_DEPLOYED", { label: L2_CHAIN.label })],
  ["link", "WALLET_LINKED_ELSEWHERE", message("identity.WALLET_LINKED_ELSEWHERE")],
  ["social", "email_not_verified", message("identity.email_not_verified")],
  ["social", "email_not_found", message("identity.email_not_found")],
  ["social", "account_not_linked", message("identity.account_not_linked")],
  ["social", "access_denied", message("identity.access_denied")],
  ["social", "please_restart_the_process", message("identity.please_restart_the_process")],
  ["handoff", "HANDOFF_NOT_STARTED", message("identity.HANDOFF_NOT_STARTED")],
  ["wallet", "reauthenticate", message("identity.reauthenticate")],
] as const)("says what to do when %s is refused with %s", (action, code, sentence) => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(refused(action, code)).toBe(sentence);
});

it.each([
  ["social", message("identity.social")],
  ["handoff", message("identity.handoff")],
  ["send-code", message("identity.send-code")],
  ["code", message("identity.social")],
  ["link", message("identity.link")],
  ["unlink", message("identity.unlink")],
  ["portrait", message("identity.portrait")],
] as const)("offers a retry when %s fails for a reason with no name", (action, sentence) => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(failureSentence(action, new Error("RPC unavailable"))).toBe(sentence);
  expect(refused(action, "state_mismatch")).toBe(sentence);
});

it("names the network to switch a wallet to, and a refused name's rule or a retry", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(failureSentence("link", new WrongNetworkError())).toBe(
    message("notice.wrongNetwork", { label: L2_CHAIN.label }),
  );
  expect(nameRefusal(new Error("NAME_TAKEN"))).toBe(message("notice.nameTaken"));
  expect(nameRefusal(new Error("NAME_INVALID:3 to 16 letters"))).toBe("Names use 3 to 16 letters.");
  expect(nameRefusal(new Error("timeout"))).toBe(message("notice.nameFailed"));
});

import { sendEmail, type Email } from "@bibliothecadao/notifications/email";
import { signInCodeEmail } from "@bibliothecadao/notifications/player-emails";
import { SIGN_IN_CODE_SECONDS } from "@realms-world/identity";

const SENDING_SECONDS = 20;

/** Delivers a one-time sign-in code to an email address; the provider sits behind this one call. */
export type SendSignInCode = (email: string, code: string) => Promise<void>;

/** The sign-in code email, sent with the environment's RESEND_API_KEY; its button and footer open the app at appUrl. */
export const resendSignInCodes =
  (apiKey: string, appUrl: string): SendSignInCode =>
  async (email, code) => {
    const mail = signInCodeEmail({ to: email, code, minutes: SIGN_IN_CODE_SECONDS / 60, appUrl });
    const lastTry = Date.now() + SENDING_SECONDS * 1000;
    let response = await sendEmail(apiKey, mail);
    while ((await isSendingTooFast(response)) && Date.now() < lastTry) {
      await nextTurn(response);
      response = await sendEmail(apiKey, mail);
    }
    requireAccepted(response);
  };

/** An identity email the caller must know was accepted: a refusal throws, so the code or notice is not lost silently. */
export async function sendIdentityEmail(apiKey: string, email: Email): Promise<void> {
  requireAccepted(await sendEmail(apiKey, email));
}

const requireAccepted = (response: Response): void => {
  if (!response.ok) throw new Error(`Identity email delivery refused: ${response.status}`);
};

const isSendingTooFast = async (response: Response): Promise<boolean> => {
  if (response.status !== 429) return false;
  const refusal = (await response
    .clone()
    .json()
    .catch(() => null)) as { name?: unknown } | null;
  return refusal?.name === "rate_limit_exceeded";
};

const nextTurn = (response: Response): Promise<void> => {
  const seconds = Number(response.headers.get("retry-after")) || 1;
  return new Promise((resolve) => setTimeout(resolve, (seconds + Math.random()) * 1000));
};

import { Effect } from "effect";
import { encodeChainName } from "@realms-world/chain";
import { finishAccountDeletions } from "./account-deletion";
import { walletChainServicesOf } from "./auth";
import { superviseNotifiers } from "./directory";
import { fragmentPaymentWorldOf, settleFragmentPayments } from "./fragment-payments";
import type { IdentityEnv } from "./env";
import { messageOf } from "./error-message";
import { identityL2Configuration } from "./l2";
import { checkLayerswapRoutesWhenDue, routeCheckWorldOf } from "./layerswap-routes";
import {
  deliverQueuedWelcomePacks,
  deliverSeals,
  giftSealWorldOf,
  mintBoughtGiftSeals,
  sealCodeWorldOf,
} from "./seal-codes";
import { settleShareInvites, shareWorldOf } from "./shares";
import { forgetPastSignInMails } from "./sign-in-mails";
import { grantStarknetWallets, starknetWalletGrantWorldOf } from "./starknet-wallet-grants";
import { convertShopPayments, shopConversionWorldOf } from "./shop-conversion";
import { tellBackupStarts } from "./wallet-backup-watch";
import { deliverWalletNotices } from "./wallet-changes";
import { resendWalletNotices } from "./wallet-notices";
import { finishRecoveries } from "./wallet-recovery";
import { checkRecoveriesWhenDue, recoveryCheckWorldOf } from "./wallet-recovery-check";
import { deliverRecoveryPushes } from "./wallet-recovery-push";

type CronSteps = Readonly<Record<string, () => Promise<unknown>>>;

export const identityCronSteps = (env: IdentityEnv): CronSteps => ({
  "settle shop payments": () => settleFragmentPayments(fragmentPaymentWorldOf(env)),
  "supervise shard notifiers": () => superviseNotifiers(env.DB, env.SHARD_NOTIFIER),
  "finish wallet recoveries": () => finishWalletRecoveries(env),
  "tell backup wallet starts": () => tellBackupStarts({ ...walletChainServicesOf(env), db: env.DB, now: Date.now }),
  "deliver wallet notices": () => Effect.runPromise(deliverWalletNotices(env.DB, resendWalletNotices(env))),
  "deliver recovery pushes": () => deliverRecoveryPushes(env),
  "check wallet recoveries": () => checkRecoveriesWhenDue(recoveryCheckWorldOf(env)),
  "forget past sign-in mails": () => forgetPastSignInMails(env.DB),
  "finish account deletions": () => finishAccountDeletions(env),
  "mint bought gift Seals": () => mintBoughtGiftSeals(giftSealWorldOf(env, fetch)),
  "deliver redeemed Seals": () => deliverSeals(sealCodeWorldOf(env, fetch)),
  "deliver queued Welcome Packs": () => deliverQueuedWelcomePacks(sealCodeWorldOf(env, fetch)),
  "grant Starknet wallets": () => grantStarknetWallets(starknetWalletGrantWorldOf(env, fetch)),
  "settle share invites": () => settleShareInvites(shareWorldOf(env, fetch)),
  "convert shop payments": () => convertShopPaymentsOf(env),
  "check Layerswap routes": () => checkLayerswapRoutesWhenDue(routeCheckWorldOf(env)),
});

const convertShopPaymentsOf = async (env: IdentityEnv) => {
  const world = shopConversionWorldOf(env);
  if (world) await convertShopPayments(world);
};

export async function runCronSteps(steps: CronSteps): Promise<void> {
  const failed: string[] = [];
  for (const [step, run] of Object.entries(steps)) {
    try {
      await run();
    } catch (error) {
      failed.push(step);
      console.error(JSON.stringify({ event: "identity_cron_step_failed", step, error: messageOf(error) }));
    }
  }
  if (failed.length > 0) throw new Error(`identity_cron_steps_failed: ${failed.join(", ")}`);
}

const finishWalletRecoveries = async (env: IdentityEnv) => {
  const chain = walletChainServicesOf(env);
  if (!chain.paymaster.canSponsor) return;
  const chainId = encodeChainName(identityL2Configuration(env).chainId);
  await finishRecoveries({ ...chain, db: env.DB, guardian: env.GUARDIAN, chainId });
};

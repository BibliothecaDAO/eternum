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
import { deliverLeaderGifts, settleLeaderFriends } from "./referral-leaders";
import {
  deliverQueuedWelcomePacks,
  deliverSeals,
  giftSealWorldOf,
  mintBoughtGiftSeals,
  sealCodeWorldOf,
} from "./seal-codes";
import { settleShareInvites, shareWorldOf } from "./shares";
import { grantStarknetWallets, starknetWalletGrantWorldOf } from "./starknet-wallet-grants";
import { convertShopPayments, shopConversionWorldOf } from "./shop-conversion";
import { raceEndedAt } from "./player-accounts";
import type { NamedGame } from "./shop-game";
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
  "deliver wallet notices": () =>
    Effect.runPromise(deliverWalletNotices(env.DB, resendWalletNotices(env.RESEND_API_KEY, env.BASE_URL))),
  "deliver recovery pushes": () => deliverRecoveryPushes(env),
  "check wallet recoveries": () => checkRecoveriesWhenDue(recoveryCheckWorldOf(env)),
  "finish account deletions": () => finishAccountDeletions(env),
  "mint bought gift Seals": () => mintBoughtGiftSeals(giftSealWorldOf(env, fetch)),
  "deliver redeemed Seals": () => deliverSeals(sealCodeWorldOf(env, fetch)),
  "deliver queued Welcome Packs": () => deliverQueuedWelcomePacks(sealCodeWorldOf(env, fetch)),
  "grant Starknet wallets": () => grantStarknetWallets(starknetWalletGrantWorldOf(env, fetch)),
  "settle share invites": () => settleShareInvites(shareWorldOf(env, fetch)),
  "settle leader friends": () => settleLeaderFriends(leaderWorldOf(env)),
  "deliver leader gifts": () => deliverLeaderGifts(leaderWorldOf(env)),
  "convert shop payments": () => convertShopPaymentsOf(env),
  "check Layerswap routes": () => checkLayerswapRoutesWhenDue(routeCheckWorldOf(env)),
});

const convertShopPaymentsOf = async (env: IdentityEnv) => {
  const world = shopConversionWorldOf(env);
  if (world) await convertShopPayments(world);
};

const nowSeconds = () => Math.floor(Date.now() / 1000);

const leaderWorldOf = (env: IdentityEnv) => ({
  ...shareWorldOf(env, fetch),
  raceEndedAt: (season: NamedGame) => raceEndedAt(env, fetch, season),
  now: nowSeconds,
});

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

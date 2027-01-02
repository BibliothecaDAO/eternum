import { gameLogin } from "./game-login";
import { playGameAccess } from "./game-registration";
import { handlePayoutIdentity } from "./payout-identity";
import {
  isPartner,
  presentsOperatorToken,
  SEASON_ONE_PLAYERS_PATH,
  SEASON_ZERO_PLAYER_PATH,
  SHARE_PATH,
  type Partner,
} from "@realms-world/identity";

import { accountApproverOn, firstAccountClassOn } from "@realms-world/identity/account";
import { listedAccountChain } from "./account-chain";
import { handleAccountDeletion } from "./account-deletion";
import { handleAccountHistory } from "./account-history";
import { signInCodeKey, type IdentityAuth } from "./auth";
import { handleChatRetention } from "./chat/retention";
import { routeChat } from "./chat/routes";
import { clientNetworkOf } from "./client-network";
import { clientReportAt, logClientReport } from "./client-reports";
import { handleBotDeviceApproval, handleDeviceChange } from "./devices";
import { handleUnapprovedDeviceRemoval, handleUnapprovedDevices } from "./unapproved-devices";
import { giveSignInMailBack, handleSignInMailsHealth, takeSignInMail, uncountSignInMail } from "./sign-in-mails";
import { claimSocialHandoff, returnFromProvider, startSocialSignIn } from "./social-handoff";
import {
  directoryShard,
  handleDirectory,
  handleDirectoryHistory,
  handleRegisterShard,
  handleRemoveShard,
} from "./directory";
import { socialProvidersOf, type IdentityEnv } from "./env";
import { json } from "./http";
import { evmNodeUrlsOf } from "./evm-nodes";
import { handleGloryCarry, handleSkinGrant, handleOperatorCredit } from "./fragment-credit";
import { handleOperatorAward } from "./operator-credits";
import { keepBrowser, noteBrowser } from "./browsers";
import { firstTouchOf, noteFirstTouch } from "./first-touch";
import { ekuboQuote } from "./lords-price";
import { handleFragmentPrice } from "./fragment-price";
import {
  fragmentPaymentWorldOf,
  handleFragmentPay,
  handleFragmentQuoteStatus,
  handleShopRefunded,
  handleShopRefunds,
  lordsPayeeOf,
} from "./fragment-payments";
import {
  externalPaymentWorldOf,
  handleExternalPay,
  handleExternalQuoteStatus,
  handleExternalQuote,
  handleWalletSources,
} from "./external-payments";
import { handleLayerswapAuthorize, handleLayerswapWebhook } from "./layerswap-payments";
import { handlePaymentMethods } from "./payment-methods";
import { handleStripeIntent, handleStripePayment, handleStripeWebhook, stripePaymentWorldOf } from "./stripe-payments";
import { shopAccessOf, shopEntitlementsOf, shopStandingOf } from "./shop-game";
import { handleOpeningProgress } from "./opening-progress";
import { handleOrderIntent } from "./order-intent";
import { readSeason } from "./launch-calendar";
import {
  awardCodeMinterOf,
  giftSealWorldOf,
  handleGiftedSealCodes,
  handleOperatorSealCodes,
  handleSealCode,
  sealCodeKeysOf,
  sealCodeWorldOf,
} from "./seal-codes";
import { handleNotificationPreferences } from "./notification-preferences";
import { NEWS_EMAIL_OPT_OUT_PATH } from "./news-email-link";
import { handleNewsEmailOptOut } from "./news-email-opt-out";
import { handleProfile, handleProfiles } from "./profiles";
import { handleKeepSeasonPlayers, handleSeasonOnePlayers, handleSeasonZeroPlayer } from "./season-players";
import { handleAccountCount, handleRevenue, readableByDocs } from "./public-stats";
import { handleLayerswapRoutes, routeCheckWorldOf } from "./layerswap-routes";
import { handleAccountsHealth, handleChatHealth } from "./health";
import { handlePushSubscriptions } from "./push-notifications";
import { handleShareCard, handleShareCardUpload, handleSharedPage } from "./share-cards";
import {
  handleCreateShare,
  handleJoinedShare,
  handleShareReport,
  handleSharePosted,
  handleShareTally,
  handleCreateInvite,
  handleShareFriends,
  handleShareVisit,
  handleInviteClaimOpen,
  claimShareCode,
  shareWorldOf,
} from "./shares";
import { REALM_MAPS } from "./realm-map-path";
import { realmMap } from "./realm-maps";
import { identityProvider } from "./l2";
import { readWalletEscape } from "./wallet-recovery";
import {
  handleAccountPartners,
  handleOperatorPartnerTags,
  handleOperatorPartnerWallets,
  handlePartnerCheck,
  type PartnerWorld,
} from "./partner-checks";
import { walletSignaturesOnBase } from "./wallet-signatures";
import { handleOperatorLeaders } from "./referral-leaders";

/** What the Worker reaches outside its bindings: the colo cache and the shards' Heralds. */
interface WorkerPlatform {
  cache: Cache;
  /** The game's page as its host serves it, for a shared link's address (/s/<code>), which this Worker's route takes. */
  fetchPage: (request: Request) => Promise<Response>;
  fetchShard: typeof fetch;
  readLaunchDirectory: () => Promise<{
    chains: { chainId: string; games: { gameId: number; slotId: number | null }[] }[];
  }>;
  afterResponse: (work: Promise<unknown>) => void;
}

export const routeIdentityRequest = async (
  request: Request,
  env: IdentityEnv,
  auth: IdentityAuth,
  platform: WorkerPlatform,
) => {
  const { pathname } = new URL(request.url);
  if (pathname.startsWith(REALM_MAPS)) return realmMap(request, env, platform.cache);
  if (pathname.startsWith(`${SHARE_PATH}/`) && request.method === "GET")
    return handleSharedPage(request, { db: env.DB, cards: env.SHARE_CARDS, origin: env.BASE_URL }, platform.fetchPage);
  if (pathname.startsWith("/api/auth/")) {
    const refusal = await refusedByAuthBudgets(env, request, pathname);
    if (refusal) return refusal;
  }
  if (pathname === SEND_CODE_PATH && request.method === "POST") return sendCode(request, auth, env);
  if (pathname === ENTER_CODE_PATH && request.method === "POST") return enterCode(request, auth, env);
  if (pathname === "/api/auth/get-session" && request.method === "GET")
    return accountSession(request, auth, env.DB, platform.afterResponse);
  if (pathname === "/api/auth/providers" && request.method === "GET")
    return json({ providers: Object.keys(socialProvidersOf(env)) });
  if (pathname === "/api/auth/sign-in/social" && request.method === "POST")
    return startSocialSignIn(request, auth, env);
  // Every provider's return (Apple's POST is turned into this GET by better-auth).
  if (pathname.startsWith("/api/auth/callback/") && request.method === "GET")
    return returnFromProvider(request, auth, env);
  if (pathname === "/api/auth/social-handoff" && request.method === "POST") return claimSocialHandoff(request, env);
  if (WALLET_CALL_PATHS.has(pathname) && !(await withinPublicBudget(env, pathname, request)))
    return json({ error: "too_many_requests" }, 429);
  if (pathname.startsWith("/api/auth/")) return auth.handler(request);
  // A news email's stop link: its signature is its authority, and a mail client's one-click POST carries no Origin.
  if (pathname === NEWS_EMAIL_OPT_OUT_PATH && (request.method === "GET" || request.method === "POST"))
    return handleNewsEmailOptOut(request, env);
  if (pathname === "/api/challenge" || pathname === "/api/device") return gameLogin(request, env, pathname);
  if (requiresSameOrigin(request, pathname) && !isFromOurPage(request, env))
    return json({ error: "invalid_origin" }, 403);
  if (
    request.method === "POST" &&
    [
      "/api/game/registration/options",
      "/api/game/registration/finish",
      "/api/game/devices",
      "/api/game/devices/revoke",
    ].includes(pathname)
  )
    return playGameAccess(request, env, auth, pathname);
  if (isOperatorRoute(pathname) && !(await presentsOperatorToken(request, env.OPERATOR_TOKEN)))
    return json({ error: "unauthorized" }, 401);
  if (pathname === "/api/account" && request.method === "DELETE")
    return handleAccountDeletion(request, auth, env, (address) => readWalletEscape(identityProvider(env), address));
  if (pathname === "/api/devices" && request.method === "POST") {
    return handleDeviceChange(request, {
      auth,
      db: env.DB,
      guardian: env.GUARDIAN,
      relay: env.VALUE_RELAY,
      allowsChange: async (realmsId) => (await env.PUBLIC_RATE_LIMIT.limit({ key: `devices:${realmsId}` })).success,
    });
  }
  if (pathname === "/api/devices/bots" && request.method === "POST") {
    return handleBotDeviceApproval(request, {
      db: env.DB,
      guardian: env.GUARDIAN,
      relay: env.VALUE_RELAY,
    });
  }
  if (pathname === "/api/operator/devices/unapproved" && request.method === "POST")
    return handleUnapprovedDevices(request, { db: env.DB, guardian: env.GUARDIAN, relay: env.VALUE_RELAY });
  if (pathname === "/api/operator/devices/remove-unapproved" && request.method === "POST")
    return handleUnapprovedDeviceRemoval(request, { db: env.DB, guardian: env.GUARDIAN, relay: env.VALUE_RELAY });
  const clientReport = clientReportAt(pathname);
  if (clientReport && request.method === "POST") {
    if (!(await withinPublicBudget(env, clientReport.event, request))) return json({ error: "too_many_requests" }, 429);
    return logClientReport(request, clientReport);
  }
  if (pathname === "/api/profiles" && request.method === "GET") {
    if (!(await withinPublicBudget(env, "profiles", request))) return json({ error: "too_many_requests" }, 429);
    return readableByDocs(
      await handleProfiles(env.DB, new URL(request.url).searchParams.get("accounts")),
      env.ENVIRONMENT,
    );
  }
  if (pathname.startsWith("/api/profiles/") && request.method === "GET") {
    if (!(await withinPublicBudget(env, "profiles", request))) return json({ error: "too_many_requests" }, 429);
    return readableByDocs(await handleProfile(env.DB, pathname.slice("/api/profiles/".length)), env.ENVIRONMENT);
  }
  if (pathname === SEASON_ONE_PLAYERS_PATH && request.method === "GET") {
    if (!(await withinPublicBudget(env, "profiles", request))) return json({ error: "too_many_requests" }, 429);
    return handleSeasonOnePlayers(request, auth, env.DB);
  }
  if (pathname === SEASON_ZERO_PLAYER_PATH && request.method === "GET") {
    if (!(await withinPublicBudget(env, "profiles", request))) return json({ error: "too_many_requests" }, 429);
    return handleSeasonZeroPlayer(request, auth, env.DB);
  }
  if (pathname === "/api/stats/accounts" && request.method === "GET") {
    if (!(await withinPublicBudget(env, "stats", request))) return json({ error: "too_many_requests" }, 429);
    return readableByDocs(await handleAccountCount(request, env.DB, platform.cache), env.ENVIRONMENT);
  }
  if (pathname === "/api/stats/revenue" && request.method === "GET") {
    if (!(await withinPublicBudget(env, "stats", request))) return json({ error: "too_many_requests" }, 429);
    return readableByDocs(await handleRevenue(request, env.DB, platform.cache), env.ENVIRONMENT);
  }
  if (pathname === "/api/health/accounts" && request.method === "GET") return handleAccountsHealth(env);
  if (pathname === "/api/health/sign-in-mails" && request.method === "GET") return handleSignInMailsHealth(env);
  if (pathname === "/api/health/layerswap" && request.method === "GET")
    return handleLayerswapRoutes(routeCheckWorldOf(env));
  if (pathname === "/api/chat/health" && request.method === "GET") return handleChatHealth(env);
  if (pathname === "/api/operator/chat-retention" && request.method === "POST") {
    return handleChatRetention(request, env);
  }
  if (pathname.startsWith("/api/chat/")) return routeChat(request, env, auth, pathname);
  if (pathname === "/api/notifications/preferences") return handleNotificationPreferences(request, auth, env.DB);
  if (pathname === "/api/opening") return handleOpeningProgress(request, auth, env.DB);
  if (pathname === "/api/order-intent") {
    if (request.method === "GET" && !(await withinPublicBudget(env, "order-intent", request)))
      return json({ error: "too_many_requests" }, 429);
    return handleOrderIntent(request, auth, env.DB, () => readSeason(env.LAUNCH));
  }
  if (pathname === "/api/seal-code") {
    if (request.method === "POST" && !(await withinPublicBudget(env, "seal-code", request)))
      return json({ error: "too_many_attempts" }, 429);
    return handleSealCode(request, auth, sealCodeWorldOf(env, platform.fetchShard), (friend, code) =>
      claimShareCode(shareWorldOf(env, platform.fetchShard), friend, code),
    );
  }
  if (pathname === "/api/account/history") return handleAccountHistory(request, auth, env.DB);
  if (pathname === "/api/partners" && request.method === "GET")
    return handleAccountPartners(request, auth, partnerWorldOf(env));
  const partnerCheck = partnerOf(pathname, PARTNER_CHECK_PATH);
  if (partnerCheck) return handlePartnerCheck(request, auth, partnerWorldOf(env), partnerCheck);
  const partnerWallets = partnerOf(pathname, OPERATOR_PARTNER_WALLETS_PATH);
  if (partnerWallets) return handleOperatorPartnerWallets(request, env.DB, partnerWallets);
  const partnerTags = partnerOf(pathname, OPERATOR_PARTNER_TAGS_PATH);
  if (partnerTags && request.method === "GET") return handleOperatorPartnerTags(env.DB, partnerTags);
  if (pathname === "/api/operator/awards") {
    return handleOperatorAward(request, {
      db: env.DB,
      relay: env.VALUE_RELAY,
      readEntitlements: shopEntitlementsOf(env, nowSeconds),
      mintAwardCode: awardCodeMinterOf(env),
      now: nowSeconds,
    });
  }
  if (pathname === "/api/operator/referral-leaders") {
    return handleOperatorLeaders(request, {
      ...shareWorldOf(env, platform.fetchShard),
      mintAwardCode: awardCodeMinterOf(env),
      now: nowSeconds,
    });
  }
  if (pathname === "/api/seal-code/gifted")
    return handleGiftedSealCodes(request, auth, giftSealWorldOf(env, platform.fetchShard));
  if (pathname === "/api/operator/seal-codes") {
    return handleOperatorSealCodes(request, env.DB, sealCodeKeysOf(env), nowSeconds);
  }
  if (pathname === "/api/shop/payment-methods") return handlePaymentMethods(request, env);
  if (pathname === "/api/shop/external/quote")
    return handleExternalQuote(
      request,
      auth,
      externalPaymentWorldOf(
        env,
        shopAccessOf(env, platform.fetchShard, nowSeconds),
        shopStandingOf(env, platform.fetchShard, nowSeconds),
      ),
    );
  if (pathname === "/api/shop/external/sources")
    return handleWalletSources(
      request,
      auth,
      externalPaymentWorldOf(
        env,
        shopAccessOf(env, platform.fetchShard, nowSeconds),
        shopStandingOf(env, platform.fetchShard, nowSeconds),
      ),
    );
  if (pathname === "/api/shop/external/pay") return handleExternalPay(request, auth, externalPaymentWorldOf(env));
  if (pathname.startsWith("/api/shop/external/quote/"))
    return handleExternalQuoteStatus(request, auth, externalPaymentWorldOf(env));
  if (pathname === "/api/shop/stripe/intent")
    return handleStripeIntent(
      request,
      auth,
      stripePaymentWorldOf(
        env,
        shopAccessOf(env, platform.fetchShard, nowSeconds),
        shopStandingOf(env, platform.fetchShard, nowSeconds),
      ),
    );
  if (pathname.startsWith("/api/shop/stripe/intent/"))
    return handleStripePayment(request, auth, stripePaymentWorldOf(env));
  if (pathname === "/api/shop/stripe/webhook") return handleStripeWebhook(request, stripePaymentWorldOf(env));
  if (pathname === "/api/shop/layerswap/webhook") return handleLayerswapWebhook(request, externalPaymentWorldOf(env));
  if (pathname === "/api/shop/layerswap/authorize")
    return handleLayerswapAuthorize(request, auth, externalPaymentWorldOf(env));
  if (pathname === "/api/shop/fragments")
    return handleFragmentPrice(request, auth, {
      db: env.DB,
      access: shopAccessOf(env, platform.fetchShard, nowSeconds),
      readStanding: shopStandingOf(env, platform.fetchShard, nowSeconds),
      readEntitlements: shopEntitlementsOf(env, nowSeconds),
      readLordsQuote: ekuboQuote,
      payee: lordsPayeeOf(env),
      now: nowSeconds,
    });
  if (pathname === "/api/shop/fragments/pay") return handleFragmentPay(request, auth, fragmentPaymentWorldOf(env));
  if (pathname.startsWith("/api/shop/fragments/quote/"))
    return handleFragmentQuoteStatus(request, auth, fragmentPaymentWorldOf(env));
  if (pathname === "/api/operator/shop/refunds" && (request.method === "GET" || request.method === "POST")) {
    return request.method === "GET" ? handleShopRefunds(env.DB) : handleShopRefunded(request, env.DB);
  }
  if (pathname.startsWith("/api/shares") || pathname === "/api/operator/shares")
    return routeShares(request, env, auth, platform, pathname);
  if (pathname.startsWith("/api/notifications/push/")) return handlePushSubscriptions(request, auth, env);
  if (pathname === "/api/directory" && request.method === "GET") {
    if (!(await withinPublicBudget(env, "directory", request))) return json({ error: "too_many_requests" }, 429);
    return readableByDocs(await handleDirectory(request, { db: env.DB, ...platform }), env.ENVIRONMENT);
  }
  if (pathname === "/api/directory/history" && request.method === "GET") {
    if (!(await withinPublicBudget(env, "directory", request))) return json({ error: "too_many_requests" }, 429);
    return handleDirectoryHistory(request, { db: env.DB, ...platform });
  }
  if (pathname === "/api/operator/season-zero-players")
    return handleKeepSeasonPlayers("season_zero_players", request, env.DB);
  if (pathname === "/api/operator/season-one-players")
    return handleKeepSeasonPlayers("season_one_players", request, env.DB);
  if (pathname === "/api/operator/glory-carry") return handleGloryCarry(request, env);
  if (pathname === "/api/operator/skin-grant") return handleSkinGrant(request, env);
  if (pathname.startsWith(OPERATOR_CREDITS_PATH)) {
    return handleOperatorCredit(request, env, pathname.slice(OPERATOR_CREDITS_PATH.length), nowSeconds);
  }
  if (pathname === "/api/operator/payout-identity" && request.method === "GET")
    return handlePayoutIdentity(request, env);
  if (pathname === "/api/directory/shard") return routeDirectoryShard(request, env, platform);
  if (pathname === "/api/guardian" && request.method === "GET") {
    return json(await accountIdentityOf(env));
  }
  const newChain = /^\/api\/guardian\/(0x[0-9a-fA-F]{1,64})$/.exec(pathname)?.[1];
  if (newChain && request.method === "GET") {
    return json({ publicKey: await env.GUARDIAN.devicePublicKey(), accountClassHash: firstAccountClassOn(newChain) });
  }
  if (pathname === "/api/health" && request.method === "GET") {
    return json({ service: "realms-identity", environment: env.ENVIRONMENT, version: env.VERSION.id });
  }
  return json({ error: "not_found" }, 404);
};

const accountIdentityOf = async (env: IdentityEnv) => {
  const publicKey = await env.GUARDIAN.devicePublicKey();
  const chain = await listedAccountChain(env);
  return {
    publicKey,
    accountClassHash: chain && chain.accountClassHash,
    approver: chain && accountApproverOn(chain),
  };
};

const routeDirectoryShard = async (request: Request, env: IdentityEnv, platform: WorkerPlatform) => {
  if (request.method === "GET") return json({ shard: await directoryShard(env.DB) });
  if (request.method === "PUT")
    return handleRegisterShard(
      request,
      env.DB,
      platform.fetchShard,
      await env.GUARDIAN.devicePublicKey(),
      env.SHARD_NOTIFIER,
    );
  if (request.method === "DELETE") return handleRemoveShard(env.DB, env.SHARD_NOTIFIER);
  return json({ error: "not_found" }, 404);
};

/** Unauthenticated routes share one per-client budget, counted per route. */
const withinPublicBudget = (env: IdentityEnv, route: string, request: Request) =>
  withinClientBudget(route === "directory" ? env.DIRECTORY_RATE_LIMIT : env.PUBLIC_RATE_LIMIT, route, request);

const withinClientBudget = async (budget: RateLimit, route: string, request: Request) => {
  return (await budget.limit({ key: `${route}:${clientNetworkOf(request)}` })).success;
};

const SEND_CODE_PATH = "/api/auth/email-otp/send-verification-otp";
const ENTER_CODE_PATH = "/api/auth/sign-in/email-otp";

const signInStepOf = ({ method }: Request, pathname: string): "ask" | "start" | "enter" | null => {
  if (method !== "POST") return null;
  if (pathname === SEND_CODE_PATH) return "ask";
  if (pathname === "/api/auth/sign-in/social") return "start";
  return /^\/api\/auth\/(sign-in|email-otp|social-handoff)(\/|$)/.test(pathname) ? "enter" : null;
};

const refusedByAuthBudgets = async (env: IdentityEnv, request: Request, pathname: string): Promise<Response | null> => {
  const step = signInStepOf(request, pathname);
  if (step && !isFromOurPage(request, env)) return json({ error: "invalid_origin" }, 403);
  const withinBudget = step
    ? await withinClientBudget(env.SIGN_IN_RATE_LIMIT, `sign-in-${step}`, request)
    : await withinClientBudget(env.DIRECTORY_RATE_LIMIT, pathname, request);
  return withinBudget ? null : json({ error: step ? "too_many_sign_ins" : "too_many_requests" }, 429);
};

const nowSeconds = () => Math.floor(Date.now() / 1000);

const WALLET_CALL_PATHS = new Set(["/api/auth/wallet/default/build", "/api/auth/wallet/default/execute"]);

const isOperatorRoute = (pathname: string) =>
  pathname.startsWith("/api/operator/") || ["/api/devices/bots", "/api/directory/shard"].includes(pathname);
const OPERATOR_CREDITS_PATH = "/api/operator/credits/";
const PARTNER_CHECK_PATH = /^\/api\/partners\/([a-z-]{1,40})\/check$/;
const OPERATOR_PARTNER_WALLETS_PATH = /^\/api\/operator\/partners\/([a-z-]{1,40})\/wallets$/;
const OPERATOR_PARTNER_TAGS_PATH = /^\/api\/operator\/partners\/([a-z-]{1,40})\/tags$/;

const partnerOf = (pathname: string, path: RegExp): Partner | null => {
  const named = path.exec(pathname)?.[1];
  return named !== undefined && isPartner(named) ? named : null;
};

const partnerWorldOf = (env: IdentityEnv): PartnerWorld => ({
  db: env.DB,
  privyAppId: env.PRIVY_APP_ID ?? null,
  now: nowSeconds,
  signatures: walletSignaturesOnBase(evmNodeUrlsOf(env)("BASE_MAINNET")),
});

/**
 * Shared links: a player's link for a moment and its post (signed in), a friend's visit (public, on the per-client
 * budget), what the player's links brought (signed in) and every link's funnel (operator).
 */
const routeShares = async (
  request: Request,
  env: IdentityEnv,
  auth: IdentityAuth,
  platform: WorkerPlatform,
  pathname: string,
) => {
  const [, , , code, action] = pathname.split("/");
  if (pathname === "/api/operator/shares" && request.method === "GET") {
    return handleShareReport(shareWorldOf(env, platform.fetchShard));
  }
  if (pathname === "/api/shares" && request.method === "POST")
    return handleCreateShare(request, auth, shareWorldOf(env, platform.fetchShard));
  if (pathname === "/api/shares/invite" && request.method === "POST")
    return handleCreateInvite(request, auth, shareWorldOf(env, platform.fetchShard));
  if (pathname === "/api/shares/friends" && request.method === "GET")
    return handleShareFriends(request, auth, shareWorldOf(env, platform.fetchShard));
  if (pathname === "/api/shares/claim" && request.method === "GET")
    return handleInviteClaimOpen(request, auth, shareWorldOf(env, platform.fetchShard));
  if (pathname === "/api/shares/joined" && request.method === "GET")
    return handleJoinedShare(request, auth, shareWorldOf(env, platform.fetchShard));
  if (pathname === "/api/shares" && request.method === "GET") return handleShareTally(request, auth, env.DB);
  if (code && action === "posted" && request.method === "POST") return handleSharePosted(request, auth, env.DB, code);
  if (code && action === "card" && request.method === "PUT")
    return handleShareCardUpload(request, auth, env.DB, env.SHARE_CARDS, code);
  if (code && action === "card" && request.method === "GET") return handleShareCard(env.DB, env.SHARE_CARDS, code);
  if (code && action === "visit" && request.method === "POST") {
    if (!(await withinPublicBudget(env, "share", request))) return json({ error: "too_many_requests" }, 429);
    return handleShareVisit(request, shareWorldOf(env, platform.fetchShard), code);
  }
  return json({ error: "not_found" }, 404);
};

/**
 * Cookie authority is accepted only from the app itself; every operator route authenticates a bearer token, which a
 * browser never attaches on its own, so the whole `/api/operator/` prefix is exempt from the origin rule.
 */
const SIGNED_WEBHOOKS = new Set(["/api/shop/stripe/webhook", "/api/shop/layerswap/webhook"]);

const requiresSameOrigin = (request: Request, pathname: string): boolean => {
  if (isOperatorRoute(pathname) || SIGNED_WEBHOOKS.has(pathname)) return false;
  return (
    !["GET", "HEAD", "OPTIONS"].includes(request.method) ||
    request.headers.get("upgrade")?.toLowerCase() === "websocket"
  );
};

const isFromOurPage = (request: Request, env: IdentityEnv): boolean =>
  request.headers.get("origin") === new URL(env.BASE_URL).origin;

const sendCode = async (request: Request, auth: IdentityAuth, env: IdentityEnv): Promise<Response> => {
  const email = await emailAskingForSignInCode(request);
  if (!email) return json({ error: "invalid_email" }, 400);
  const network = clientNetworkOf(request);
  if (!(await takeSignInMail(env.DB, network))) return json({ error: "no_codes_today" }, 429);
  if (!(await env.CODE_RATE_LIMIT.limit({ key: `sign-in:${email}` })).success) {
    await uncountSignInMail(env.DB, network);
    return json({ error: "too_many_codes" }, 429);
  }
  const answer = await auth.handler(request);
  if (answer.ok) return withCodeExpiry(answer, email, auth);
  await uncountSignInMail(env.DB, network);
  return answer;
};

const emailAskingForSignInCode = async (request: Request): Promise<string | null> => {
  const body = (await request
    .clone()
    .json()
    .catch(() => null)) as { email?: unknown; type?: unknown } | null;
  return typeof body?.email === "string" && body.email && body.type === "sign-in" ? body.email.toLowerCase() : null;
};

const enterCode = async (request: Request, auth: IdentityAuth, env: IdentityEnv): Promise<Response> => {
  const entered = await auth.handler(request);
  if (entered.ok) await giveSignInMailBack(env.DB, clientNetworkOf(request));
  return entered;
};

const withCodeExpiry = async (response: Response, email: string, auth: IdentityAuth): Promise<Response> => {
  const context = await auth.$context;
  const verification = await context.internalAdapter.findVerificationValue(signInCodeKey(email));
  if (!verification) return json({ error: "code_not_sent" }, 503);
  const headers = new Headers(response.headers);
  headers.set("cache-control", "no-store");
  headers.delete("content-length");
  return Response.json(
    { ...((await response.json()) as Record<string, unknown>), expires_at: verification.expiresAt.getTime() / 1000 },
    { status: response.status, headers },
  );
};

const accountSession = async (
  request: Request,
  auth: IdentityAuth,
  db: D1Database,
  afterResponse: WorkerPlatform["afterResponse"],
): Promise<Response> => {
  const response = await auth.handler(request);
  const body = await response.text();
  const headers = new Headers(response.headers);
  headers.set("cache-control", "no-store");
  const browser = keepBrowser(request, headers);
  const user = (JSON.parse(body || "null") as { user?: { id?: unknown; realmsId?: unknown } } | null)?.user;
  if (response.ok && typeof user?.id === "string" && typeof user.realmsId === "string") {
    afterResponse(noteBrowser(db, user.realmsId, browser).run());
    const touch = firstTouchOf(request);
    if (touch) afterResponse(noteFirstTouch(db, user.realmsId, touch, Date.now()).run());
  }
  return new Response(body, { status: response.status, headers });
};

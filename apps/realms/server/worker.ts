import { createIdentityAuth, type IdentityAuth } from "./auth";
import { identityCronSteps, runCronSteps } from "./cron";
import { decodeIdentityEnv, type IdentityEnv } from "./env";
import { routeIdentityRequest } from "./routes";

/**
 * The identity Worker, served under the app's /api: better-auth owns /api/auth/*, and the rest are the account's
 * device approvals, public profiles, notification settings and our directory of shards. It takes the app's /s/* too,
 * where a shared link's page unfurls as the link's own (share-cards.ts).
 */
export default {
  fetch(request: Request, rawEnv: Record<string, unknown>, context: ExecutionContext): Promise<Response> {
    const env = decodeIdentityEnv(rawEnv);
    return routeIdentityRequest(request, env, identityAuthOf(rawEnv, env), {
      cache: caches.default,
      // The route's own address reaches the host behind it: a Worker's subrequest runs no Worker of its zone again.
      fetchPage: (page) => fetch(page),
      fetchShard: fetch,
      readLaunchDirectory: () => fetchLaunchDirectory(env.LAUNCH),
      afterResponse: (work) => context.waitUntil(work),
    });
  },
  scheduled(_controller: ScheduledController, rawEnv: Record<string, unknown>): Promise<void> {
    return runCronSteps(identityCronSteps(decodeIdentityEnv(rawEnv)));
  },
};

/** Reads completed game slot numbers from the launch Worker through its service binding. */
const fetchLaunchDirectory = async (launch: IdentityEnv["LAUNCH"]) => {
  const response = await launch.fetch("https://launch/api/factory/directory-games", {
    signal: AbortSignal.timeout(5_000),
    redirect: "manual",
  });
  if (!response.ok) throw new Error(`Launch directory answered ${response.status}`);
  return (await response.json()) as {
    chains: { chainId: string; games: { gameId: number; slotId: number | null }[] }[];
  };
};

export { RatingReader } from "./rating-reader";
export { ChatInbox } from "./chat/chat-inbox";
export { ChatRoom } from "./chat/chat-room";
export { ChatModeration } from "./chat/moderation";
export { ShardNotifier } from "./shard-notifier";

// One auth instance per isolate and environment; better-auth holds no per-request state.
const authByEnv = new WeakMap<object, IdentityAuth>();
const identityAuthOf = (rawEnv: object, env: IdentityEnv): IdentityAuth => {
  const cached = authByEnv.get(rawEnv);
  if (cached) return cached;
  const auth = createIdentityAuth(env);
  authByEnv.set(rawEnv, auth);
  return auth;
};

export { ValueIdentity } from "./value-identity";

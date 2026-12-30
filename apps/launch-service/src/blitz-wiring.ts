import { botRealmsId, playerAccountOn } from "@realms-world/identity/account";
import { officialChain, rpcAt } from "@realms-world/value-ledger";
import { shortString } from "starknet";
import { BlitzQueue } from "./blitz-queue";
import { readBlitzRating } from "./blitz-rating";
import { D1BlitzStore } from "./blitz-store";
import { MATCHMAKING } from "./matchmaking";
import type { LaunchEnv } from "./env";
import { readLaunchShard, shardChainOf } from "./executor";
import { registrarOf } from "./registrar";
import { blitzDurationMs } from "./shard-client";
import { D1LaunchStore } from "./store";

const TEST_ACCOUNT_LABELS = Array.from({ length: MATCHMAKING.seats - 1 }, (_, index) => `Blitz test ${index + 1}`);

export const blitzQueueOf = (env: LaunchEnv) =>
  new BlitzQueue({
    environment: env.ENVIRONMENT,
    blitz: new D1BlitzStore(env.DB),
    launches: new D1LaunchStore(env.DB, shardChainOf(env)),
    chainId: async () => (await officialChain(env.IDENTITY))?.chainId ?? null,
    testAccounts: async (chainId) => {
      const { shard } = await readLaunchShard(env.IDENTITY, chainId);
      return TEST_ACCOUNT_LABELS.map((label) =>
        playerAccountOn(shard, botRealmsId(shortString.encodeShortString(label))),
      );
    },
    ratingOf: async (chainId, account) => {
      const { shard } = await readLaunchShard(env.IDENTITY, chainId);
      return readBlitzRating(rpcAt(shard.rpcUrl), shard.contracts.games!, account);
    },
    matchLengthMs: blitzDurationMs(),
    wakeMatcher: (at) => env.MATCHER.get(env.MATCHER.idFromName("matcher")).wake(at),
    armRegistrar: (at) => registrarOf(env).armFor(at),
  });

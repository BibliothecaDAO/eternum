import { disposeWorker } from "../../../packages/value-ledger/test-support/workerd";
import { readdirSync, readFileSync } from "node:fs";
import { Miniflare } from "miniflare";
import { vi } from "vitest";
import { BlitzQueue } from "./blitz-queue";
import { D1BlitzStore } from "./blitz-store";

/** A D1 database in workerd with the launch migrations applied, as `wrangler d1 migrations apply` would. */
export async function createLaunchTestDatabase() {
  const mf = new Miniflare({ modules: true, script: "export default {}", d1Databases: ["DB"] });
  const db = (await mf.getD1Database("DB")) as unknown as D1Database;
  await db.batch(migrationStatements().map((statement) => db.prepare(statement)));
  return { db, close: () => disposeWorker(mf) };
}

const migrationStatements = (): string[] => {
  const migrations = new URL("../migrations/", import.meta.url);
  return readdirSync(migrations)
    .sort()
    .map((file) => readFileSync(new URL(file, migrations), "utf8"))
    .join(";\n")
    .replace(/^--.*$/gm, "")
    .split(";")
    .map((statement) => statement.trim())
    .filter(Boolean);
};

/** The chain a test store keys its runs under, as a shard's /manifest would name it. */
export const TEST_CHAIN = "0x534e5f5445535f5348415244";
/** Shard chains as the shard deploy names them, `<ENVIRONMENT>_<time>` in ASCII. */
const chainNamed = (name: string) => `0x${Buffer.from(name).toString("hex")}`;
export const DEV_CHAIN = chainNamed("DEV_18de3131a6e90bc7");
export const PRODUCTION_CHAIN = chainNamed("PRODUCTION_18de3131a6e90bc7");
export const testChain =
  (chainId = TEST_CHAIN) =>
  async () =>
    chainId;

/** Save and complete a game fixture through the same durable summary path. */
export const completeFreeFixture = async (
  store: import("./store").D1LaunchStore,
  runId: string,
  summary: import("../../../config/deployer/clean/types").LaunchGameSummary,
) => {
  await store.saveGame(summary);
  await store.complete(runId, summary);
};

export const slotValueFixture = () => ({
  refundSlot: async (): Promise<number | null> => null,
});

export const blitzQueueFixture = (
  db: D1Database,
  launches: import("./store").LaunchServiceStore,
  environment: "staging" | "production" = "staging",
  chainId: string | null = TEST_CHAIN,
  ratings: Record<string, number> = {},
) => {
  const wakeMatcher = vi.fn(async (_at: number) => {});
  const armRegistrar = vi.fn(async (_at: number) => {});
  const queue = new BlitzQueue({
    environment,
    blitz: new D1BlitzStore(db),
    launches,
    chainId: async () => chainId,
    testAccounts: async () => ["0xe51", "0xe52", "0xe53", "0xe54", "0xe55"],
    ratingOf: async (_chainId, account) => ratings[account] ?? 1_500,
    matchLengthMs: 3_600_000,
    wakeMatcher,
    armRegistrar,
  });
  return { queue, wakeMatcher, armRegistrar };
};

export const signedOutIdentity = {
  origin: "https://play.realms.party",
  authenticate: async () => null,
  accountForRealmsId: async () => null,
};

import { PublicError, deploymentStage } from "./errors";
import { join, relative } from "node:path";
import { setTimeout } from "node:timers/promises";
import { command } from "./process";
import {
  Platform,
  currentSecrets,
  databaseWorkers,
  identityInputSecrets,
  workers,
  type Secrets,
  type Worker,
} from "./platform";
import { verifyAdvertisedPaymentMethods } from "./payment-methods";
import { appleSignInKeyOf } from "./apple-sign-in";
import { clientSite, environments, root, shardInputs, type PagesSite } from "./settings";
import { keepPreviousClientFiles } from "./previous-client";
import { readReleaseIdentity } from "./release-identity";
import { heraldUrl } from "../../packages/core/src/sync/herald-routes";
import type { ApplyReleaseRequest, ReleaseIdentity, ReleaseReport } from "../../apps/launch-service/src/operator-api";
import { CHAT_RETENTION_BATCH } from "../../apps/realms/server/chat/chat-objects";

async function workerReady(platform: Platform, worker: Worker, revision: string) {
  const version = await platform.deployedVersion(worker);
  if (version?.revision !== revision) return false;
  const path = worker.id === "identity" ? "/api/health" : worker.id === "launch" ? "/api/factory/version" : undefined;
  if (!path) return true;
  const response = await fetch(`${platform.target.origin}${path}`, {
    redirect: "error",
    headers: { "User-Agent": "realms-deployment/1" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) return false;
  const body = (await response.json()) as { environment: string; version: string };
  return body.environment === platform.target.worker && body.version === version.id;
}
export async function buildPackages(platform: Platform) {
  if (!platform.apply) throw new PublicError("Dry run cannot deploy Workers");
  deploymentStage("build packages");
  await command({ argv: ["pnpm", "run", "build:packages"] });
}
const identityInputsOf = (platform: Platform) => {
  const secrets = currentSecrets(platform.store, platform.inputs);
  if (!secrets) throw new PublicError("Service credentials are missing; run setup with --apply before publishing");
  return { secrets, installed: identityInputSecrets(platform.inputs, secrets) };
};
async function syncIdentityInputSecrets(platform: Platform, worker: Worker) {
  const { secrets, installed } = identityInputsOf(platform);
  await platform.installSecrets(worker, installed);
  if (secrets.apple && appleSignInKeyOf(platform.inputs))
    console.log(`Apple sign-in token valid until ${new Date(secrets.apple.expiresAt * 1000).toISOString()}.`);
}
async function verifyPaymentMethods(platform: Platform) {
  const response = await fetch(`${platform.target.origin}/api/shop/payment-methods`, {
    redirect: "error",
    headers: { "User-Agent": "realms-deployment/1" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok)
    throw new PublicError(
      `Payment methods check failed: HTTP ${response.status}`,
      response.status,
      "payment_methods_unavailable",
    );
  verifyAdvertisedPaymentMethods(platform.target, await response.json().catch(() => null));
}
export async function deployWorkers(platform: Platform, revision: string, selected: readonly Worker[]) {
  if (!platform.apply) throw new PublicError("Dry run cannot deploy Workers");
  for (const worker of selected) {
    deploymentStage(`publish ${worker.id}`);
    if (worker.id === "identity") await syncIdentityInputSecrets(platform, worker);
    if ((await platform.deployedRevision(worker)) !== revision) {
      if (databaseWorkers.some((id) => id === worker.id))
        await platform.wrangler(worker, ["d1", "migrations", "apply", "DB", "--remote"]);
      await platform.wrangler(worker, ["deploy", "--tag", revision]);
    }
    let ready = false;
    for (let attempt = 0; attempt < 20; attempt++) {
      ready = await workerReady(platform, worker, revision);
      if (ready) break;
      if (attempt < 19) await setTimeout(3000);
    }
    if (!ready) throw new PublicError("Worker version did not reach its public route");
    if (worker.id === "identity") await verifyPaymentMethods(platform);
  }
}
const releaseWorkers = workers.filter((worker) => worker.id === "launch");
const directoryWorkers = workers.filter((worker) => worker.id === "guardian" || worker.id === "identity");
const gameReaderWorkers = workers.filter((worker) => worker.id !== "launch");

export async function publishCloudflare(platform: Platform, revision: string) {
  identityInputsOf(platform);
  if (!(await platform.guardianKeysPresent()))
    throw new PublicError("The guardian Worker lacks a private key; run setup with --apply before publishing");
  await buildPackages(platform);
  await listOfficialShard(platform, revision);
  await deployWorkers(platform, revision, releaseWorkers);
  await buildClient(platform, revision);
  await advanceReleases(platform, revision);
  await deployWorkers(platform, revision, gameReaderWorkers);
  await keepChatRetention(platform);
  await publishClient(platform, revision);
  await deployDocs(platform, revision);
}

/**
 * Every chat object the identity Worker holds keeps chat's thirty days (apps/realms server/chat/retention.ts): the
 * deploy names each one to the Worker, which deletes its messages past thirty days and sets its alarm for the rest. An
 * object written before retention existed has no alarm, and gains one here. A rerun changes nothing.
 */
export async function keepChatRetention(platform: Platform) {
  if (!platform.apply) throw new PublicError("Dry run cannot reach chat");
  deploymentStage("keep chat retention");
  const operator = platform.store.read<Secrets>("secrets.json")?.operator;
  if (!operator) throw new PublicError("Service credentials are missing; run setup with --apply before publishing");
  for (const { className, ids } of await platform.chatObjects()) {
    for (let start = 0; start < ids.length; start += CHAT_RETENTION_BATCH)
      await callChatRetention(platform, operator, { className, ids: ids.slice(start, start + CHAT_RETENTION_BATCH) });
    console.log(`${className}: ${ids.length} objects keep thirty days of chat.`);
  }
}

async function callChatRetention(platform: Platform, operator: string, call: { className: string; ids: string[] }) {
  const response = await fetch(`${platform.target.origin}/api/operator/chat-retention`, {
    method: "POST",
    redirect: "error",
    headers: {
      "User-Agent": "realms-deployment/1",
      "Content-Type": "application/json",
      Authorization: `Bearer ${operator}`,
    },
    body: JSON.stringify(call),
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new PublicError(`Chat retention refused ${call.className}: ${response.status}`);
}

export async function listOfficialShard(platform: Platform, revision: string) {
  if (!platform.apply) throw new PublicError("Dry run cannot list the shard");
  deploymentStage("list the official shard");
  const secrets = platform.store.read<Secrets>("secrets.json");
  if (!secrets) throw new PublicError("Service credentials are missing; run setup with --apply before publishing");
  const { shard } = await servedShard(platform, revision);
  if (!shard) {
    console.log("The box half has never built: no shard to list.");
    return;
  }
  if (isSameShard(await listedShard(platform, secrets.operator), shard)) {
    console.log(`The directory already lists ${shard.chainId} at ${shard.url}.`);
    return;
  }
  await deployWorkers(platform, revision, directoryWorkers);
  await putDirectoryShard(platform, secrets.operator, shard.url, shard.chainId);
  console.log(`The directory lists ${shard.chainId} at ${shard.url}.`);
}

type ShardRow = NonNullable<ApplyReleaseRequest["shard"]>;

async function servedShard(platform: Platform, revision: string): Promise<ApplyReleaseRequest> {
  const { releases, chainId } = readReleaseIdentity(platform.store, revision);
  if (!releases) return { releases, shard: null };
  if (!chainId) throw new PublicError("The box half has not prepared its shard; run it (pnpm run deploy) first");
  const url = shardInputs(platform.target).public_herald_url;
  await requireHeraldServes(url, chainId, releases);
  return { releases, shard: { chainId, url } };
}

async function listedShard(platform: Platform, operator: string): Promise<ShardRow | null> {
  const response = await fetch(`${platform.target.origin}/api/directory/shard`, {
    redirect: "error",
    headers: { "User-Agent": "realms-deployment/1", Authorization: `Bearer ${operator}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 404) return null;
  if (!response.ok)
    throw new PublicError(`The directory: HTTP ${response.status}.`, response.status, "directory_unavailable");
  return ((await response.json()) as { shard: ShardRow | null }).shard;
}

const isSameShard = (listed: ShardRow | null, shard: ShardRow) =>
  listed !== null && isSameChain(listed.chainId, shard.chainId) && listed.url === shard.url;

async function requireHeraldServes(herald: string, chainId: string, releases: readonly ReleaseIdentity[]) {
  const response = await fetch(heraldUrl(herald, "manifest", {}), {
    redirect: "error",
    headers: { "User-Agent": "realms-deployment/1" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok)
    throw new PublicError(`Herald manifest: HTTP ${response.status}.`, response.status, "manifest_unavailable");
  const manifest = (await response.json().catch(() => null)) as {
    chainId?: unknown;
    releases?: Record<string, { schema?: unknown } | undefined>;
  } | null;
  if (!isSameChain(manifest?.chainId, chainId))
    throw new PublicError("Herald serves another chain than the box's; rerun the box half (pnpm run deploy)");
  const unpublished = releases.find(
    ({ releaseId, schema }) => manifest?.releases?.[String(releaseId)]?.schema !== schema,
  );
  if (unpublished)
    throw new PublicError(
      `Herald does not publish release ${unpublished.releaseId} with the box's schema; rerun the box half (pnpm run deploy)`,
    );
}

async function putDirectoryShard(platform: Platform, operator: string, herald: string, chainId: string) {
  const response = await fetch(`${platform.target.origin}/api/directory/shard`, {
    method: "PUT",
    redirect: "error",
    headers: {
      "User-Agent": "realms-deployment/1",
      "Content-Type": "application/json",
      Authorization: `Bearer ${operator}`,
    },
    body: JSON.stringify({ url: herald }),
    signal: AbortSignal.timeout(60_000),
  });
  const body = (await response.json().catch(() => null)) as { shard?: { chainId?: unknown }; error?: unknown } | null;
  if (!response.ok || !isSameChain(body?.shard?.chainId, chainId)) {
    const code = typeof body?.error === "string" ? body.error : "directory_listing_failed";
    throw new PublicError(`The directory refused the shard: ${code}.`, response.status, code);
  }
}

function isSameChain(value: unknown, chainId: string) {
  try {
    return typeof value === "string" && BigInt(value) === BigInt(chainId);
  } catch {
    return false;
  }
}

/** What the release route's refusals mean for the person running the deploy. */
const RELEASE_REFUSALS: Record<string, string> = {
  release_unverified: "the box half has never built these releases; run it (pnpm run deploy) first",
  release_not_registered: "the shard has not registered one yet; run the box half (pnpm run deploy) first",
  release_contents_differ:
    "the shard registered other contents under a release number; run the box half at this commit, or bump the release",
  release_unpublished: "Herald does not publish one with this commit's schema; rerun the box half",
  release_older_than_shard: "the shard runs a newer release; deploy a newer commit",
  release_downgrade: "a running game is pinned past it; deploy a newer commit",
  release_unfollowable: "a running game would cross a change to its clock or race terms; settle it first",
};

export async function advanceReleases(platform: Platform, revision: string) {
  if (!platform.apply) throw new PublicError("Dry run cannot advance a release");
  deploymentStage("advance releases");
  const secrets = platform.store.read<Secrets>("secrets.json");
  if (!secrets) throw new PublicError("Service credentials are missing; run setup with --apply before publishing");
  const request = await servedShard(platform, revision);
  const response = await fetch(`${platform.target.origin}/api/factory/release`, {
    method: "POST",
    redirect: "error",
    headers: {
      "User-Agent": "realms-deployment/1",
      "Content-Type": "application/json",
      Authorization: `Bearer ${secrets.operator}`,
    },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(300_000),
  });
  const body = (await response.json().catch(() => null)) as (ReleaseReport & { error?: string }) | null;
  if (!response.ok || body?.shard === undefined) {
    const code = typeof body?.error === "string" ? body.error : "release_apply_failed";
    throw new PublicError(`${releaseNames(request)}: ${RELEASE_REFUSALS[code] ?? code}.`, response.status, code);
  }
  platform.store.write("release-advance.json", body);
  if (body.shard) {
    const { chainId, releases } = body.shard;
    for (const { releaseId, games, opened } of releases) {
      for (const { gameId, from, to } of games) console.log(`Game ${gameId} on ${chainId}: release ${from} → ${to}.`);
      if (opened.length) console.log(`New games of its family on ${chainId} start on release ${releaseId}.`);
    }
  }
}

const releaseNames = ({ releases }: ApplyReleaseRequest) =>
  releases ? `Releases ${releases.map(({ releaseId }) => releaseId).join(", ")}` : "No release";

export function clientEnvironment(platform: Platform, revision: string) {
  return {
    VITE_PUBLIC_ENVIRONMENT: platform.target.worker,
    VITE_PUBLIC_GAME_VERSION: revision,
  };
}
async function verifyPublishedClient(platform: Platform) {
  deploymentStage("verify client");
  await command({
    argv: [
      "node",
      "apps/game/scripts/verify-client-deployment.mjs",
      "apps/game/dist",
      platform.target.origin,
      join(platform.store.directory, "client-deployment-check.json"),
    ],
  });
}
export async function buildClient(platform: Platform, revision: string) {
  if (!platform.apply) throw new PublicError("Dry run cannot deploy the client");
  deploymentStage("build client");
  const env = clientEnvironment(platform, revision);
  await command({ argv: ["pnpm", "--dir", "apps/game", "build"], env });
  await command({
    argv: [
      "node",
      "apps/game/scripts/verify-pwa-build.mjs",
      "apps/game/dist",
      join(platform.store.directory, "pwa-build-check.json"),
    ],
  });
  await command({
    argv: ["node", "--input-type=module"],
    input: `
import { readdir, unlink } from 'node:fs/promises';
for (const file of await readdir('apps/game/dist', {recursive:true}))
  if (file.endsWith('.js.map')) await unlink('apps/game/dist/' + file);
`,
  });
}
export async function publishClient(platform: Platform, revision: string) {
  if (!platform.apply) throw new PublicError("Dry run cannot deploy the client");
  deploymentStage("publish client");
  const cloudflare = await platform.cloudflareEnvironment();
  await command({
    argv: ["node", "apps/game/scripts/ensure-pwa-cache-rule.mjs", platform.target.origin, platform.target.zone],
    env: cloudflare,
  });
  const site = clientSite(platform.target);
  if (platform.target === environments.dev)
    await keepPreviousClientFiles(platform, site, join(root, "apps/game/dist"), revision);
  await publishSite(platform, site, "apps/game/dist", revision);
  await verifyPublishedClient(platform);
}
/**
 * The docs site, built as validation builds it and published from the same commit as the client. Its build reads the
 * client's environment constant, so its pages unfurl with the environment's own link preview image.
 */
export async function deployDocs(platform: Platform, revision: string) {
  if (!platform.apply) throw new PublicError("Dry run cannot deploy the docs");
  deploymentStage("publish docs");
  await command({
    argv: ["pnpm", "run", "build:docs"],
    env: { VITE_PUBLIC_ENVIRONMENT: platform.target.worker },
  });
  await publishSite(platform, platform.target.docs, "apps/game-docs/dist", revision);
  deploymentStage("verify docs");
  await command({
    argv: [
      "node",
      "apps/game-docs/scripts/verify-docs-deployment.mjs",
      "apps/game-docs/dist",
      platform.target.docs.origin,
      join(platform.store.directory, "docs-deployment-check.json"),
    ],
  });
}
/**
 * Upload a built site to its Pages project as this commit's deployment. Every run uploads the build it then checks, so
 * the check proves what this run published, a rerun at the same commit included: two builds of one commit in two
 * directories differ, and Pages stores only the files it lacks.
 */
async function publishSite(platform: Platform, site: PagesSite, dist: string, revision: string) {
  await command({
    argv: [
      "pnpm",
      "--dir",
      "apps/game",
      "exec",
      "wrangler",
      "pages",
      "deploy",
      relative("apps/game", dist),
      "--project-name",
      site.pages,
      "--branch",
      "main",
      "--commit-hash",
      revision,
    ],
    env: await platform.cloudflareEnvironment(),
  });
}

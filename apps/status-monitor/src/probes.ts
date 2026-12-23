import { LEDGER_READ_STALE_SECONDS, serviceDependencies } from "@realms-world/chain";
import { heraldUrl } from "../../../packages/core/src/sync/herald-routes";
import type { Probe, Status, Target } from "./model";

const DEADLINE_MS = 5000;
const SLOW_MS = 1000;
const HEX = /^0x[0-9a-fA-F]{1,64}$/;
type Reader = ReturnType<typeof publicReader>;

export interface PublicValueTargets {
  ledgerRpcUrl: string;
  ledgerAddress: string | null;
  playUrl: string;
}
const IS_PAUSED = "0x238d7ea31550fece8f0a8a601e3ae1a7c59cb3b6cc976ceb721e31ebd9c36f9";

/** Probe the public paths a browser relies on. Discovery failure retains worlds rather than erasing their rows. */
export async function probeServices(network: typeof fetch, now: number, known: Target[], value: PublicValueTargets) {
  let targets = known;
  let directoryReadable = false;
  const [play, accounts, signInMails, directory, blitz, launch, chat, guardian, relay, monitor, layerswap, ledger] =
    await Promise.all([
      measure("play", "Play", network, (read) => probePlay(read, value.playUrl)),
      measure("accounts", "Sign in and accounts", network, (read) => probeAccounts(read, value.playUrl)),
      measure("sign-in-mails", "Sign-in mail allowance", network, (read) => probeSignInMails(read, value.playUrl)),
      measure("directory", "Games list", network, async (read) => {
        const listing = await readDirectory(read, value.playUrl);
        targets = listing.targets;
        directoryReadable = true;
        return listing.available ? "up" : "down";
      }),
      measure("blitz", "Blitz lobbies", network, (read) => probeSlots(read, value.playUrl)),
      measure("launch", "Game launches and seating", network, (read) => probeLaunch(read, value.playUrl)),
      measure("chat", "Chat", network, (read) => probeChat(read, value.playUrl)),
      measure("guardian", "Device guardian", network, (read) => probeGuardian(read, value.playUrl + "/api/guardian")),
      measure("relay", "Value relay", network, (read) =>
        probeValueWorker(read, value.playUrl + "/api/value/health", now, "value-relay"),
      ),
      measure("monitor", "Value monitor", network, (read) =>
        probeValueWorker(read, value.playUrl + "/api/operator/monitor/health", now, "value-monitor"),
      ),
      probeLayerswap(network, value.playUrl),
      probeLedger(network, value, now),
    ]);
  const worlds = await Promise.all(targets.map((target) => probeWorld(target, network, now)));
  const nodes = (await Promise.all(targets.map((target) => probeNodeMemory(target, network, now)))).filter(
    (probe) => probe !== null,
  );
  if (directoryReadable && worlds.some((world) => world.status === "down")) {
    directory.status = "down";
    directory.latency_ms = null;
  } else if (directoryReadable && worlds.some((world) => world.status === "degraded")) directory.status = "degraded";
  return {
    targets,
    probes: [
      play,
      accounts,
      signInMails,
      directory,
      blitz,
      launch,
      chat,
      guardian,
      relay,
      monitor,
      ...(layerswap ? [layerswap] : []),
      ledger,
      ...worlds,
      ...nodes,
    ],
  };
}

async function probePlay(read: Reader, playUrl: string): Promise<Status> {
  const html = await (await read(playUrl + "/")).text();
  const script = [...html.matchAll(/<script\b([^>]*)>/gi)].find((tag) => /\btype\s*=\s*(["'])module\1/i.test(tag[1]!));
  const path = script?.[1]?.match(/\bsrc\s*=\s*(["'])(.*?)\1/i)?.[2];
  if (!path) throw new Error("Module missing");
  const url = publicUrl(new URL(path, playUrl).href);
  if (url.origin !== playUrl) throw new Error("Module origin mismatch");
  const module = await read(url.href);
  if (!/javascript|ecmascript/i.test(module.headers.get("content-type") ?? "")) throw new Error("Invalid module type");
  if (!(await module.text()).trim()) throw new Error("Empty module");
  return "up";
}

async function probeAccounts(read: Reader, playUrl: string): Promise<Status> {
  requireReady(await body(read, playUrl + "/api/health/accounts"));
  return "up";
}

async function probeSignInMails(read: Reader, playUrl: string): Promise<Status> {
  requireReady(await body(read, playUrl + "/api/health/sign-in-mails"));
  return "up";
}

async function probeGuardian(read: Reader, url: string): Promise<Status> {
  const guardian = await body(read, url);
  if (!felt(guardian.publicKey) || (guardian.accountClassHash !== null && !felt(guardian.accountClassHash)))
    throw new Error("Guardian unavailable");
  return "up";
}

async function probeValueWorker(read: Reader, url: string, now: number, service: string): Promise<Status> {
  const relay = await body(read, url);
  requireReady(relay);
  if (
    relay.service !== service ||
    !height(relay.checked_at) ||
    relay.checked_at > now + 60 ||
    now - relay.checked_at > LEDGER_READ_STALE_SECONDS
  )
    throw new Error("Relay observation stale");
  return "up";
}

/** Read the pause flag through raw public JSON-RPC; no watched service's adapter participates. */
async function probeLedger(network: typeof fetch, targets: PublicValueTargets, now: number): Promise<Probe> {
  const facts = { paused: null as boolean | null };
  const result = await measure("ledger", "Starknet ledger", network, async (read) => {
    if (!felt(targets.ledgerAddress)) throw new Error("Ledger address missing");
    const header = await nodeHeader(read, targets.ledgerRpcUrl, "latest");
    const response = await read(targets.ledgerRpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "starknet_call",
        params: {
          request: { contract_address: targets.ledgerAddress, entry_point_selector: IS_PAUSED, calldata: [] },
          block_id: { block_number: header.block_number },
        },
      }),
    });
    const payload = (await response.json()) as { id?: unknown; result?: unknown; error?: unknown };
    if (
      payload.id !== 2 ||
      payload.error ||
      !Array.isArray(payload.result) ||
      payload.result.length !== 1 ||
      typeof payload.result[0] !== "string" ||
      !HEX.test(payload.result[0])
    )
      throw new Error("Ledger pause unavailable");
    const flag = BigInt(payload.result[0]);
    if (flag !== 0n && flag !== 1n) throw new Error("Invalid pause flag");
    facts.paused = flag === 1n;
    if (header.timestamp > now + 30 || now - header.timestamp > 120) return "down";
    return facts.paused || now - header.timestamp > 30 ? "degraded" : "up";
  });
  return {
    ...result,
    paused: facts.paused,
    name: facts.paused === true ? "Starknet ledger payouts paused" : result.name,
  };
}

async function readDirectory(read: Reader, playUrl: string) {
  const { shard } = await body(read, playUrl + "/api/directory");
  if (shard === undefined) throw new Error("Directory missing");
  if (shard === null) return { targets: [], available: true };
  const { games, error } = shard as { games?: unknown; error?: unknown };
  const available =
    Array.isArray(games) &&
    !error &&
    games.every((game: unknown) => game && typeof game === "object" && !("error" in game));
  return { targets: [parseTarget(shard)], available };
}

async function probeSlots(read: Reader, playUrl: string): Promise<Status> {
  const slots = await body(read, playUrl + "/api/slots");
  if (!Array.isArray(slots.slots)) throw new Error("Slots missing");
  return "up";
}

async function probeLaunch(read: Reader, playUrl: string): Promise<Status> {
  const launch = await body(read, playUrl + "/api/factory/health");
  if (launch.service !== "launch") throw new Error("Launch health missing");
  serviceDependencies(launch);
  return "up";
}

async function probeChat(read: Reader, playUrl: string): Promise<Status> {
  requireReady(await body(read, playUrl + "/api/chat/health"));
  return "up";
}

function probeWorld(target: Target, network: typeof fetch, now: number) {
  return measure(`shard:${target.chainId}`, new URL(target.url).hostname, network, async (read) => {
    const [manifest, health] = await Promise.all([
      body(read, heraldUrl(target.url, "manifest", {})),
      body(read, heraldUrl(target.url, "health", {})),
    ]);
    if (!felt(manifest.chainId) || BigInt(manifest.chainId as string) !== BigInt(target.chainId))
      throw new Error("Chain mismatch");
    requireReady(health);
    if (health.undecodable_events !== 0 || !height(health.confirmed_block)) throw new Error("Herald incomplete");
    const rpc = publicUrl(manifest.rpcUrl);
    const latest = await nodeHeader(read, rpc.href, "latest");
    const heraldHeight = health.confirmed_block as number;
    const confirmed =
      heraldHeight === latest.block_number ? latest : await nodeHeader(read, rpc.href, { block_number: heraldHeight });
    const lag = latest.block_number - heraldHeight;
    const age = Math.max(now - latest.timestamp, now - confirmed.timestamp);
    if (lag < 0 || latest.timestamp > now + 30 || confirmed.timestamp > now + 30) throw new Error("Invalid head clock");
    if ("stopped_games" in health) return "down";
    return age > 120 || lag > 10 ? "down" : age > 30 || lag > 2 ? "degraded" : "up";
  });
}

/** A node's share of its host's memory: degraded from half, down from three quarters (no node limit is set). */
const NODE_MEMORY_DEGRADED = 0.5;
const NODE_MEMORY_DOWN = 0.75;
/** The shard's collector samples every 10 s; a sample older than this means it stopped. */
const NODE_SAMPLE_STALE_SECONDS = 60;

/**
 * The node's memory as the world's Herald publishes its collector's last sample; unknown is never up. A Herald that
 * publishes no `node` field at all reports no node memory, so its world has no node row rather than a degraded one;
 * `node: null` is a collector Herald cannot read, and is degraded.
 */
async function probeLayerswap(network: typeof fetch, playUrl: string): Promise<Probe | null> {
  let rail = true;
  const probe = await measure("layerswap", "Layerswap checkout routes", network, async (read) => {
    const health = await body(read, playUrl + "/api/health/layerswap");
    rail = health.rail !== false;
    requireReady(health);
    return "up";
  });
  return rail ? probe : null;
}

async function probeNodeMemory(target: Target, network: typeof fetch, now: number): Promise<Probe | null> {
  let published = true;
  const probe = await measure(
    `node:${target.chainId}`,
    `${new URL(target.url).hostname} node memory`,
    network,
    async (read) => {
      const health = await body(read, heraldUrl(target.url, "health", {}));
      if (!("node" in health)) {
        published = false;
        return "degraded";
      }
      const node = health.node as Record<string, unknown> | null;
      if (!node || !height(node.sampled_at) || !height(node.host_memory_bytes) || node.host_memory_bytes === 0)
        return "degraded";
      if (now - node.sampled_at > NODE_SAMPLE_STALE_SECONDS || node.sampled_at > now + 30) return "degraded";
      if (node.memory_bytes === null) return "down";
      if (!height(node.memory_bytes)) return "degraded";
      const share = node.memory_bytes / node.host_memory_bytes;
      return share >= NODE_MEMORY_DOWN ? "down" : share >= NODE_MEMORY_DEGRADED ? "degraded" : "up";
    },
  );
  return published ? probe : null;
}

async function measure(
  id: string,
  name: string,
  network: typeof fetch,
  probe: (read: Reader) => Promise<Status>,
): Promise<Probe> {
  const start = performance.now();
  try {
    const signal = AbortSignal.timeout(DEADLINE_MS);
    const status = await probe(publicReader(network, signal));
    signal.throwIfAborted();
    const latency = Math.round(performance.now() - start);
    return {
      id,
      name,
      status: status === "up" && latency > SLOW_MS ? "degraded" : status,
      latency_ms: status === "down" ? null : latency,
    };
  } catch {
    return { id, name, status: "down", latency_ms: null };
  }
}

function publicReader(network: typeof fetch, signal: AbortSignal) {
  return async (url: string, init?: RequestInit) => {
    publicUrl(url);
    const response = await network(url, { ...init, signal, redirect: "manual", cache: "no-store" });
    if (!response.ok) throw new Error("Public probe failed");
    return response;
  };
}

async function body(read: Reader, url: string): Promise<Record<string, unknown>> {
  const value = await (await read(url)).json();
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid public JSON");
  return value as Record<string, unknown>;
}
function requireReady(value: Record<string, unknown>) {
  if (value.success !== true) throw new Error("Not ready");
}

function parseTarget(value: unknown): Target {
  const target = value as Target;
  if (!target || !felt(target.chainId)) throw new Error("Invalid shard target");
  const url = publicUrl(target.url);
  return {
    url: url.href.replace(/\/$/, ""),
    chainId: `0x${BigInt(target.chainId).toString(16)}`,
  };
}
function publicUrl(value: unknown) {
  if (typeof value !== "string") throw new Error("Public URL missing");
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.port ||
    url.hostname === "localhost" ||
    !url.hostname.includes(".") ||
    url.hostname.endsWith(".local") ||
    /^[\d.:\[\]]+$/.test(url.hostname)
  )
    throw new Error("Public HTTPS URL required");
  return url;
}
const felt = (value: unknown): value is string => typeof value === "string" && HEX.test(value) && BigInt(value) > 0n;
const height = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
async function nodeHeader(read: Reader, url: string, block: "latest" | { block_number: number }) {
  const response = await read(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "starknet_getBlockWithTxHashes",
      params: { block_id: block },
    }),
  });
  const payload = (await response.json()) as {
    id?: unknown;
    result?: { block_number?: unknown; timestamp?: unknown };
    error?: unknown;
  };
  if (payload.id !== 1 || payload.error || !height(payload.result?.block_number) || !height(payload.result?.timestamp))
    throw new Error("Node head unavailable");
  if (block !== "latest" && payload.result.block_number !== block.block_number) throw new Error("Wrong Herald head");
  return { block_number: payload.result.block_number, timestamp: payload.result.timestamp };
}

import tables from "../../../contracts/l3/world-native/schema/native-tables.json";
import { aspects } from "../../../packages/types/src/constants/aspects";
import { SCOPE_RULE_MODELS } from "../../../packages/core/src/sync/model-manifest";
import { canonical, type Answers } from "./golden";
import { STORY_PATHS, historyPaths, nextPagePath } from "./history";
import type { Checkpoint } from "./processes";

export interface Facts {
  schemas: string[];
  games: string[];
  clientModels: string[];
  players: Map<string, string[]>;
  buyers: Map<string, string[]>;
  owners: Map<string, string[]>;
  sites: Map<string, string[]>;
  aspects: number[];
  rules: Map<string, Record<string, Record<string, unknown>>>;
}

const ACTOR_SAMPLE = 25;
export const SITE_SAMPLE = 20;
const CONCURRENCY = 8;
const ASPECTS = aspects.map(({ id }) => id);
const FACT_MODELS = {
  players: ["PlayerEntry", "player"],
  buyers: ["GiftSealPurchase", "buyer"],
  sites: ["ExpeditionSite", "entity_id"],
} as const;

type Rows = Checkpoint["models"][number]["rows"];

const hexFelt = (value: unknown) => `0x${BigInt(String(value)).toString(16)}`;

function byGame(rows: Rows, field: string): Map<string, string[]> {
  const found = new Map<string, Set<string>>();
  for (const { key, value } of rows) {
    const game = BigInt(String(key.game_id ?? value.game_id)).toString();
    const entry = found.get(game) ?? new Set<string>();
    entry.add(hexFelt(value[field] ?? key[field]));
    found.set(game, entry);
  }
  return new Map([...found].map(([game, values]) => [game, [...values].sort()]));
}

function mostHomesFirst(structures: Rows): Map<string, string[]> {
  const homes = new Map<string, Map<string, number>>();
  for (const { key, value } of structures) {
    const game = BigInt(String(key.game_id)).toString();
    const owners = homes.get(game) ?? new Map<string, number>();
    const owner = hexFelt(value.owner);
    if (owner !== "0x0") owners.set(owner, (owners.get(owner) ?? 0) + 1);
    homes.set(game, owners);
  }
  const byHomes = ([left, held]: [string, number], [right, others]: [string, number]) =>
    others - held || (left < right ? -1 : 1);
  return new Map([...homes].map(([game, owners]) => [game, [...owners].sort(byHomes).map(([owner]) => owner)]));
}

const clientModelsAmong = (present: Set<string>) =>
  Object.entries(tables.syncScopes as Record<string, unknown>)
    .filter(([model, rule]) => rule !== "internal" && present.has(model))
    .map(([model]) => model);

function gameRules(rows: (model: string) => Rows) {
  const rules = new Map<string, Record<string, Record<string, unknown>>>();
  for (const model of SCOPE_RULE_MODELS)
    for (const { key, value } of rows(model)) {
      const game = BigInt(String(key.game_id)).toString();
      rules.set(game, { ...rules.get(game), [model]: { ...key, ...value } });
    }
  return rules;
}

export function readFacts(checkpoint: Checkpoint): Facts {
  const rows = (model: string) => checkpoint.models.find((entry) => entry.model === model)?.rows ?? [];
  return {
    schemas: [checkpoint.native_schema_identity],
    games: [...new Set(rows("GameRegistry").map(({ key }) => BigInt(String(key.game_id)).toString()))],
    clientModels: clientModelsAmong(new Set(checkpoint.models.map(({ model }) => model))),
    players: byGame(rows(FACT_MODELS.players[0]), FACT_MODELS.players[1]),
    owners: mostHomesFirst(rows("Structure")),
    buyers: byGame(rows(FACT_MODELS.buyers[0]), FACT_MODELS.buyers[1]),
    sites: byGame(rows(FACT_MODELS.sites[0]), FACT_MODELS.sites[1]),
    aspects: ASPECTS,
    rules: gameRules(rows),
  };
}

export function routePaths(facts: Facts, full: boolean): string[] {
  const paths = ["/manifest", "/health", "/nowhere", "/games/1/snapshot?actor=0x0"];
  const everyPlayer = [...new Set([...facts.players.values()].flat())].sort();
  paths.push(
    ...facts.schemas.map((schema) => `/schemas/${schema}`),
    "/schemas/unpublished",
    "/schemas/__proto__",
    "/schemas/",
  );
  paths.push("/games", "/games?player=0", "/games?player=nope", "/games?player=0x1", ...STORY_PATHS);
  for (const player of full ? everyPlayer : everyPlayer.slice(0, ACTOR_SAMPLE)) paths.push(`/games?player=${player}`);
  for (const game of facts.games) {
    const base = `/games/${game}`;
    paths.push(`${base}/snapshot`, `${base}/snapshot?models=NoSuchModel`, `${base}/leaderboard`);
    paths.push(`${base}/snapshot?models=${facts.clientModels.slice(0, 3).join(",")}`);
    for (const model of facts.clientModels) paths.push(`${base}/snapshot?models=${model}`);
    const buyers = facts.buyers.get(game) ?? [];
    paths.push(`${base}/gift-seals`, `${base}/gift-seals?buyer=nope`);
    if (buyers[0]) paths.push(`${base}/gift-seals?buyer=${buyers[0]}`);
    for (const aspect of [...facts.aspects, 999]) paths.push(`${base}/aspects/${aspect}/members`);
    if (facts.aspects[0] !== undefined) {
      const aspect = facts.aspects[0];
      paths.push(`${base}/aspects/${aspect}/members?limit=100&offset=3`, `${base}/aspects/${aspect}/members?limit=0`);
    }
    for (const site of (facts.sites.get(game) ?? []).slice(0, SITE_SAMPLE))
      paths.push(`${base}/sites/${BigInt(site).toString()}`);
    paths.push(`${base}/sites/1`);
    const players = facts.players.get(game) ?? [];
    paths.push(...historyPaths(base, players, facts.sites.get(game) ?? [], facts.aspects));
    for (const player of full ? players : players.slice(0, ACTOR_SAMPLE))
      paths.push(`${base}/snapshot?actor=${player}`);
    paths.push(
      `${base}/snapshot?models=HomeAspect,RaceMember,Structure&aspect_members`,
      `${base}/snapshot?models=RaceResult,Structure&aspect_members`,
    );
    for (const player of players.slice(0, 5)) {
      paths.push(`${base}/snapshot?actor=${player}&models=Structure,ExplorerTroops`);
      paths.push(`${base}/snapshot?models=Structure,ExplorerTroops&owner=${player}`);
    }
  }
  return paths;
}

export function sharedHealth(health: Record<string, unknown>): Record<string, unknown> {
  const { acting: _acting, snapshots: _snapshots, failed_node_reads: _failedNodeReads, ...shared } = health;
  return shared;
}

export function watchDirectory() {
  const controller = new AbortController();
  const seen = { header: "", messages: 0, unexpected: [] as string[] };
  const open = (base: string) =>
    void (async () => {
      const response = await fetch(`${base}/games/updates`, { signal: controller.signal });
      seen.header = `${response.status} ${response.headers.get("content-type")}`;
      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let pending = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        pending += decoder.decode(value, { stream: true });
        for (let end = pending.indexOf("\n\n"); end >= 0; end = pending.indexOf("\n\n")) {
          const message = pending.slice(0, end);
          if (message === "data: changed") seen.messages++;
          else seen.unexpected.push(message);
          pending = pending.slice(end + 2);
        }
      }
    })().catch((error) => {
      if (!controller.signal.aborted) seen.unexpected.push(String(error));
    });
  return { seen, open, stop: () => controller.abort() };
}

function routeOf(path: string): string {
  const { pathname, searchParams } = new URL(path, "http://herald");
  const route = pathname
    .replace(/^\/games\/\d+/, "/games/:id")
    .replace(/^\/schemas\/[0-9a-f]{64}$/, "/schemas/:id")
    .replace(/\/(sites|days|aspects)\/\d+/, "/$1/:id");
  const filters = [...new Set(searchParams.keys())].sort();
  return filters.length > 0 ? `${route}?${filters.join("&")}` : route;
}

export async function recordRoutes(answers: Answers, phase: string, at: string, paths: string[], base: string) {
  const started = performance.now();
  let next = 0;
  const worker = async () => {
    while (next < paths.length) {
      const path = paths[next++]!;
      const { answer, parsed } = await readAnswer(base, path);
      answers.record(`${phase} ${routeOf(path)}`, `${at} ${path}`, answer);
      const following = nextPagePath(path, parsed);
      if (following) paths.push(following);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return { paths: paths.length, ms: Math.round(performance.now() - started) };
}

async function readAnswer(base: string, path: string): Promise<{ answer: string; parsed?: unknown }> {
  const response = await fetch(base + path);
  const text = await response.text();
  if (response.status === 500) throw new Error(`Herald failed on ${path}: ${text}`);
  const head = `${response.status} at ${response.headers.get("x-confirmed-block") ?? "no block"}`;
  try {
    const parsed = JSON.parse(text);
    const body = path === "/health" ? sharedHealth(parsed) : path === "/manifest" ? sharedManifest(parsed) : parsed;
    return { answer: `${head} ${canonical(body)}`, parsed };
  } catch {
    return { answer: `${head} ${text}` };
  }
}

function sharedManifest({ rpcUrl, ...manifest }: Record<string, unknown>): Record<string, unknown> {
  return { ...manifest, rpcUrl: typeof rpcUrl };
}

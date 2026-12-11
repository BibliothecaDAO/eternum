import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SCOPE_RULE_MODELS } from "../../../packages/core/src/sync/model-manifest";
import { STORY_PATHS, historyPaths, nextPagePath } from "./history";

interface CheckpointRows {
  native_schema_identity: string;
  models: { model: string; rows: { key: Record<string, unknown>; value: Record<string, unknown> }[] }[];
}

export interface Facts {
  schema: string;
  games: string[];
  clientModels: string[];
  players: Map<string, string[]>;
  buyers: Map<string, string[]>;
  sites: Map<string, string[]>;
  aspects: number[];
  rules: Map<string, Record<string, Record<string, unknown>>>;
}

export interface RouteResult {
  head: number;
  paths: number;
  mismatches: string[];
  ms: { ts: number; rs: number };
}

export interface StreamStep {
  head: number;
  ts: boolean;
  rs: boolean;
}

const ACTOR_SAMPLE = 25;
export const SITE_SAMPLE = 20;
const CONCURRENCY = 8;

function byGame(rows: CheckpointRows["models"][number]["rows"], field: string): Map<string, string[]> {
  const found = new Map<string, Set<string>>();
  for (const { key, value } of rows) {
    const game = BigInt(String(key.game_id ?? value.game_id)).toString();
    const entry = found.get(game) ?? new Set<string>();
    entry.add(`0x${BigInt(String(value[field] ?? key[field])).toString(16)}`);
    found.set(game, entry);
  }
  return new Map([...found].map(([game, values]) => [game, [...values].sort()]));
}

function gameRules(rows: (model: string) => CheckpointRows["models"][number]["rows"]) {
  const rules = new Map<string, Record<string, Record<string, unknown>>>();
  for (const model of SCOPE_RULE_MODELS)
    for (const { key, value } of rows(model)) {
      const game = BigInt(String(key.game_id)).toString();
      rules.set(game, { ...rules.get(game), [model]: { ...key, ...value } });
    }
  return rules;
}

export function readFacts(root: string, checkpoint: CheckpointRows): Facts {
  const tables = JSON.parse(readFileSync(join(root, "contracts/l3/world-native/schema/native-tables.json"), "utf8"));
  const aspectsSource = readFileSync(join(root, "packages/types/src/constants/aspects.ts"), "utf8");
  const rows = (model: string) => checkpoint.models.find((entry) => entry.model === model)?.rows ?? [];
  const present = new Set(checkpoint.models.map(({ model }) => model));
  return {
    schema: checkpoint.native_schema_identity,
    games: [...new Set(rows("GameRegistry").map(({ key }) => BigInt(String(key.game_id)).toString()))],
    clientModels: Object.entries(tables.syncScopes as Record<string, unknown>)
      .filter(([model, rule]) => rule !== "internal" && present.has(model))
      .map(([model]) => model),
    players: byGame(rows("PlayerEntry"), "player"),
    buyers: byGame(rows("GiftSealPurchase"), "buyer"),
    sites: byGame(rows("ExpeditionSite"), "entity_id"),
    aspects: [...aspectsSource.matchAll(/\bid:\s*(\d+)/g)].map((match) => Number(match[1])),
    rules: gameRules(rows),
  };
}

export function routePaths(facts: Facts, full: boolean): string[] {
  const paths = ["/manifest", "/health", "/nowhere", "/games/1/snapshot?actor=0x0"];
  const everyPlayer = [...new Set([...facts.players.values()].flat())].sort();
  paths.push(`/schemas/${facts.schema}`, "/schemas/unpublished", "/schemas/__proto__", "/schemas/");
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
    for (const player of players.slice(0, 5)) {
      paths.push(`${base}/snapshot?actor=${player}&models=Structure,ExplorerTroops`);
      paths.push(`${base}/snapshot?models=Structure,ExplorerTroops&owner=${player}`);
    }
  }
  return paths;
}

export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`)
      .join(",")}}`;
  return JSON.stringify(value);
}

export function sharedHealth(health: Record<string, unknown>): Record<string, unknown> {
  const { acting: _acting, snapshots: _snapshots, ...shared } = health;
  return shared;
}

async function read(
  base: string,
  path: string,
): Promise<{ status: number; body: string; parsed?: unknown; ms: number }> {
  const started = performance.now();
  const response = await fetch(base + path);
  const text = await response.text();
  const ms = performance.now() - started;
  try {
    const parsed = JSON.parse(text);
    return { status: response.status, body: canonical(path === "/health" ? sharedHealth(parsed) : parsed), parsed, ms };
  } catch {
    return { status: response.status, body: text, ms };
  }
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

export async function compareRoutes(
  head: number,
  paths: string[],
  bases: { ts: string; rs: string },
): Promise<RouteResult> {
  const mismatches: string[] = [];
  const ms = { ts: 0, rs: 0 };
  let next = 0;
  const worker = async () => {
    while (next < paths.length) {
      const path = paths[next++]!;
      const ts = await read(bases.ts, path);
      const rs = await read(bases.rs, path);
      ms.ts += ts.ms;
      ms.rs += rs.ms;
      const following = nextPagePath(path, ts.parsed);
      if (following) paths.push(following);
      if (ts.status !== rs.status || ts.body !== rs.body)
        mismatches.push(
          `${head} ${path}: ts ${ts.status} ${ts.body.slice(0, 300)} | rs ${rs.status} ${rs.body.slice(0, 300)}`,
        );
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return { head, paths: paths.length, mismatches, ms: { ts: Math.round(ms.ts), rs: Math.round(ms.rs) } };
}

import { request } from "node:http";
import { rpcClientAddress } from "../../../deploy/athanor/scripts/rpc-client-limit";
import { QUERY_PAGE_LIMIT } from "../../../packages/core/src/sync/herald-http-limits";
import { canonical } from "./golden";
import { type Checkpoint, TRUSTED_PROXY } from "./processes";
import { type Facts, SITE_SAMPLE } from "./routes";

type Row = { key: unknown; value: Record<string, unknown> };
type Page = { block: number; rows: Row[]; next: string | null };

const BUYER_SAMPLE = 5;
const BUDGET_PROBE = 40;
const WORKERS = 8;
const FORGING_PEER = "127.0.0.2";
const callers = new Map<string, string>();

function callerAddress(name: string): string {
  if (!callers.has(name)) callers.set(name, `10.0.${callers.size >> 8}.${callers.size & 255}`);
  return callers.get(name)!;
}

export async function readQuery(
  base: string,
  path: string,
  caller: string,
): Promise<{ status: number; body: unknown }> {
  for (;;) {
    const response = await fetch(base + path, { headers: { "x-forwarded-for": callerAddress(caller) } });
    if (response.status !== 429) return { status: response.status, body: await response.json() };
    await Bun.sleep(Number(response.headers.get("retry-after") ?? 1) * 1000);
  }
}

export async function everyPage(
  base: string,
  game: string,
  model: string,
  filter = "",
): Promise<{ block: number; rows: Row[] }> {
  const rows: Row[] = [];
  let after: string | null = null;
  let block = -1;
  do {
    const cursor: string = after === null ? "" : `&after=${encodeURIComponent(after)}`;
    const { status, body } = await readQuery(
      base,
      `/games/${game}/query?model=${model}${filter}&limit=${QUERY_PAGE_LIMIT}${cursor}`,
      model,
    );
    if (status !== 200)
      throw new Error(`query ${game} ${model}${filter} answered ${status} ${JSON.stringify(body).slice(0, 200)}`);
    const page = body as Page;
    if (block !== -1 && page.block !== block) throw new Error(`query ${game} ${model} changed head while paging`);
    block = page.block;
    rows.push(...page.rows);
    after = page.next;
  } while (after !== null);
  return { block, rows };
}

interface Unsnapshotted {
  game: string;
  model: string;
  block: number;
  rows: Row[];
}

async function modelDifference(
  base: string,
  game: string,
  model: string,
  unsnapshotted: Unsnapshotted[],
): Promise<string | undefined> {
  const response = await fetch(`${base}/games/${game}/snapshot?models=${model}`);
  if (response.status === 413) {
    unsnapshotted.push({ game, model, ...(await everyPage(base, game, model)) });
    return undefined;
  }
  if (response.status !== 200) return `query ${game} ${model}: the snapshot route answered ${response.status}`;
  const snapshot = (await response.json()) as { confirmed_block: number; models: { rows: Row[] }[] };
  const queried = await everyPage(base, game, model);
  const expected = snapshot.models[0]?.rows ?? [];
  if (queried.block !== snapshot.confirmed_block)
    return `query ${game} ${model}: block ${queried.block}, the snapshot route ${snapshot.confirmed_block}`;
  if (canonical(queried.rows) !== canonical(expected))
    return `query ${game} ${model}: ${queried.rows.length} rows, the snapshot route ${expected.length}`;
  return undefined;
}

async function siteDifference(base: string, game: string, site: string) {
  const route = await fetch(`${base}/games/${game}/sites/${site}`);
  const { body } = await readQuery(base, `/games/${game}/query?model=ExpeditionSite&entity_id=${site}`, "sites");
  const rows = (body as Page).rows;
  const { guard_category, ...row } = await route.json();
  const expected = route.status === 200 ? [canonical(row)] : [];
  const found = rows.map((row) => canonical(row.value));
  return canonical(found) === canonical(expected)
    ? undefined
    : `query site ${game} ${site}: ${found.length} rows, the route ${route.status}`;
}

async function giftSealDifference(base: string, game: string, buyer: string) {
  const route = (await (await fetch(`${base}/games/${game}/gift-seals?buyer=${buyer}`)).json()) as {
    purchases: unknown[];
  };
  const { body } = await readQuery(base, `/games/${game}/query?model=GiftSealPurchase&buyer=${buyer}`, "gift-seals");
  const purchases = (body as Page).rows
    .map(({ value }) => ({ id: BigInt(String(value.id)), buyer: `0x${BigInt(String(value.buyer)).toString(16)}` }))
    .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0))
    .map(({ id, buyer }) => ({ id: id.toString(), buyer }));
  return canonical(purchases) === canonical(route.purchases)
    ? undefined
    : `query gift seals ${game} ${buyer}: ${purchases.length} rows, the route ${route.purchases.length}`;
}

function refusalCases(game: string): [string, number, string][] {
  const base = `/games/${game}/query`;
  return [
    [base, 400, "query_model_required"],
    [`${base}?model=NoSuchModel`, 400, "unknown_query_model"],
    [`${base}?model=ExpeditionSite&col=1`, 400, "query_filter_not_indexed"],
    [`${base}?model=TileOccupancy&col=1`, 400, "query_filter_not_key_prefix"],
    [`${base}?model=Structure&limit=${QUERY_PAGE_LIMIT + 1}`, 400, "invalid_query_limit"],
    [`${base}?model=Structure&entity_id=nope`, 400, "invalid_query_value"],
  ];
}

async function refusalDifferences(base: string, game: string): Promise<string[]> {
  const differences: string[] = [];
  for (const [path, status, error] of refusalCases(game)) {
    const answer = await readQuery(base, path, "refusals");
    if (answer.status !== status || (answer.body as { error?: string }).error !== error)
      differences.push(
        `query ${path}: ${answer.status} ${JSON.stringify(answer.body).slice(0, 200)}, expected ${status} ${error}`,
      );
  }
  return differences;
}

function answerFrom(peer: string, url: string, headers: Record<string, string>): Promise<number> {
  return new Promise((resolve, reject) => {
    const sent = request(url, { localAddress: peer, headers }, (response) => {
      response.resume();
      response.on("end", () =>
        resolve(response.statusCode === 429 && !response.headers["retry-after"] ? -1 : response.statusCode!),
      );
    });
    sent.on("error", reject);
    sent.end();
  });
}

interface Burst {
  name: string;
  peer: string;
  headers: (index: number) => Record<string, string>;
}

const BURSTS: Burst[] = [
  {
    name: "forged prefixes before one client the proxy forwards",
    peer: TRUSTED_PROXY,
    headers: (index) => ({ "x-forwarded-for": `10.0.0.${index}, 198.51.100.1` }),
  },
  {
    name: "distinct clients the proxy forwards, one cf-connecting-ip",
    peer: TRUSTED_PROXY,
    headers: (index) => ({ "x-forwarded-for": `10.9.9.9, 198.51.101.${index}`, "cf-connecting-ip": "10.9.9.10" }),
  },
  {
    name: "distinct forged clients from a peer that is not the proxy",
    peer: FORGING_PEER,
    headers: (index) => ({ "x-forwarded-for": `198.51.102.${index}`, "cf-connecting-ip": `198.51.103.${index}` }),
  },
];

async function burstDifference(base: string, game: string, burst: Burst): Promise<string | undefined> {
  const url = `${base}/games/${game}/query?model=Structure&limit=1`;
  const sent = Array.from({ length: BUDGET_PROBE }, (_, index) => burst.headers(index));
  const callers = new Set(sent.map((headers) => rpcClientAddress(burst.peer, TRUSTED_PROXY, new Headers(headers))));
  const statuses = await Promise.all(sent.map((headers) => answerFrom(burst.peer, url, headers)));
  const refused = statuses.filter((status) => status === 429 || status === -1).length;
  if (statuses.includes(-1)) return `query budget, ${burst.name}: a 429 without retry-after`;
  if (callers.size === 1 && refused === 0)
    return `query budget, ${burst.name}: the box's rule sees one caller, none of ${BUDGET_PROBE} refused`;
  if (callers.size === BUDGET_PROBE && refused > 0)
    return `query budget, ${burst.name}: the box's rule sees ${callers.size} callers, ${refused} refused`;
  return undefined;
}

async function budgetDifferences(base: string, game: string): Promise<string[]> {
  const differences: string[] = [];
  for (const burst of BURSTS) {
    const difference = await burstDifference(base, game, burst);
    if (difference) differences.push(difference);
  }
  return differences;
}

export function checkpointDifferences(checkpoint: Checkpoint, block: number, held: Unsnapshotted[]): string[] {
  return held.flatMap(({ game, model, block: queried, rows }) => {
    if (queried !== block) return [`query ${game} ${model}: block ${queried}, the checkpoint ${block}`];
    const expected = (checkpoint.models.find((entry) => entry.model === model)?.rows ?? [])
      .filter(({ key }) => {
        return key.game_id === undefined || BigInt(String(key.game_id)) === BigInt(game);
      })
      .map(({ entity_id, key, value }) => canonical({ key: entity_id, value: { ...key, ...value } }))
      .sort();
    const found = rows.map(canonical).sort();
    const keys = rows.map(({ key }) => String(key));
    if (keys.some((key, index) => index > 0 && keys[index - 1]! >= key))
      return [`query ${game} ${model}: pages repeat or reorder keys`];
    return canonical(found) === canonical(expected)
      ? []
      : [`query ${game} ${model}: ${found.length} rows, the checkpoint ${expected.length}`];
  });
}

export async function checkQueries(facts: Facts, base: string) {
  const started = performance.now();
  const checks: (() => Promise<string | undefined>)[] = [];
  const unsnapshotted: Unsnapshotted[] = [];
  for (const game of facts.games) {
    for (const model of facts.clientModels) checks.push(() => modelDifference(base, game, model, unsnapshotted));
    for (const site of [...(facts.sites.get(game) ?? []).slice(0, SITE_SAMPLE), "1"])
      checks.push(() => siteDifference(base, game, BigInt(site).toString()));
    for (const buyer of (facts.buyers.get(game) ?? []).slice(0, BUYER_SAMPLE))
      checks.push(() => giftSealDifference(base, game, buyer));
  }
  const differences: string[] = [];
  let next = 0;
  const worker = async () => {
    while (next < checks.length) {
      const difference = await checks[next++]!().catch((error: unknown) => String(error));
      if (difference) differences.push(difference);
    }
  };
  await Promise.all(Array.from({ length: WORKERS }, worker));
  const game = facts.games[0]!;
  differences.push(...(await refusalDifferences(base, game)));
  differences.push(...(await budgetDifferences(base, game)));
  return { checks: checks.length, ms: Math.round(performance.now() - started), differences, unsnapshotted };
}

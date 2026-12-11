import { canonical, type Facts, SITE_SAMPLE } from "./routes";

type Herald = "ts" | "rs";
type Row = { key: unknown; value: Record<string, unknown> };
type Page = { block: number; rows: Row[]; next: string | null };

const PAGE = 500;
const BUYER_SAMPLE = 5;
const BUDGET_PROBE = 40;
const WORKERS = 8;

async function readQuery(base: string, path: string, caller: string): Promise<{ status: number; body: unknown }> {
  for (;;) {
    const response = await fetch(base + path, { headers: { "cf-connecting-ip": caller } });
    if (response.status !== 429) return { status: response.status, body: await response.json() };
    await Bun.sleep(Number(response.headers.get("retry-after") ?? 1) * 1000);
  }
}

async function everyPage(base: string, game: string, model: string): Promise<{ block: number; rows: Row[] }> {
  const rows: Row[] = [];
  let after: string | null = null;
  let block = -1;
  do {
    const cursor: string = after === null ? "" : `&after=${encodeURIComponent(after)}`;
    const { status, body } = await readQuery(base, `/games/${game}/query?model=${model}&limit=${PAGE}${cursor}`, model);
    if (status !== 200)
      throw new Error(`query ${game} ${model} answered ${status} ${JSON.stringify(body).slice(0, 200)}`);
    const page = body as Page;
    if (block !== -1 && page.block !== block) throw new Error(`query ${game} ${model} changed head while paging`);
    block = page.block;
    rows.push(...page.rows);
    after = page.next;
  } while (after !== null);
  return { block, rows };
}

export interface Unsnapshotted {
  game: string;
  model: string;
  block: number;
  rows: Row[];
}

interface CheckpointRows {
  models: { model: string; rows: { entity_id: string; key: unknown; value: unknown }[] }[];
}

async function modelDifference(
  bases: Record<Herald, string>,
  game: string,
  model: string,
  unsnapshotted: Unsnapshotted[],
): Promise<string | undefined> {
  const response = await fetch(`${bases.ts}/games/${game}/snapshot?models=${model}`);
  if (response.status === 413) {
    unsnapshotted.push({ game, model, ...(await everyPage(bases.rs, game, model)) });
    return undefined;
  }
  if (response.status !== 200) return `query ${game} ${model}: ts snapshot answered ${response.status}`;
  const snapshot = (await response.json()) as { confirmed_block: number; models: { rows: Row[] }[] };
  const queried = await everyPage(bases.rs, game, model);
  const expected = snapshot.models[0]?.rows ?? [];
  if (queried.block !== snapshot.confirmed_block)
    return `query ${game} ${model}: block ${queried.block}, ts snapshot ${snapshot.confirmed_block}`;
  if (canonical(queried.rows) !== canonical(expected))
    return `query ${game} ${model}: ${queried.rows.length} rows, ts snapshot ${expected.length}`;
  return undefined;
}

async function siteDifference(bases: Record<Herald, string>, game: string, site: string) {
  const ts = await fetch(`${bases.ts}/games/${game}/sites/${site}`);
  const { body } = await readQuery(bases.rs, `/games/${game}/query?model=ExpeditionSite&entity_id=${site}`, "sites");
  const rows = (body as Page).rows;
  const expected = ts.status === 200 ? [canonical(await ts.json())] : [];
  const found = rows.map((row) => canonical(row.value));
  return canonical(found) === canonical(expected)
    ? undefined
    : `query site ${game} ${site}: ${found.length} rows, ts ${ts.status}`;
}

async function giftSealDifference(bases: Record<Herald, string>, game: string, buyer: string) {
  const ts = (await (await fetch(`${bases.ts}/games/${game}/gift-seals?buyer=${buyer}`)).json()) as {
    purchases: unknown[];
  };
  const { body } = await readQuery(
    bases.rs,
    `/games/${game}/query?model=GiftSealPurchase&buyer=${buyer}`,
    "gift-seals",
  );
  const purchases = (body as Page).rows
    .map(({ value }) => ({ id: BigInt(String(value.id)), buyer: `0x${BigInt(String(value.buyer)).toString(16)}` }))
    .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0))
    .map(({ id, buyer }) => ({ id: id.toString(), buyer }));
  return canonical(purchases) === canonical(ts.purchases)
    ? undefined
    : `query gift seals ${game} ${buyer}: ${purchases.length} rows, ts ${ts.purchases.length}`;
}

function refusalCases(game: string): [string, number, string][] {
  const base = `/games/${game}/query`;
  return [
    [base, 400, "query_model_required"],
    [`${base}?model=NoSuchModel`, 400, "unknown_query_model"],
    [`${base}?model=ExpeditionSite&col=1`, 400, "query_filter_not_indexed"],
    [`${base}?model=TileOccupancy&col=1`, 400, "query_filter_not_key_prefix"],
    [`${base}?model=Structure&limit=${PAGE + 1}`, 400, "invalid_query_limit"],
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

async function budgetDifference(base: string, game: string): Promise<string | undefined> {
  const answers = await Promise.all(
    Array.from({ length: BUDGET_PROBE }, () =>
      fetch(`${base}/games/${game}/query?model=Structure&limit=1`, { headers: { "cf-connecting-ip": "budget-probe" } }),
    ),
  );
  const refused = answers.filter((answer) => answer.status === 429);
  if (refused.length === 0) return `query budget: ${BUDGET_PROBE} requests at once from one caller, none refused`;
  if (refused.some((answer) => !answer.headers.get("retry-after"))) return "query budget: a 429 without retry-after";
  return undefined;
}

export function checkpointDifferences(checkpoint: CheckpointRows, block: number, held: Unsnapshotted[]): string[] {
  return held.flatMap(({ game, model, block: queried, rows }) => {
    if (queried !== block) return [`query ${game} ${model}: block ${queried}, ts checkpoint ${block}`];
    const expected = (checkpoint.models.find((entry) => entry.model === model)?.rows ?? [])
      .filter(({ key }) => {
        const owner = (key as { game_id?: string }).game_id;
        return owner === undefined || BigInt(owner) === BigInt(game);
      })
      .map(({ entity_id, key, value }) =>
        canonical({ key: entity_id, value: { ...(key as object), ...(value as object) } }),
      )
      .sort();
    const found = rows.map(canonical).sort();
    const keys = rows.map(({ key }) => String(key));
    if (keys.some((key, index) => index > 0 && keys[index - 1]! >= key))
      return [`query ${game} ${model}: pages repeat or reorder keys`];
    return canonical(found) === canonical(expected)
      ? []
      : [`query ${game} ${model}: ${found.length} rows, ts checkpoint ${expected.length}`];
  });
}

export async function compareQueries(facts: Facts, bases: Record<Herald, string>) {
  const started = performance.now();
  const checks: (() => Promise<string | undefined>)[] = [];
  const unsnapshotted: Unsnapshotted[] = [];
  for (const game of facts.games) {
    for (const model of facts.clientModels) checks.push(() => modelDifference(bases, game, model, unsnapshotted));
    for (const site of [...(facts.sites.get(game) ?? []).slice(0, SITE_SAMPLE), "1"])
      checks.push(() => siteDifference(bases, game, BigInt(site).toString()));
    for (const buyer of (facts.buyers.get(game) ?? []).slice(0, BUYER_SAMPLE))
      checks.push(() => giftSealDifference(bases, game, buyer));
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
  differences.push(...(await refusalDifferences(bases.rs, game)));
  const budget = await budgetDifference(bases.rs, game);
  if (budget) differences.push(budget);
  return { checks: checks.length, ms: Math.round(performance.now() - started), differences, unsnapshotted };
}

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { countBusyChecks, heraldSource, repeatedlyBusy } from "./busy-checks";
import type { RecordedBlock } from "./fake-madara";
import {
  advanceHeads,
  checkExitCode,
  clientUrls,
  copiedBlocks,
  copiedCheckpoint,
  gameIds,
  headLatencies,
  judgeScenario,
  LOAD_HEADS,
  openClients,
  overBudget,
  quantiles,
  readRoutes,
  startLoadNode,
  SCENARIOS,
  SOURCE_GAME,
  type LoadJudgement,
  type Scenario,
} from "./load";
import { recordLoadPassed } from "./load-proof";
import { isBusy, measurePressure, pressureText } from "./pressure";
import {
  command,
  cpuSeconds,
  data,
  out,
  own,
  readCheckpoint,
  releaseOwned,
  root,
  rssMiB,
  seedCheckpoint,
  startHerald,
  startPostgres,
  type Checkpoint,
  type Postgres,
} from "./processes";
import { CHECKPOINT_BLOCK, manifestPath, readRecordings } from "./recordings";
import { readFacts, type Facts } from "./routes";

interface LoadInput {
  chain: string;
  world: string;
  checkpoint: Checkpoint;
  blocks: Map<number, RecordedBlock>;
  facts: Facts;
  postgres: Postgres;
}

function loadBlocks(input: LoadInput, games: bigint[]): Map<number, RecordedBlock> {
  const schema = JSON.parse(readFileSync(join(root, "contracts/l3/world-native/schema/schema.json"), "utf8")) as {
    models: { identity: string; keys: { name: string }[] }[];
  };
  const gameModels = new Set(
    schema.models.filter((model) => model.keys[0]?.name === "game_id").map((model) => BigInt(model.identity)),
  );
  const window = [...input.blocks].filter(
    ([number]) => number >= CHECKPOINT_BLOCK && number <= CHECKPOINT_BLOCK + LOAD_HEADS,
  );
  return copiedBlocks(new Map(window), games, gameModels);
}

async function loadRun(input: LoadInput, scenario: Scenario, name: string, payload: Buffer) {
  const games = gameIds(scenario.games);
  const sourceRules = input.facts.rules.get(SOURCE_GAME.toString())!;
  const rules = new Map(games.map((game) => [game.toString(), sourceRules]));
  const fake = await startLoadNode(loadBlocks(input, games), input.chain, CHECKPOINT_BLOCK, rules);
  const stopFake = own(() => fake.stop());
  const databaseUrl = await input.postgres.database(`herald_load_${name}`);
  await seedCheckpoint(databaseUrl, input.chain, input.world, payload, CHECKPOINT_BLOCK, manifestPath);
  const herald = startHerald(`load-${name}`, { rpcUrl: fake.url, manifestPath, databaseUrl });
  const players = input.facts.players.get(SOURCE_GAME.toString()) ?? [];
  const sites = (input.facts.sites.get(SOURCE_GAME.toString()) ?? []).map((site) => BigInt(site).toString());
  try {
    const readyMs = await herald.untilConfirmed(CHECKPOINT_BLOCK);
    const stalled = measurePressure();
    const cpuBefore = cpuSeconds(herald.pid) ?? 0;
    const clients = openClients(
      clientUrls(herald.base, games, players, scenario.clients),
      CHECKPOINT_BLOCK + 1,
      scenario.connectsPerSecond,
    );
    const connectMs = await clients.untilSnapshotted();
    const routes = readRoutes(herald.base, games, players, sites);
    const pushed = await advanceHeads(CHECKPOINT_BLOCK + 1, (block) => fake.setHead(block));
    await clients.untilHeard(CHECKPOINT_BLOCK + LOAD_HEADS);
    const read = await routes.stop();
    const heads = headLatencies(await clients.reports(), pushed);
    const pressure = stalled();
    const cpu = Number(((cpuSeconds(herald.pid) ?? Infinity) - cpuBefore).toFixed(1));
    const rss = { peakMiB: herald.peak(), endMiB: rssMiB(herald.pid, "VmRSS") };
    await clients.close();
    return {
      scenario: scenario.name,
      timings: scenario.timings,
      appetite: scenario.appetite,
      readyMs,
      connectMs,
      heads,
      routes: Object.fromEntries(Object.entries(read.latencies).map(([route, values]) => [route, quantiles(values)])),
      failures: read.failures,
      rss,
      cpu,
      pressure,
    };
  } finally {
    await herald.stop("SIGKILL");
    await stopFake();
  }
}

async function loadPhase(input: LoadInput): Promise<LoadJudgement> {
  const judged: LoadJudgement = { differences: [], repeated: [], unjudged: [] };
  for (const [index, scenario] of SCENARIOS.entries()) {
    const payload = await copiedCheckpoint(input.checkpoint, gameIds(scenario.games));
    const { differences, repeated, unjudged } = await judgeScenario(scenario.name, async (attempt) => {
      const run = await loadRun(input, scenario, `${index}_${attempt}`, payload);
      reportLoad(run, attempt);
      return {
        faults: loadFaults(run),
        slow: overBudget(run.timings, measuredTimings(run)),
        busy: isBusy(run.pressure),
        waited: pressureText(run.pressure),
      };
    });
    judged.differences.push(...differences);
    judged.repeated.push(...repeated);
    judged.unjudged.push(...unjudged);
  }
  return judged;
}

type LoadResult = Awaited<ReturnType<typeof loadRun>>;

function measuredTimings(run: LoadResult) {
  return {
    headP50Ms: run.heads.all.p50,
    headP999Ms: run.heads.all.p999,
    snapshotP99Ms: run.heads.snapshot.p99,
    routeP99Ms: Math.max(...Object.values(run.routes).map((route) => route.p99)),
  };
}

function loadFaults(run: LoadResult): string[] {
  return [
    ...(run.heads.missing > 0 ? [`${run.heads.missing} heads never reached a client`] : []),
    ...(run.heads.closed > 0 ? [`${run.heads.closed} clients closed`] : []),
    ...run.failures.slice(0, 5),
    ...overBudget(run.appetite, { peakMiB: run.rss.peakMiB ?? Infinity, cpuSeconds: run.cpu }),
  ];
}

function reportLoad(run: LoadResult, attempt: number) {
  const { heads, routes, rss, cpu, pressure } = run;
  const spread = (q: ReturnType<typeof quantiles>) => `p50 ${q.p50} p99 ${q.p99} p99.9 ${q.p999} max ${q.max} ms`;
  console.log(
    `load ${run.scenario}, run ${attempt}: ready ${run.readyMs} ms, ${heads.clients} clients snapshotted in ${run.connectMs} ms (${spread(heads.snapshot)}); ` +
      `head to client over ${heads.all.count}: ${spread(heads.all)} (scope changed for ${heads.changed}: ${spread(heads.changedClients)}), ` +
      `${heads.missing} missed, longest first publish ${heads.longestFirstPublishMs} ms; ` +
      `snapshot route ${spread(routes.snapshot!)}; site route ${spread(routes.site!)}; ` +
      `rss peak ${rss.peakMiB} MiB end ${rss.endMiB} MiB; Herald ran ${cpu} CPU s; harness lag ${heads.harnessLagMs} ms; ` +
      `machine stalled, some or all tasks: ${pressureText(pressure)}; ` +
      `snapshot KiB p50 ${heads.snapshotKiB.p50} max ${heads.snapshotKiB.max}, streamed after snapshots ${heads.streamedMiB} MiB; slowest heads ` +
      heads.slowest.map((head) => `#${head.head} first ${head.first} p50 ${head.p50} max ${head.max}`).join(", "),
  );
  writeFileSync(join(out, `load-${run.scenario.replaceAll(/\W+/g, "-")}-${attempt}.json`), JSON.stringify(run) + "\n");
}

async function judgeLoad(postgres: Postgres): Promise<LoadJudgement> {
  const { chain, world, blocks } = readRecordings();
  const checkpoint = readCheckpoint(readFileSync(join(data, "fold.json.gz")));
  return await loadPhase({ chain, world, checkpoint, blocks, facts: readFacts(checkpoint), postgres });
}

async function main() {
  let load: LoadJudgement;
  try {
    load = await judgeLoad(await startPostgres());
  } finally {
    await releaseOwned();
  }
  const busyInARow = countBusyChecks(heraldSource(), load.unjudged.length > 0);
  for (const difference of load.differences) console.log(difference);
  for (const line of [...load.repeated, ...load.unjudged, ...repeatedlyBusy(busyInARow)])
    console.log(`herald-rs load: ${line}`);
  console.log(
    `herald-rs load: ${load.differences.length} differences; the harness peaked at ${rssMiB(process.pid, "VmHWM")} MiB`,
  );
  process.exitCode = checkExitCode(load.differences, load.unjudged);
  if (process.exitCode === 0) recordLoadPassed(command(["git", "-C", root, "rev-parse", "HEAD^{tree}"]));
}

await main();

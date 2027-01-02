import { deepStrictEqual, ok, strictEqual } from "node:assert";
import { renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { CairoOption, CairoOptionVariant, shortString } from "starknet";
import {
  checkpointOf,
  gameRegistryEvent,
  rowEvent,
  schema,
  structureValue,
} from "../../../contracts/l3/world-native/codec/fixtures";
import { RELEASE_DEFINITIONS } from "../../../contracts/l3/world-native/codec/release-definition";
import { nativeRowKey } from "../../../contracts/l3/world-native/codec/row-key";
import { nativeIdentifiers } from "../../../contracts/l3/world-native/schema/client.gen";
import { NATIVE_RELEASES } from "../../../deploy/release/native-release";
import { releaseLine } from "../../../packages/core/src/test-support/releases";
import { aspects } from "../../../packages/types/src/constants/aspects";
import { RACE_POOL_LORDS } from "../../../packages/types/src/constants/race-rewards";
import { seasonGameName } from "../../../packages/types/src/constants/seasons";
import { DASHBOARD_CONFIG, loadDashboardData, loadDirectory } from "../../game-docs/docs/utils/dashboard-data";
import { PUBLIC_ROUTES } from "../../game-docs/docs/utils/public-data";
import { readDeepAlerts } from "../../realms/server/deep-site-watch";
import {
  ARMIES_TICK_SECONDS,
  GAME_ID,
  PLAYER_ACCOUNT,
  RELEASE,
  siteGuardTroops,
  siteSnapshot,
  snapshot,
} from "../../realms/server/fixtures/shard-world";
import { memoryFinalFacts } from "../../value-relay/src/final-facts";
import { settleEndedGames } from "../../value-relay/src/game-end";
import { owedRace, readRaceHoldings } from "../../value-relay/src/race-facts";
import { settleFinishedRaces, type RaceSettlement } from "../../value-relay/src/race-rewards";
import { runShardJobs } from "../../value-relay/src/shard-jobs";
import { startFakeMadara } from "./fake-madara";
import { out, own, releaseOwned, root, seedCheckpoint, startHerald, startPostgres, type Postgres } from "./processes";
import { CHAIN_ID, CHAIN_WORLD, chainBlock, chainDocument } from "./release-rules";

const season = { start: 1_800_000_000, end: 1_800_000_000 + 4 * 14_400 };
const GLORY = 10n ** 9n;
const racer = { home: 7, owner: 0x77n, glory: 500n * GLORY, spent: 499n * GLORY };
const world = { structures: 127_065, aspectHomes: 3_108, racers: 303 };
const SEASON_ONE_RELEASE = 50;
const raisedOnTheFirstDay = [
  { aspect: 1, active: 3 },
  { aspect: 2, active: 4 },
];
const RAISED = 7;

function seasonLaunch(settled: boolean, release: number) {
  const { rules } = RELEASE_DEFINITIONS.get(release)! as { rules: { biome_climate_config: unknown } };
  return [
    gameRegistryEvent({
      name: shortString.encodeShortString(seasonGameName(season.start)),
      start_settling_at: String(season.start),
      start_main_at: String(season.start),
      scheduled_end_at: String(season.end),
      end_at: String(season.end),
      settled,
    }),
    rowEvent("GameOverrides", ["1"], {
      registration_start: season.start,
      biome_climate: rules.biome_climate_config,
      map: new CairoOption(CairoOptionVariant.None),
      map_center_offset: 0,
    }),
    rowEvent("GameRelease", ["1"], { release_id: release, created_release_id: release }),
  ];
}

const structure = (home: number, owner: bigint) =>
  rowEvent("Structure", ["1", String(home)], { ...structureValue, owner });

const homeOf = (home: number, owner: bigint, aspect: number) => [
  rowEvent("HomeAspect", ["1", String(home)], { aspect }),
  structure(home, owner),
];

const raceMember = (home: number) =>
  rowEvent("RaceMember", ["1", String(home)], { glory: racer.glory, contribution: 0n });

function finishedRace() {
  const homes = Array.from({ length: world.aspectHomes - 1 }, (_, index) => racer.home + 1 + index);
  const plain = structure(0, 0x99n);
  const plainStructures = Array.from({ length: world.structures - world.aspectHomes }, (_, index) => ({
    ...plain,
    data: [plain.data[0]!, "1", String(1_000_000 + index), ...plain.data.slice(3)],
  }));
  return [
    ...aspects.map(({ id }) => rowEvent("AspectHyperstructure", ["1", String(id)], { height: id === 1 ? 10_000 : 0 })),
    rowEvent("RaceResult", ["1"], {
      winner: new CairoOption(CairoOptionVariant.Some, 1),
      ended_at: BigInt(season.end),
      scheduled_end_at: BigInt(season.end),
    }),
    ...homeOf(racer.home, racer.owner, 1),
    ...homes.flatMap((home, index) => homeOf(home, BigInt(home), aspects[index % aspects.length]!.id)),
    ...[racer.home, ...homes.slice(0, world.racers - 1)].map(raceMember),
    rowEvent("GlorySpent", ["1", String(racer.home)], { spent: racer.spent }),
    ...plainStructures,
  ];
}

const raisedArmies = () =>
  raisedOnTheFirstDay.map(({ aspect, active }) => rowEvent("AspectActivity", ["1", String(aspect), "0"], { active }));

const FIRST = 11;
const REVIEW_WAIT_MS = 60_000;

function seasonBlocks(release: number, race: () => ReturnType<typeof rowEvent>[]) {
  const timeline: [number, ReturnType<typeof rowEvent>[]][] = [
    ...Array.from({ length: FIRST }, (_, number): [number, []] => [season.start - 100 + number, []]),
    [season.start, [...seasonLaunch(false, release), ...raisedArmies()]],
    [season.start + 3_600, []],
    [season.end, []],
    [season.end + 1, [...seasonLaunch(true, release), ...race()]],
    [season.end + 2, []],
  ];
  return new Map(timeline.map(([timestamp, events], number) => [number, chainBlock(number, timestamp, events)]));
}

const seasonOneBlocks = () => seasonBlocks(SEASON_ONE_RELEASE, finishedRace);

async function servedCounts(base: string, query: string): Promise<Record<string, number>> {
  const response = await fetch(`${base}/games/1/snapshot?${query}`);
  strictEqual(response.status, 200, `${query} answered ${response.status}`);
  const { models } = (await response.json()) as { models: { model: string; rows: unknown[] }[] };
  return Object.fromEntries(models.map(({ model, rows }) => [model, rows.length]));
}

const servedStatus = async (url: string) => (await fetch(url)).status;

async function untilReviewed(base: string) {
  const started = performance.now();
  while ((await servedStatus(`${base}/games/1/review/snapshot`)) !== 200) {
    if (performance.now() - started > REVIEW_WAIT_MS) throw new Error("Herald never froze a settled game's review");
    await Bun.sleep(100);
  }
}

function tickJobs(heraldUrl: string, rpcUrl: string) {
  const settled: RaceSettlement[] = [];
  const shard = { chainId: CHAIN_ID, rpcUrl, gamesAddress: CHAIN_WORLD, firstRelease: 1 };
  const signer = { accountAddress: "0x20", privateKey: "0x1" };
  const keep = async (settlement: RaceSettlement) => {
    settled.push(settlement);
    return null;
  };
  return {
    settled,
    run: () =>
      runShardJobs(
        {
          "settle ended games": () => settleEndedGames({ ...shard, ...signer }, heraldUrl),
          "pay race rewards": () => settleFinishedRaces(shard, heraldUrl, memoryFinalFacts(), keep),
        },
        [],
      ),
  };
}

const IDENTITY_CHECK = `import sys
sys.path.insert(0, "deploy/athanor/scripts")
import directory, service_requests
service_requests.require_service_url = lambda url: url
directory.wait_for_identity({"chain_id": sys.argv[2], "public_herald_url": sys.argv[1]})`;

function deployerAccepts(heraldUrl: string, chainId: string) {
  const check = Bun.spawnSync(["python3", "-c", IDENTITY_CHECK, heraldUrl, chainId], { cwd: root, stderr: "pipe" });
  return check.exitCode === 0 ? "accepted" : check.stderr.toString().trim().split("\n").at(-1);
}

const coreHost = "core.test";

async function bothGames(postgres: Postgres) {
  const document = chainDocument();
  const manifestPath = join(out, "both-worlds.json");
  writeFileSync(manifestPath, JSON.stringify(document));
  const zkube = "0x200";
  const first = document.native.deploymentBlock;
  const profile = (next: number) => ({
    from_address: zkube,
    keys: [
      schema.games.events.find((event) => event.name === "RowSet")!.prefix.at(-1)!,
      "1",
      shortString.encodeShortString("PlayerProfile"),
    ],
    data: ["1", "10", "7", String(next), "0", "0", "0", "0", "0", "0"],
  });
  const blocks = new Map(
    Array.from({ length: first + 2 }, (_, number) => {
      const events = number < first ? [] : [...seasonLaunch(false, SEASON_ONE_RELEASE), profile(number - first + 1)];
      return [number, chainBlock(number, season.start + number, events)] as const;
    }),
  );
  const fake = startFakeMadara({ blocks, chainId: CHAIN_ID, head: first });
  const stop = own(() => fake.stop());
  const databaseUrl = await postgres.database("herald_both");
  const herald = startHerald("both", { rpcUrl: fake.url, manifestPath, databaseUrl }, undefined, {
    address: CHAIN_WORLD,
    coreHost,
    zkube,
  });
  try {
    await herald.untilConfirmed(first);
    type Profiles = { block: number; models: { PlayerProfile: [[string, { next_run_id: string }]] } };
    const get = async <T>(path: string, host = "frontier.test"): Promise<T> => {
      const response = await fetch(herald.base + path, { headers: { host } });
      strictEqual(response.status, 200, path);
      return (await response.json()) as T;
    };
    const manifest = await get<{ games: { frontier: { address: string }; zkube: { address: string } } }>(
      "/v1/manifest",
    );
    deepStrictEqual(await get("/manifest", coreHost), manifest);
    strictEqual(manifest.games.frontier.address, CHAIN_WORLD);
    strictEqual(manifest.games.zkube.address, zkube);
    strictEqual(
      (await get<{ models: [{ rows: [{ value: { game_id: string } }] }] }>("/games/1/snapshot?models=GameRegistry"))
        .models[0].rows[0].value.game_id,
      "0x1",
    );
    const snapshot = await get<Profiles>("/v1/games/zkube/snapshot");
    deepStrictEqual(await get("/games/zkube/snapshot", coreHost), snapshot);
    strictEqual(snapshot.block, first);
    strictEqual(snapshot.models.PlayerProfile[0][1].next_run_id, "0x1");
    const socket = new WebSocket(
      herald.base.replace("http:", "ws:") + "/v1/stream?slug=zkube&model=PlayerProfile&gameId=0",
    );
    try {
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("Missing PlayerProfile update")), 10000);
        socket.onclose = () => {
          clearTimeout(timeout);
          reject(new Error("PlayerProfile closed"));
        };
        socket.onmessage = ({ data }) => {
          try {
            const frame = JSON.parse(String(data));
            if (frame.snapshot) {
              deepStrictEqual(frame, { sequence: 0, snapshot: true, rows: snapshot.models.PlayerProfile });
              fake.setHead(first + 1);
            } else {
              deepStrictEqual(frame, {
                sequence: 1,
                snapshot: false,
                rows: [["0xa", { ...snapshot.models.PlayerProfile[0][1], next_run_id: "0x2" }]],
              });
              clearTimeout(timeout);
              resolve();
            }
          } catch (error) {
            clearTimeout(timeout);
            reject(error);
          }
        };
      });
    } finally {
      socket.close();
    }
    await herald.untilConfirmed(first + 1);
    strictEqual(
      (await get<Profiles>("/v1/games/zkube/snapshot?confirmed=true")).models.PlayerProfile[0][1].next_run_id,
      "0x2",
    );
    console.log("readers: Frontier and zKube share a listener and advance through the same receipt");
  } finally {
    await herald.stop("SIGTERM");
    stop();
  }
}

async function deployerReads(postgres: Postgres) {
  const document = chainDocument();
  const chainId = shortString.decodeShortString(CHAIN_ID);
  const manifestPath = join(out, "published-world.json");
  writeFileSync(manifestPath, JSON.stringify({ shard: document.shard }));
  const fake = startFakeMadara({ blocks: seasonOneBlocks(), chainId: CHAIN_ID, head: FIRST });
  own(() => fake.stop());
  const databaseUrl = await postgres.database("herald_deployment");
  const herald = startHerald("deployment", { rpcUrl: fake.url, manifestPath, databaseUrl }, undefined, {
    address: CHAIN_WORLD,
    coreHost,
  });
  strictEqual(deployerAccepts(herald.base, chainId), "accepted");
  strictEqual(deployerAccepts(herald.base, "OTHER"), "RuntimeError: Herald serves a different shard identity");
  strictEqual(await servedStatus(`${herald.base}/games`), 503);
  const pending = await fetch(`${herald.base}/manifest`, { headers: { host: `${coreHost.toUpperCase()}:8081` } });
  strictEqual(pending.status, 503);
  deepStrictEqual(await pending.json(), { status: "pending_deployment" });

  writeFileSync(`${manifestPath}.tmp`, JSON.stringify(document));
  renameSync(`${manifestPath}.tmp`, manifestPath);
  await herald.untilConfirmed(FIRST);
  strictEqual(deployerAccepts(herald.base, chainId), "accepted");
  const { releases } = (await (await fetch(`${herald.base}/manifest`)).json()) as { releases: unknown };
  deepStrictEqual(releases, document.native.releases);
  console.log("readers: the deployer accepts Herald's identity before its world is published and after");
  await herald.stop("SIGTERM");
}

async function valueRelayReads(postgres: Postgres) {
  const manifestPath = join(out, "season-one-world.json");
  writeFileSync(manifestPath, JSON.stringify(chainDocument()));
  const fake = startFakeMadara({ blocks: seasonOneBlocks(), chainId: CHAIN_ID, head: FIRST + 1 });
  own(() => fake.stop());
  const databaseUrl = await postgres.database("herald_season_one");
  const herald = startHerald("season-one", { rpcUrl: fake.url, manifestPath, databaseUrl });
  const jobs = tickJobs(herald.base, fake.url);

  await herald.untilConfirmed(FIRST + 1);
  deepStrictEqual(await servedCounts(herald.base, "models=RaceRules,RaceGoal,ChestRules"), {
    RaceRules: 1,
    RaceGoal: 0,
    ChestRules: 0,
  });
  deepStrictEqual(await jobs.run(), []);
  console.log("readers: a live Season 1 game gives neither shard job a failure nor work");
  await assertDashboardCountsRaisedArmies(herald.base, "running");

  fake.setHead(FIRST + 2);
  await herald.untilConfirmed(FIRST + 2);
  const ended = (await jobs.run()).map(({ job, game }) => ({ job, game }));
  deepStrictEqual(ended, [{ job: "settle ended games", game: 1 }]);
  strictEqual(jobs.settled.length, 0);
  console.log("readers: an ended game is sent for settlement, which this node refuses, and no race is paid");

  fake.setHead(FIRST + 3);
  await herald.untilConfirmed(FIRST + 3);
  await untilReviewed(herald.base);
  fake.setHead(FIRST + 4);
  await herald.untilConfirmed(FIRST + 4);
  strictEqual(await servedStatus(`${herald.base}/games/1/snapshot?models=ExplorerTroops`), 409);
  strictEqual(await servedStatus(`${herald.base}/games/1/snapshot?models=Structure`), 413);
  deepStrictEqual(await servedCounts(herald.base, "models=Structure,RaceMember,GlorySpent&aspect_members"), {
    RaceMember: world.racers,
    GlorySpent: 1,
    Structure: world.aspectHomes,
  });
  await assertSeasonOneResult(herald.base);
  strictEqual(await servedStatus(`${herald.base}/games/1/snapshot?models=AspectActivity`), 409);
  await assertDashboardCountsRaisedArmies(herald.base, "finished");
  deepStrictEqual(await jobs.run(), []);
  strictEqual(jobs.settled.length, 1);
  assertPaidRacers(jobs.settled[0]!);
  console.log(
    `readers: a settled game's race is shared by the Glory ${world.racers} homes still hold out of ${world.structures} structures, read by the ${world.aspectHomes} homes of an Aspect alone`,
  );
  await assertDocumentedRoutes(herald.base);
  await herald.stop("SIGTERM");
}

async function assertDashboardCountsRaisedArmies(base: string, game: "running" | "finished") {
  const fromHerald = async (url: string, init?: RequestInit) =>
    url.startsWith(DASHBOARD_CONFIG.heraldUrl)
      ? fetch(url.replace(DASHBOARD_CONFIG.heraldUrl, base), init)
      : new Response(null, { status: 404 });
  const { games, confirmed_block } = await loadDirectory(fromHerald);
  const { activeToday, totalArmies, welcomePacksClaimed } = await loadDashboardData(
    games[0]!,
    confirmed_block,
    fromHerald,
  );
  strictEqual(activeToday, RAISED);
  strictEqual(totalArmies === null, game === "finished");
  strictEqual(welcomePacksClaimed === null, game === "finished");
  console.log(`readers: the dashboard counts the ${RAISED} armies raised on the last day of a ${game} game`);
}

async function assertSeasonOneResult(base: string) {
  const { games } = (await (await fetch(`${base}/games`)).json()) as {
    games: { status: string; aspect_race: { finish_height: number; heights: unknown; winner: number } }[];
  };
  const results = games.map(({ status, aspect_race: { finish_height, heights, winner } }) => ({
    status,
    finish_height,
    heights,
    winner,
  }));
  deepStrictEqual(results, [
    { status: "Settled", finish_height: 10_000, heights: { 1: 10_000, 2: 0, 3: 0, 4: 0 }, winner: 1 },
  ]);
  console.log("readers: a settled Season 1 game still names its winner, its heights and its goal");
}

function assertPaidRacers({ chainId, gameId, holdings }: RaceSettlement) {
  deepStrictEqual({ chainId, gameId }, { chainId: CHAIN_ID, gameId: 1 });
  const [{ name, holdings: holding }] = holdings.pools as [RaceSettlement["holdings"]["pools"][number]];
  strictEqual(name, "funded");
  strictEqual(holding.length, world.racers);
  strictEqual(holding.find(({ home }) => home === BigInt(racer.home))?.held, racer.glory - racer.spent);
  strictEqual(holdings.owners.get(BigInt(racer.home)), racer.owner);
  for (const { home } of holding) if (home !== BigInt(racer.home)) strictEqual(holdings.owners.get(home), home);
}

function threePoolRace(winner: CairoOption<number>) {
  const { SLAYER, CHAMPION } = nativeIdentifiers.achievement;
  const home = (id: number, aspect: number, glory: bigint, progress: bigint, achievement: number) => [
    ...homeOf(id, BigInt(id), aspect),
    rowEvent("RaceMember", ["1", String(id)], { glory: glory * GLORY, contribution: progress * GLORY }),
    rowEvent("Achievement", ["1", String(id), String(achievement)], { count: 1n }),
  ];
  return [
    rowEvent("RaceResult", ["1"], {
      winner,
      ended_at: BigInt(season.end),
      scheduled_end_at: BigInt(season.end),
    }),
    ...home(7, 1, 300n, 60n, SLAYER),
    ...home(8, 2, 100n, 40n, SLAYER),
    ...home(9, 2, 10_000n, 0n, CHAMPION),
  ];
}

async function threePoolReads(postgres: Postgres) {
  const { glory, progress, winnersBonus } = RACE_POOL_LORDS;
  const played = { 7: (glory * 3n) / 4n + (progress * 6n) / 10n, 8: glory / 4n + (progress * 4n) / 10n };
  const races = [
    {
      name: "won",
      winner: new CairoOption(CairoOptionVariant.Some, 2),
      owed: { ...played, 8: played[8] + winnersBonus },
    },
    { name: "mist", winner: new CairoOption<number>(CairoOptionVariant.None), owed: played },
  ];
  for (const { name, winner, owed } of races) {
    const manifestPath = join(out, `three-pools-${name}.json`);
    writeFileSync(manifestPath, JSON.stringify(chainDocument()));
    const blocks = seasonBlocks(NATIVE_RELEASES.frontier.release, () => threePoolRace(winner));
    const fake = startFakeMadara({ blocks, chainId: CHAIN_ID, head: FIRST + 2 });
    own(() => fake.stop());
    const databaseUrl = await postgres.database(`herald_three_pools_${name}`);
    const herald = startHerald(`three-pools-${name}`, { rpcUrl: fake.url, manifestPath, databaseUrl });
    await herald.untilConfirmed(FIRST + 2);
    fake.setHead(FIRST + 3);
    await herald.untilConfirmed(FIRST + 3);
    await untilReviewed(herald.base);
    fake.setHead(FIRST + 4);
    await herald.untilConfirmed(FIRST + 4);
    const shard = { chainId: CHAIN_ID, rpcUrl: fake.url, gamesAddress: CHAIN_WORLD, firstRelease: 1 };
    const { rewards } = owedRace((await readRaceHoldings(shard, herald.base, 1))!, 0n);
    deepStrictEqual(Object.fromEntries(rewards.map(({ home, amount }) => [String(home), amount])), owed);
    await herald.stop("SIGTERM");
  }
  console.log("readers: a settled Season 2 race owes its three pools, and no winners' bonus when the Mist wins");
}

const UNDOCUMENTED_ROUTES = [
  "/games/:id/gift-seals",
  "/games/:id/leaderboard",
  "/history/story-events",
  "/schemas/:schema",
];

async function assertDocumentedRoutes(base: string) {
  const { routes } = (await (await fetch(`${base}/nowhere`)).json()) as { routes: string[] };
  const documented = PUBLIC_ROUTES.filter((route) => route.base === "herald").map(({ path }) => path);
  deepStrictEqual([...documented, ...UNDOCUMENTED_ROUTES].sort(), routes.sort());
  for (const path of documented) {
    const controller = new AbortController();
    const { status } = await fetch(base + path.replace(/:[a-z_]+/g, "1"), { signal: controller.signal });
    controller.abort();
    ok(status < 500, `${path} answered ${status}`);
  }
  console.log(
    `readers: the documentation names the ${documented.length} public routes Herald serves and no other, and each answers`,
  );
}

const storedScalar = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(storedScalar);
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([name, member]) => [name, storedScalar(member)]));
  const isInteger = typeof value === "number" || (typeof value === "string" && /^\d+$/.test(value));
  return isInteger ? `0x${BigInt(value as string).toString(16)}` : value;
};

function heldMine(now: number) {
  const lastTick = Math.floor(now / ARMIES_TICK_SECONDS);
  const guarded = { troops: siteGuardTroops(1), aspect: 2, lore: true, lastTick };
  const facts = siteSnapshot(snapshot(null, null, null, [PLAYER_ACCOUNT], null), guarded, now);
  const checkpoint = checkpointOf([]);
  for (const stored of checkpoint.models) {
    const { keys, members } = schema.models.find(({ name }) => name === stored.model)!;
    const picked = (value: Record<string, unknown>, fields: { name: string }[]) =>
      Object.fromEntries(
        fields.filter(({ name }) => name in value).map(({ name }) => [name, storedScalar(value[name])]),
      );
    stored.rows = (facts.models.find(({ model }) => model === stored.model)?.rows ?? []).map(({ value }) => ({
      entity_id: nativeRowKey(keys.map(({ name }) => String(Number(value[name])))),
      key: picked(value, keys),
      value: picked(value, members),
    }));
  }
  return checkpoint;
}

async function deepAlertReads(postgres: Postgres) {
  const now = Math.floor(Date.now() / 1000);
  const block = 10;
  const blocks = new Map(
    [block, block + 1, block + 2].map((number) => [
      number,
      chainBlock(
        number,
        now,
        number === block + 2 ? [rowEvent("GarrisonSlot", [String(GAME_ID), "999", "0"], { home: 8 })] : [],
      ),
    ]),
  );
  const manifestPath = join(out, "deep-world.json");
  writeFileSync(manifestPath, JSON.stringify(chainDocument()));
  const fake = startFakeMadara({ blocks, chainId: CHAIN_ID, head: block + 1 });
  own(() => fake.stop());
  const databaseUrl = await postgres.database("herald_deep");
  await seedCheckpoint(
    databaseUrl,
    CHAIN_ID,
    CHAIN_WORLD,
    gzipSync(JSON.stringify(heldMine(now))),
    block,
    manifestPath,
  );
  const herald = startHerald("deep", { rpcUrl: fake.url, manifestPath, databaseUrl });
  await herald.untilConfirmed(block + 1);

  const rows = async (model: string, scope = "") => {
    const url = `${herald.base}/games/${GAME_ID}/snapshot?models=${model}&actor=${PLAYER_ACCOUNT}${scope}`;
    const { models } = (await (await fetch(url)).json()) as {
      models: { rows: { value: Record<string, string> }[] }[];
    };
    return models[0]!.rows.map(({ value }) => value);
  };
  const guardedSites = (await rows("Guard")).filter(({ slot }) => Number(slot) === 0);
  deepStrictEqual(
    guardedSites.map(({ structure_id }) => Number(structure_id)),
    (await rows("DeepSite")).map(({ entity_id }) => Number(entity_id)),
  );
  const ownArmies = async (scope = "") => (await rows("ExplorerTroops", scope)).map((army) => Number(army.explorer_id));
  deepStrictEqual(await ownArmies(`&owner=${PLAYER_ACCOUNT}`), [7]);

  const [heldSite] = await rows("GarrisonSlot");
  const player = { gameId: GAME_ID, actor: PLAYER_ACCOUNT, owner: "player" };
  const watches = await readDeepAlerts(herald.base, player, now * 1000, releaseLine(schema.identity, [RELEASE]));
  deepStrictEqual(
    watches.map(({ home, siteId, siteName, dueAt, attempts }) => ({ home, siteId, siteName, dueAt, attempts })),
    [
      {
        home: "5",
        siteId: String(Number(heldSite!.structure_id)),
        siteName: "Labor mine",
        dueAt: (Math.floor(now / ARMIES_TICK_SECONDS) + 1) * ARMIES_TICK_SECONDS * 1000,
        attempts: 0,
      },
    ],
  );
  fake.setHead(block + 2);
  await herald.untilConfirmed(block + 2);
  deepStrictEqual(await ownArmies(), [7]);
  console.log(
    "readers: a Deep alert is planned from the player's own snapshot, rival guards and own research included",
  );
  await herald.stop("SIGTERM");
}

try {
  const postgres = await startPostgres();
  await bothGames(postgres);
  await deployerReads(postgres);
  await valueRelayReads(postgres);
  await threePoolReads(postgres);
  await deepAlertReads(postgres);
} finally {
  await releaseOwned();
}

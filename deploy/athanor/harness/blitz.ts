import { setTimeout as sleep } from "node:timers/promises";
import path from "node:path";
import {
  createGameActions,
  deviceKeyOf,
  DeviceSigner,
  divideByPrecision,
  getBlockTimestamp,
  joinBotAccount,
  type OperatorIdentity,
} from "@bibliothecadao/eternum";
import {
  configureGameplayAccountSubmits,
  openShard,
  safeInteger,
  type Shard,
} from "@bibliothecadao/eternum/game-client";
import { buildingName, StructureType, VICTORY_POINTS_MULTIPLIER } from "@bibliothecadao/types";
import { Account } from "starknet";
import bindings from "../../../contracts/l3/world-native/schema/bindings.json";
import { assertChainId } from "../../../packages/chain/chain-guard.js";
import { playerRejectionReason } from "./action-receipt";
import { BLITZ_BOTS, blitzBotCredentials, createCampaigns, type BlitzBot } from "./blitz-bots";
import { blitzOrders, ownArmies, ownedSites, type BlitzOrder, type BlitzPlayer } from "./blitz-orders";
import { trackTransaction } from "./driver";
import { connectActorClients, connectHarnessGameClient, actorKey } from "./game-client";
import { createHarnessGame, type HarnessGame } from "./harness-game";
import { HarnessProvider } from "./provider";
import { HARNESS_OUTPUT_DIRECTORY } from "./report";
import { sendPreparedReport } from "./terminal-report";

interface BlitzRunOptions {
  heraldUrl: string;
  identity: OperatorIdentity;
  gameId?: number;
  stopped: AbortSignal;
}

interface OrderRecord {
  second: number;
  bot: string;
  order: string;
  result: string;
  refused: boolean;
}

interface Seat extends BlitzPlayer {
  index: number;
  isBusy: boolean;
  isOut: boolean;
  refusedUntil: Map<string, number>;
}

interface Match {
  game: HarnessGame;
  provider: HarnessProvider;
  seats: Seat[];
  records: OrderRecord[];
  sent: number;
}

const PAUSE_BETWEEN_TURNS_MS = 1_000;
const REFUSED_ORDER_REST_SECONDS = 60;
const STANDINGS_EVERY_SECONDS = 300;
const CLOCK_GRACE_SECONDS = 60;
const CONNECTIONS_AT_ONCE = 3;

export async function runBlitz(options: BlitzRunOptions): Promise<void> {
  const shard = await openShard(options.heraldUrl, bindings.schemaIdentity);
  const provider = new HarnessProvider(shard.rpcUrl);
  assertChainId(await provider.getChainId(), { shard }, "the Herald manifest's RPC");
  try {
    const accounts = await joinBots(options, shard, provider);
    for (const { bot, account } of accounts) console.log(`${bot.name}  ${account.address}`);
    await (options.gameId === undefined
      ? reportAccounts(accounts)
      : playMatch(options.gameId, shard, provider, accounts));
  } finally {
    provider.dispose();
  }
}

async function joinBots({ identity, stopped }: BlitzRunOptions, shard: Shard, provider: HarnessProvider) {
  const joined: { bot: BlitzBot; account: Account }[] = [];
  for (const bot of BLITZ_BOTS) {
    const { label, privateKey } = blitzBotCredentials(bot.name, identity.operatorToken);
    const device = deviceKeyOf(privateKey);
    const { address } = await joinBotAccount({ provider, shard, label, device, identity });
    const account = new Account({ provider, address, signer: new DeviceSigner(device), cairoVersion: "1" });
    joined.push({ bot, account: configureGameplayAccountSubmits(account, shard, stopped) });
  }
  return joined;
}

const reportAccounts = (accounts: { bot: BlitzBot; account: Account }[]): Promise<void> =>
  sendPreparedReport({
    path: path.join(HARNESS_OUTPUT_DIRECTORY, "blitz-accounts.json"),
    workloadPassed: true,
    report: { accounts: accounts.map(({ bot, account }) => ({ name: bot.name, address: account.address })) },
  });

async function playMatch(
  gameId: number,
  shard: Shard,
  provider: HarnessProvider,
  accounts: { bot: BlitzBot; account: Account }[],
): Promise<void> {
  const clients = await connectActorClients(
    accounts.map(({ account }) => account.address),
    CONNECTIONS_AT_ONCE,
    (actor) => connectHarnessGameClient({ actor, shard, gameId }),
  );
  try {
    const { client, heraldConfirmations } = [...clients.values()][0]!;
    const game = createHarnessGame(client, heraldConfirmations, clients);
    const campaigns = createCampaigns();
    const seats = accounts.map(({ bot, account }, index): Seat => {
      const own = clients.get(actorKey(account.address))!.client;
      const actions = createGameActions(own, { signer: account });
      const player = { bot, account, client: own, actions, campaigns, goals: new Map() };
      return { ...player, index, isBusy: false, isOut: false, refusedUntil: new Map() };
    });
    const match: Match = { game, provider, seats, records: [], sent: 0 };
    await game.waitUntilPlaying();
    const missing = seats.filter((seat) => !holdsRealm(seat)).map(({ bot }) => bot.name);
    for (const name of missing) console.log(`${name} has no realm in game ${gameId}: is it on the match's seat list?`);
    await playUntilTheEnd(match);
    await reportMatch(match, missing);
  } finally {
    for (const { client } of clients.values()) client.dispose();
  }
}

async function playUntilTheEnd(match: Match): Promise<void> {
  const turns = new Set<Promise<void>>();
  let standingsAt = matchSecond(match) + STANDINGS_EVERY_SECONDS;
  for (let index = 0; !isMatchOver(match); index += 1) {
    const seat = match.seats[index % match.seats.length]!;
    if (!seat.isBusy && !seat.isOut) {
      const turn = takeTurn(match, seat).finally(() => turns.delete(turn));
      turns.add(turn);
    }
    if (matchSecond(match) >= standingsAt) {
      match.seats.forEach((each) => console.log(describeSeat(match, each)));
      standingsAt += STANDINGS_EVERY_SECONDS;
    }
    await sleep(PAUSE_BETWEEN_TURNS_MS * (0.5 + Math.random()));
  }
  await Promise.all(turns);
}

async function takeTurn(match: Match, seat: Seat): Promise<void> {
  seat.isBusy = true;
  try {
    if (!holdsRealm(seat)) return leaveMatch(match, seat);
    const order = nextOrder(seat);
    if (order) await giveOrder(match, seat, order);
  } catch (error) {
    record(match, seat, "turn", `failed: ${messageOf(error)}`, true);
  } finally {
    seat.isBusy = false;
  }
}

function leaveMatch(match: Match, seat: Seat): void {
  seat.isOut = true;
  seat.campaigns.record(seat.bot.name, []);
  record(match, seat, "turn", "holds no realm and is out", false);
}

function nextOrder(seat: Seat): BlitzOrder | undefined {
  const now = getBlockTimestamp().currentBlockTimestamp;
  for (const order of blitzOrders(seat)) if ((seat.refusedUntil.get(keyOf(order)) ?? 0) <= now) return order;
  return undefined;
}

const keyOf = ({ kind, by }: BlitzOrder): string => `${kind}:${by}`;

async function giveOrder(match: Match, seat: Seat, order: BlitzOrder): Promise<void> {
  const sent = await trackTransaction({
    actionIndex: match.sent++,
    botId: seat.index,
    gameId: match.game.gameId,
    kind: order.kind,
    provider: match.provider,
    send: () => match.game.submit(seat.account, order.send),
    stage: "workload",
  });
  const isRefused = sent.outcome !== "completed";
  if (isRefused)
    seat.refusedUntil.set(keyOf(order), getBlockTimestamp().currentBlockTimestamp + REFUSED_ORDER_REST_SECONDS);
  const error = sent.error?.split("\n")[0] ?? "";
  const reason = playerRejectionReason(error) ?? `${sent.outcome}: ${error}`;
  const result = isRefused ? `refused: ${reason}` : (order.aftermath?.() ?? "done");
  record(match, seat, `${order.by} ${order.kind}: ${order.target}`, result, isRefused);
}

function record(match: Match, seat: Seat, order: string, result: string, refused: boolean): void {
  const entry = { second: matchSecond(match), bot: seat.bot.name, order, result, refused };
  match.records.push(entry);
  console.log(`${clock(entry.second)}  ${entry.bot}  ${order} -> ${result}`);
}

const registryOf = ({ seats, game }: Match) =>
  seats[0]!.client.setup.store.require("GameRegistry", { game_id: game.gameId });

const matchSecond = (match: Match): number =>
  getBlockTimestamp().currentBlockTimestamp - Number(registryOf(match).start_main_at);

function isMatchOver(match: Match): boolean {
  const end = Number(registryOf(match).end_at);
  return getBlockTimestamp().currentBlockTimestamp >= end || Date.now() / 1_000 >= end + CLOCK_GRACE_SECONDS;
}

const holdsRealm = (seat: Seat): boolean => realmsOf(seat).length > 0;
const realmsOf = (seat: Seat) => ownedSites(seat).filter(({ base }) => base.category === StructureType.Realm);

function standingOf(seat: Seat) {
  const { client, account, bot } = seat;
  const sites = ownedSites(seat);
  const buildings: Record<string, number> = {};
  for (const realm of realmsOf(seat))
    for (const { category } of client.views.buildings(safeInteger(realm.entity_id))) {
      const name = buildingName(category, false);
      buildings[name] = (buildings[name] ?? 0) + 1;
    }
  const points = client.setup.store.get("BlitzPoints", { game_id: client.gameId, player: BigInt(account.address) });
  return {
    bot: bot.name,
    address: account.address,
    castleLevels: realmsOf(seat).map(({ base }) => base.level),
    buildings,
    armies: ownArmies(seat).map(
      ({ troops }) => `${divideByPrecision(Number(troops.count))} ${troops.category} ${troops.tier}`,
    ),
    hyperstructures: sites
      .filter(({ base }) => base.category === StructureType.Hyperstructure)
      .map(({ entity_id }) => safeInteger(entity_id)),
    points: Math.floor(Number(points?.points ?? 0n) / VICTORY_POINTS_MULTIPLIER),
  };
}

function describeSeat(match: Match, seat: Seat): string {
  const { bot, castleLevels, buildings, armies, hyperstructures, points } = standingOf(seat);
  const built = Object.entries(buildings).map(([name, count]) => `${count} ${name}`);
  return [
    `${clock(matchSecond(match))}  ${bot} standing`,
    `castle ${castleLevels.join(", ") || "lost"}`,
    `buildings: ${built.join(", ") || "none"}`,
    `armies: ${armies.join(", ") || "none"}`,
    `hyperstructures: ${hyperstructures.join(", ") || "none"}`,
    `points ${points}`,
  ].join(" | ");
}

async function reportMatch(match: Match, missing: string[]): Promise<void> {
  match.seats.forEach((seat) => console.log(describeSeat(match, seat)));
  const battles = match.records.filter(({ order }) => / (attack|strike from the castle): /.test(order));
  await sendPreparedReport({
    path: path.join(HARNESS_OUTPUT_DIRECTORY, `blitz-${match.game.gameId}-${Date.now()}.json`),
    workloadPassed: missing.length === 0,
    report: {
      gameId: match.game.gameId,
      notSeated: missing,
      bots: match.seats.map(standingOf),
      battles: battles.filter(({ refused }) => !refused),
      refused: match.records.filter(({ refused }) => refused),
      orders: match.records,
    },
  });
}

const clock = (second: number): string =>
  `${String(Math.floor(second / 60)).padStart(2, "0")}:${String(second % 60).padStart(2, "0")}`;

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

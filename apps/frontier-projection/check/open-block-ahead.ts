import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readRecording, startFakeMadara, type RecordedBlock } from "./fake-madara";
import { canonical } from "./golden";
import { openPlays, writesTheGame, type OpenPlay } from "./late-play";
import { SOURCE_GAME } from "./load";
import { felt } from "./preconfirmed";
import { data, own, readCheckpoint, seedCheckpoint, startHerald, type Postgres } from "./processes";
import { manifestPath, type OverlaySet } from "./recordings";
import { readFacts } from "./routes";
import { homeRingAnswer, routeSnapshot, StreamClient, streamUrl, unlikeSnapshot, untilSettled } from "./streams";

const BEHIND = 3;
const PLAYS_A_BLOCK = 10_000;
const ARMY = `0x${Buffer.from("ExplorerTroops").toString("hex")}`;

interface Told {
  key: string;
  value: string;
  place: number;
}

const gamePlays = (block: RecordedBlock) => openPlays(block).filter(({ receipt }) => writesTheGame(receipt));

function armiesAfter(plays: OpenPlay[]): Map<string, string> {
  const rows = plays
    .flatMap(({ receipt }) => receipt.events)
    .filter(({ keys }) => keys.length === 4 && felt(keys[3]!) === ARMY);
  return new Map(
    rows.map(({ data }) => {
      const valueAt = 1 + Number(data[0]);
      return [data.slice(1, valueAt).map(felt).join(":"), data.slice(valueAt).map(felt).join(":")];
    }),
  );
}

function changesAnArmyInTwoBlocks(plays: OpenPlay[][]): boolean {
  const values = new Map<string, Set<string>>();
  for (const [army, value] of plays.flatMap((ofBlock) => [...armiesAfter(ofBlock)]))
    values.set(army, (values.get(army) ?? new Set()).add(value));
  return [...values.values()].some((told) => told.size > 1);
}

function lastPlayOfItsPlayer(waiting: OpenPlay[], open: OpenPlay[]): OpenPlay | undefined {
  const player = ({ transaction }: OpenPlay) => felt(String(transaction.sender_address));
  const plays = [...waiting, ...open];
  return waiting.find((play, index) => !plays.slice(index + 1).some((later) => player(later) === player(play)));
}

function busiestBlocksThatChangeAnArmy(blocks: Map<number, RecordedBlock>, after: number) {
  const runs = [...blocks.keys()].flatMap((first) => {
    const later = Array.from({ length: BEHIND }, (_, index) => blocks.get(first + 1 + index));
    if (first <= after + 1 || !blocks.has(first - 1) || later.some((block) => !block)) return [];
    const plays = later.map((block) => gamePlays(block!));
    if (plays.some((ofBlock) => ofBlock.length === 0) || !changesAnArmyInTwoBlocks(plays)) return [];
    const unheard = lastPlayOfItsPlayer(plays.slice(0, -1).flat(), plays.at(-1)!);
    return unheard ? [{ first, plays: plays.flat(), unheard }] : [];
  });
  const [best] = runs.sort((left, right) => right.plays.length - left.plays.length || left.first - right.first);
  if (!best)
    throw new Error(
      `the overlay recording has no ${BEHIND} played blocks in a row that change an army twice and hold a player's last play before the open one`,
    );
  return best;
}

function placesOnTheChain(blocks: Map<number, RecordedBlock>): Map<string, number> {
  return new Map(
    [...blocks].flatMap(([number, { header }]) =>
      header.transactions.map((hash, index) => [felt(hash), number * PLAYS_A_BLOCK + index] as const),
    ),
  );
}

function placeOf(places: Map<string, number>, hash: string): number {
  const place = places.get(felt(hash));
  if (place === undefined) throw new Error(`play ${hash} is told but not in the recording`);
  return place;
}

function rowsTold(messages: StreamClient["messages"], places: Map<string, number>, first: number): Told[] {
  let confirmed = first;
  return messages.flatMap((message) => {
    if (message.type !== "diff") return [];
    if (message.preconfirmed !== true) confirmed = Math.max(confirmed, Number(message.block));
    const place =
      message.preconfirmed === true && typeof message.transaction_hash === "string"
        ? placeOf(places, message.transaction_hash)
        : (confirmed + 1) * PLAYS_A_BLOCK - 1;
    const set = message.set as { model: string; key: string; value: unknown }[];
    const del = message.del as { model: string; key: string }[];
    return [
      ...set.map(({ model, key, value }) => ({ key: `${model}:${key}`, value: canonical(value), place })),
      ...del.map(({ model, key }) => ({ key: `${model}:${key}`, value: "removed", place })),
    ];
  });
}

function rowsGoingBack(told: Told[]): string[] {
  const held = new Map<string, Told>();
  return told.flatMap((row) => {
    const before = held.get(row.key);
    held.set(row.key, row);
    return before && row.place < before.place && row.value !== before.value ? [row.key] : [];
  });
}

function rowsOfSeveralBlocks(told: Told[]): string[] {
  const blocksOf = new Map<string, Set<number>>();
  for (const { key, place } of told)
    blocksOf.set(key, (blocksOf.get(key) ?? new Set()).add(Math.floor(place / PLAYS_A_BLOCK)));
  return [...blocksOf].flatMap(([key, blocks]) => (blocks.size > 1 ? [key] : []));
}

export async function openBlockAheadDifferences(
  set: OverlaySet,
  chain: string,
  world: string,
  postgres: Postgres,
): Promise<string[]> {
  const payload = readFileSync(join(data, set.checkpoint));
  const facts = readFacts(readCheckpoint(payload));
  const blocks = readRecording(set.blocks.map((file) => join(data, file)));
  const places = placesOnTheChain(blocks);
  const { first, plays, unheard } = busiestBlocksThatChangeAnArmy(blocks, set.block);
  const open = first + BEHIND;
  const actors = [...new Set(plays.map(({ transaction }) => felt(String(transaction.sender_address))))];
  const node = startFakeMadara({
    blocks,
    chainId: chain,
    head: first - 1,
    call: (calldata) => homeRingAnswer(facts.rules, calldata),
  });
  const stopNode = own(() => node.stop());
  const name = "herald_open_block_ahead";
  const databaseUrl = await postgres.database(name);
  await seedCheckpoint(databaseUrl, chain, world, payload, set.block, manifestPath);
  const herald = startHerald(name, { rpcUrl: node.url, manifestPath, databaseUrl });
  const players = actors.map(
    (actor) => new StreamClient(streamUrl(herald.base, { game: SOURCE_GAME.toString(), actor })),
  );
  const heard = () => players.reduce((count, { messages }) => count + messages.length, 0);
  const tellPlay = ({ receipt }: (typeof plays)[number]) =>
    node.push({
      method: "starknet_subscriptionNewTransactionReceipts",
      params: { result: { ...receipt, finality_status: "PRE_CONFIRMED" } },
    });
  try {
    await herald.untilConfirmed(first - 1);
    for (const player of players) player.open();
    await untilSettled(heard);
    const from = players.map(({ messages }) => messages.length);
    node.moveHeadUntold(open - 1);
    const timestamp = Number(blocks.get(open)!.header.timestamp);
    node.setPreconfirmed({ block_number: open, timestamp, transactions: openPlays(blocks.get(open)!) });
    node.tellHead(first);
    await herald.untilConfirmed(first);
    await untilSettled(heard);
    for (const play of plays.filter((play) => play !== unheard)) {
      tellPlay(play);
      await Bun.sleep(20);
    }
    await untilSettled(heard);
    for (let head = first + 1; head < open; head++) {
      node.tellHead(head);
      await herald.untilConfirmed(head);
      await untilSettled(heard);
    }
    node.setHead(open);
    await herald.untilConfirmed(open);
    await untilSettled(heard);
    const told = players.map(({ messages }, index) => rowsTold(messages.slice(from[index]), places, first));
    const goingBack = told.flatMap((rows, index) => rowsGoingBack(rows).map((key) => `${actors[index]} ${key}`));
    const changing = new Set(told.flatMap(rowsOfSeveralBlocks));
    const unlike = (
      await Promise.all(
        players.map(async (player, index) =>
          unlikeSnapshot(
            player.state(),
            await routeSnapshot(herald.base, { game: SOURCE_GAME.toString(), actor: actors[index]! }),
          ),
        ),
      )
    ).flat();
    const unheardHash = felt(unheard.receipt.transaction_hash);
    const itsPlayer = players[actors.indexOf(felt(String(unheard.transaction.sender_address)))]!;
    const shown = [...itsPlayer.state().values()].some((value) => value.includes(unheardHash));
    const answered = itsPlayer.messages.some(
      (message) => message.type === "tx" && felt(String(message.hash)) === unheardHash,
    );
    const armies = [...changing].filter((key) => key.startsWith("ExplorerTroops:")).length;
    const ended = players.reduce((count, { closes }) => count + closes.length, 0);
    const differences = [
      ...(ended === 0 ? [] : [`${ended} players' streams were ended`]),
      ...(changing.size > 0 ? [] : ["no row changed in two of the blocks, so this proves nothing"]),
      ...(armies > 0 ? [] : ["no army changed in two of the blocks, so this proves nothing of armies"]),
      ...(goingBack.length === 0
        ? []
        : [`${goingBack.length} rows told older than before, e.g. ${goingBack.slice(0, 3)}`]),
      ...(shown ? [] : [`the unheard play ${unheardHash} is in no row of its player`]),
      ...(answered ? [] : [`the unheard play ${unheardHash} has no answer`]),
      ...(unlike.length === 0 ? [] : [`${unlike.length} rows unlike the snapshot, e.g. ${unlike.slice(0, 3)}`]),
    ].map((difference) => `open block ahead: ${difference}`);
    console.log(
      `open block ${BEHIND} ahead of ${first}: ${players.length} players, ${plays.length} plays, one unheard, ${changing.size} rows changing in several blocks, ${armies} of them armies, ${goingBack.length} told older than before; ${differences.length} differences`,
    );
    return differences;
  } finally {
    for (const player of players) player.kill();
    await herald.stop("SIGKILL");
    stopNode();
  }
}

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readRecording, startFakeMadara, type PreconfirmedBlock, type RecordedBlock } from "./fake-madara";
import { canonical } from "./golden";
import { SOURCE_GAME } from "./load";
import { felt } from "./preconfirmed";
import { data, own, readCheckpoint, seedCheckpoint, startHerald, type Postgres } from "./processes";
import { manifestPath, type OverlaySet } from "./recordings";
import { readFacts, type Facts } from "./routes";
import { homeRingAnswer, StreamClient, streamUrl, untilSettled } from "./streams";

const ORDERS = ["listed", "heard before the read ends", "heard after the read"] as const;
type Order = (typeof ORDERS)[number];
export type OpenPlay = PreconfirmedBlock["transactions"][number];

interface Seen {
  read: number;
  plays: { hash: string; rows: number }[];
  confirmed: boolean;
  rows: Map<string, string>;
  confirmedRows: Map<string, string>;
}

export function openPlays(block: RecordedBlock): OpenPlay[] {
  return block.header.transactions.map((transaction_hash, index) => ({
    transaction: block.transactions?.[index] ?? { transaction_hash, type: "INVOKE" },
    receipt: {
      transaction_hash,
      block_number: block.header.block_number,
      execution_status: "SUCCEEDED",
      events: block.events
        .filter((event) => event.transaction_index === index)
        .map(({ from_address, keys, data }) => ({ from_address, keys, data })),
    },
  }));
}

export const writesTheGame = ({ events }: { events: { keys: string[]; data: string[] }[] }) =>
  events.some(({ keys, data }) => keys.length === 4 && BigInt(data[1] ?? 0) === BigInt(SOURCE_GAME));

function blockWithALatePlay(blocks: Map<number, RecordedBlock>, after: number) {
  for (const [number, block] of [...blocks].sort(([left], [right]) => left - right)) {
    if (number < after + 2 || !blocks.has(number - 1) || !blocks.has(number - 2)) continue;
    const plays = openPlays(block);
    const late = plays.findLastIndex(({ receipt }) => writesTheGame(receipt));
    if (late > 0 && plays.slice(0, late).some(({ receipt }) => writesTheGame(receipt)))
      return { block, plays: plays.slice(0, late + 1) };
  }
  throw new Error("the overlay recording has no block in which two plays write the game");
}

function withoutItsPlaceInTheBlock(rows: Map<string, string>): Map<string, string> {
  return new Map(
    [...rows].map(([key, value]) => {
      if (!key.startsWith("StoryEvent:")) return [key, value];
      const { event_position: position, ...row } = JSON.parse(value) as Record<string, unknown>;
      const { transaction_hash, event_index } = (
        typeof position === "string" ? JSON.parse(position) : position
      ) as Record<string, unknown>;
      return [key, canonical({ ...row, event_position: { transaction_hash, event_index } })];
    }),
  );
}

async function watchLatePlay(
  order: Order,
  input: { set: OverlaySet; chain: string; world: string; postgres: Postgres; payload: Buffer; facts: Facts },
): Promise<Seen> {
  const blocks = readRecording(input.set.blocks.map((file) => join(data, file)));
  const { block, plays } = blockWithALatePlay(blocks, input.set.block);
  const number = block.header.block_number;
  const timestamp = Number(block.header.timestamp);
  const late = plays.at(-1)!;
  const node = startFakeMadara({
    blocks,
    chainId: input.chain,
    head: number - 2,
    call: (calldata) => homeRingAnswer(input.facts.rules, calldata),
  });
  const stopNode = own(() => node.stop());
  const name = `herald_late_play_${ORDERS.indexOf(order)}`;
  const databaseUrl = await input.postgres.database(name);
  await seedCheckpoint(databaseUrl, input.chain, input.world, input.payload, input.set.block, manifestPath);
  const herald = startHerald(name, { rpcUrl: node.url, manifestPath, databaseUrl });
  const player = new StreamClient(
    streamUrl(herald.base, { game: SOURCE_GAME.toString(), actor: felt(String(late.transaction.sender_address)) }),
  );
  const tellLatePlay = () =>
    node.push({
      method: "starknet_subscriptionNewTransactionReceipts",
      params: { result: { ...late.receipt, finality_status: "PRE_CONFIRMED" } },
    });
  const open = (transactions: OpenPlay[]) => node.setPreconfirmed({ block_number: number, timestamp, transactions });
  try {
    await herald.untilConfirmed(number - 2);
    player.open();
    await untilSettled(() => player.messages.length);
    open(order === "listed" ? plays : plays.slice(0, -1));
    if (order !== "listed")
      node.onceOpenEventsAsked(async () => {
        open(plays);
        if (order !== "heard before the read ends") return;
        tellLatePlay();
        await untilSettled(() => player.messages.length);
      });
    const from = player.messages.length;
    const asked = node.requests().starknet_getEvents ?? 0;
    node.setHead(number - 1);
    await herald.untilConfirmed(number - 1);
    await untilSettled(() => player.messages.length);
    if (order === "heard after the read") tellLatePlay();
    await untilSettled(() => player.messages.length);
    const beforeItsBlock = {
      read: node.requests().starknet_getEvents! - asked,
      plays: player.messages.slice(from).flatMap((message) =>
        message.type === "diff" && message.preconfirmed === true && typeof message.transaction_hash === "string"
          ? [
              {
                hash: felt(message.transaction_hash),
                rows: (message.set as unknown[]).length + (message.del as unknown[]).length,
              },
            ]
          : [],
      ),
      confirmed: player.heard(number),
      rows: withoutItsPlaceInTheBlock(player.state()),
    };
    node.setHead(number);
    await herald.untilConfirmed(number);
    await untilSettled(() => player.messages.length);
    return { ...beforeItsBlock, confirmedRows: player.state() };
  } finally {
    player.kill();
    await herald.stop("SIGKILL");
    stopNode();
  }
}

const unlikeRows = (rows: Map<string, string>, others: Map<string, string>) =>
  [...new Set([...rows.keys(), ...others.keys()])].filter((key) => rows.get(key) !== others.get(key));

export async function latePlayDifferences(
  set: OverlaySet,
  chain: string,
  world: string,
  postgres: Postgres,
): Promise<string[]> {
  const payload = readFileSync(join(data, set.checkpoint));
  const facts = readFacts(readCheckpoint(payload));
  const { plays } = blockWithALatePlay(readRecording(set.blocks.map((file) => join(data, file))), set.block);
  const late = felt(plays.at(-1)!.receipt.transaction_hash);
  const seen = new Map<Order, Seen>();
  for (const order of ORDERS)
    seen.set(order, await watchLatePlay(order, { set, chain, world, postgres, payload, facts }));
  const listed = seen.get("listed")!;
  const differences = [...seen].flatMap(([order, { read, plays, confirmed, rows, confirmedRows }]) => {
    const unlike = unlikeRows(rows, listed.rows);
    const unlikeConfirmed = unlikeRows(confirmedRows, listed.confirmedRows);
    const told = plays.filter(({ hash }) => hash === late);
    console.log(
      `late play ${order}: told ${told.length} time with ${told.map(({ rows }) => rows)} rows, ${read} event reads`,
    );
    return [
      ...(read === listed.read ? [] : [`${read} event reads, not ${listed.read}`]),
      ...(told.length === 1 && told[0]!.rows > 0 ? [] : [`the late play is told ${told.length} times`]),
      ...(confirmed ? ["the late play waited for the next block"] : []),
      ...(unlike.length === 0 ? [] : [`${unlike.length} rows unlike the listed play's, e.g. ${unlike.slice(0, 3)}`]),
      ...(unlikeConfirmed.length === 0
        ? []
        : [`${unlikeConfirmed.length} rows unlike after the confirmed block, e.g. ${unlikeConfirmed.slice(0, 3)}`]),
    ].map((difference) => `late play ${order}: ${difference}`);
  });
  console.log(
    `late play: ${plays.length} plays in the open block, ${ORDERS.length} orders, ${listed.rows.size} rows each; ${differences.length} differences`,
  );
  return differences;
}

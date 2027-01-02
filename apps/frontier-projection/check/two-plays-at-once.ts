import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readRecording, startFakeMadara, type RecordedBlock } from "./fake-madara";
import { openPlays, writesTheGame, type OpenPlay } from "./late-play";
import { SOURCE_GAME } from "./load";
import { felt } from "./preconfirmed";
import { data, own, readCheckpoint, seedCheckpoint, startHerald, type Postgres } from "./processes";
import { manifestPath, type OverlaySet } from "./recordings";
import { readFacts } from "./routes";
import { homeRingAnswer, StreamClient, streamUrl, unlikeSnapshot, untilSettled } from "./streams";

const SITE = `0x${Buffer.from("ExpeditionSite").toString("hex")}`;

const writesASite = ({ receipt }: OpenPlay) =>
  writesTheGame(receipt) && receipt.events.some(({ keys }) => keys.length === 4 && felt(keys[3]!) === SITE);

function playThatOpensASite(blocks: Map<number, RecordedBlock>, after: number) {
  for (const [number, block] of [...blocks].sort(([left], [right]) => left - right)) {
    const [play] = openPlays(block);
    if (number > after + 1 && blocks.has(number - 1) && blocks.has(number - 2) && play && writesASite(play))
      return { number, timestamp: Number(block.header.timestamp), play };
  }
  throw new Error("the overlay recording has no block whose first play writes a site");
}

function playThatWritesTheSameRows({ transaction, receipt }: OpenPlay): OpenPlay {
  const transaction_hash = felt(String(BigInt(receipt.transaction_hash) + 1n));
  const events = receipt.events.filter(({ keys }) => keys.length === 4);
  return { transaction: { ...transaction, transaction_hash }, receipt: { ...receipt, transaction_hash, events } };
}

export async function twoPlaysAtOnceDifferences(
  set: OverlaySet,
  chain: string,
  world: string,
  postgres: Postgres,
): Promise<string[]> {
  const payload = readFileSync(join(data, set.checkpoint));
  const facts = readFacts(readCheckpoint(payload));
  const blocks = readRecording(set.blocks.map((file) => join(data, file)));
  const { number, timestamp, play } = playThatOpensASite(blocks, set.block);
  const node = startFakeMadara({
    blocks,
    chainId: chain,
    head: number - 2,
    call: (calldata) => homeRingAnswer(facts.rules, calldata),
  });
  const stopNode = own(() => node.stop());
  const name = "herald_two_plays_at_once";
  const databaseUrl = await postgres.database(name);
  await seedCheckpoint(databaseUrl, chain, world, payload, set.block, manifestPath);
  const herald = startHerald(name, { rpcUrl: node.url, manifestPath, databaseUrl });
  const subject = { game: SOURCE_GAME.toString(), actor: felt(String(play.transaction.sender_address)) };
  const player = new StreamClient(streamUrl(herald.base, subject));
  const newcomer = new StreamClient(streamUrl(herald.base, subject));
  try {
    await herald.untilConfirmed(number - 2);
    player.open();
    await untilSettled(() => player.messages.length);
    const from = player.messages.length;
    node.setPreconfirmed({
      block_number: number,
      timestamp,
      transactions: [play, playThatWritesTheSameRows(play)],
    });
    node.setHead(number - 1);
    await herald.untilConfirmed(number - 1);
    await untilSettled(() => player.messages.length);
    const told = player.messages
      .slice(from)
      .filter(({ type, preconfirmed }) => type === "diff" && preconfirmed === true).length;
    newcomer.open();
    await untilSettled(() => newcomer.messages.length);
    const unlike = unlikeSnapshot(player.state(), newcomer.state());
    const differences = [
      ...(told > 0 ? [] : ["nothing of the two plays is told"]),
      ...(unlike.length === 0
        ? []
        : [`${unlike.length} rows unlike what the same player sees who joins now, e.g. ${unlike.slice(0, 3)}`]),
    ].map((difference) => `two plays at once: ${difference}`);
    console.log(
      `two plays at once in open block ${number}: ${told} messages, ${player.state().size} rows; ${differences.length} differences`,
    );
    return differences;
  } finally {
    player.kill();
    newcomer.kill();
    await herald.stop("SIGKILL");
    stopNode();
  }
}

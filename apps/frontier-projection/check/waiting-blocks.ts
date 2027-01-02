import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readRecording, startFakeMadara, type RecordedBlock } from "./fake-madara";
import { canonical } from "./golden";
import { writesTheGame } from "./late-play";
import { SOURCE_GAME } from "./load";
import { felt } from "./preconfirmed";
import { data, own, readCheckpoint, seedCheckpoint, startHerald, type Postgres } from "./processes";
import { manifestPath, type OverlaySet } from "./recordings";
import { readFacts } from "./routes";
import { homeRingAnswer, StreamClient, streamUrl, untilSettled } from "./streams";

const WAITING = 3;

interface Seen {
  read: number;
  answers: string[];
  told: { actor: string; key: string; value: string }[];
  rows: Map<string, string>;
}

const playsOfTheGame = (block: RecordedBlock) =>
  (block.transactions ?? []).filter((_, index) =>
    writesTheGame({ events: block.events.filter((event) => event.transaction_index === index) }),
  );

function mostPlayedWaitingBlocks(blocks: Map<number, RecordedBlock>, after: number) {
  const runs = [...blocks.keys()].flatMap((first) => {
    const waiting = Array.from({ length: WAITING }, (_, index) => blocks.get(first + 1 + index));
    if (first <= after + 1 || !blocks.has(first - 1) || waiting.some((block) => !block)) return [];
    const played = new Map<string, Set<number>>();
    for (const [index, block] of waiting.entries())
      for (const { sender_address } of playsOfTheGame(block!)) {
        const actor = felt(String(sender_address));
        played.set(actor, (played.get(actor) ?? new Set()).add(index));
      }
    return [
      { first, actors: [...played.keys()], blocksOfOne: Math.max(0, ...[...played.values()].map((of) => of.size)) },
    ];
  });
  const [best] = runs.sort(
    (left, right) =>
      right.blocksOfOne - left.blocksOfOne || right.actors.length - left.actors.length || left.first - right.first,
  );
  if (!best || best.blocksOfOne < 2)
    throw new Error(`the overlay recording has no ${WAITING} blocks in a row of which one player plays in two`);
  return best;
}

function toldInSeveralStates({ told }: Seen): string[] {
  const states = new Map<string, Set<string>>();
  for (const { actor, key, value } of told) {
    const row = `${actor} ${key}`;
    states.set(row, (states.get(row) ?? new Set()).add(value));
  }
  return [...states].flatMap(([row, values]) => (values.size > 1 ? [row] : []));
}

const eventsTold = ({ told }: Seen) =>
  told
    .flatMap(({ actor, key }) => (key.includes("Event:") ? [`${actor} ${key}`] : []))
    .sort()
    .join();

export async function waitingBlockDifferences(
  set: OverlaySet,
  chain: string,
  world: string,
  postgres: Postgres,
): Promise<string[]> {
  const payload = readFileSync(join(data, set.checkpoint));
  const facts = readFacts(readCheckpoint(payload));
  const recorded = () => readRecording(set.blocks.map((file) => join(data, file)));
  const { first, actors } = mostPlayedWaitingBlocks(recorded(), set.block);

  const watch = async (order: "one by one" | "together"): Promise<Seen> => {
    const blocks = recorded();
    const node = startFakeMadara({
      blocks,
      chainId: chain,
      head: first - 1,
      call: (calldata) => homeRingAnswer(facts.rules, calldata),
    });
    const stopNode = own(() => node.stop());
    const name = `herald_waiting_${order === "together" ? "together" : "apart"}`;
    const databaseUrl = await postgres.database(name);
    await seedCheckpoint(databaseUrl, chain, world, payload, set.block, manifestPath);
    const herald = startHerald(name, { rpcUrl: node.url, manifestPath, databaseUrl });
    const players = actors.map(
      (actor) => new StreamClient(streamUrl(herald.base, { game: SOURCE_GAME.toString(), actor })),
    );
    const heard = () => players.reduce((count, { messages }) => count + messages.length, 0);
    const setHeads = async (settle: () => Promise<unknown>) => {
      for (let head = first + 1; head <= first + WAITING; head++) {
        node.setHead(head);
        await settle();
      }
    };
    try {
      await herald.untilConfirmed(first - 1);
      for (const player of players) player.open();
      await untilSettled(heard);
      const asked = node.requests().starknet_getEvents ?? 0;
      const from = players.map(({ messages }) => messages.length);
      if (order === "together") {
        const timestamp = Number(blocks.get(first + 1)!.header.timestamp);
        node.setPreconfirmed({ block_number: first + 1, timestamp, transactions: [] });
        node.onceOpenEventsAsked(async () => {
          await setHeads(() => Bun.sleep(50));
        });
      }
      node.setHead(first);
      await herald.untilConfirmed(first);
      if (order === "one by one") await setHeads(() => untilSettled(heard));
      await herald.untilConfirmed(first + WAITING);
      await untilSettled(heard);
      const since = players.flatMap(({ messages }, index) =>
        messages.slice(from[index]).map((message) => ({ message, actor: actors[index]! })),
      );
      return {
        read: node.requests().starknet_getEvents! - asked,
        answers: since
          .flatMap(({ message, actor }) => (message.type === "tx" ? [`${actor} ${felt(String(message.hash))}`] : []))
          .sort(),
        told: since.flatMap(({ message, actor }) =>
          message.type === "diff" && message.preconfirmed !== true && Number(message.block) > first
            ? [
                ...(message.set as { model: string; key: string; value: unknown }[]).map(({ model, key, value }) => ({
                  actor,
                  key: `${model}:${key}`,
                  value: canonical(value),
                })),
                ...(message.del as { model: string; key: string }[]).map(({ model, key }) => ({
                  actor,
                  key: `${model}:${key}`,
                  value: "removed",
                })),
              ]
            : [],
        ),
        rows: new Map(
          players.flatMap((player, index) =>
            [...player.state()].map(([key, value]) => [`${actors[index]} ${key}`, value] as const),
          ),
        ),
      };
    } finally {
      for (const player of players) player.kill();
      await herald.stop("SIGKILL");
      stopNode();
    }
  };

  const apart = await watch("one by one");
  const together = await watch("together");
  const unlike = [...new Set([...apart.rows.keys(), ...together.rows.keys()])].filter(
    (key) => apart.rows.get(key) !== together.rows.get(key),
  );
  const [changing, goingBack] = [toldInSeveralStates(apart), toldInSeveralStates(together)];
  const differences = [
    ...(apart.read === 2 * (1 + WAITING) ? [] : [`${apart.read} event reads one by one`]),
    ...(together.read === 1 + WAITING + 2 ? [] : [`${together.read} event reads together`]),
    ...(changing.length > 0 ? [] : ["no row changed in two of the blocks, so this proves nothing"]),
    ...(goingBack.length === 0
      ? []
      : [`${goingBack.length} rows told in several states, e.g. ${goingBack.slice(0, 3)}`]),
    ...(eventsTold(together) === eventsTold(apart) && eventsTold(apart) ? [] : ["other events than one by one"]),
    ...(together.answers.length > actors.length ? [] : ["no player had two answers, so this proves nothing"]),
    ...(new Set(together.answers).size === together.answers.length ? [] : ["a play's answer was told twice"]),
    ...(together.answers.join() === apart.answers.join() ? [] : ["other answers than one by one"]),
    ...(unlike.length === 0 ? [] : [`${unlike.length} rows unlike one by one, e.g. ${unlike.slice(0, 3)}`]),
  ].map((difference) => `waiting blocks: ${difference}`);
  console.log(
    `waiting blocks ${first + 1}-${first + WAITING}, ${actors.length} players: ${together.read} event reads together, ${apart.read} one by one, ${together.answers.length} answers, ${changing.length} rows changing on the way, ${goingBack.length} of them told so, ${together.rows.size} rows; ${differences.length} differences`,
  );
  return differences;
}

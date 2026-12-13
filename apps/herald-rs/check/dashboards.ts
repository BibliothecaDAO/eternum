import { request } from "node:http";
import { STREAMS_PER_ADDRESS } from "../../../packages/core/src/sync/herald-http-limits";
import { openedFrom } from "./callers";
import { canonical } from "./golden";
import type { SnapshotPath } from "./processes";
import { seqGap, SEQUENCED, StreamClient, streamUrl, until, type Message, type Subject } from "./streams";

type Row = { model: string };

export const DASHBOARDS: Record<string, string[]> = {
  "the aspects' race": ["AspectHyperstructure", "AspectMembers", "AspectActivity", "RaceMember"],
  "the Deep": ["DeepSite", "DeepArmy", "GarrisonSlot", "ExplorerTroops"],
  "one small model": ["AspectHyperstructure"],
};

function narrowed(message: Message, models: string[]): Message | undefined {
  if (message.type === "snapshot") return models.includes(message.model as string) ? message : undefined;
  if (message.type !== "diff") return message;
  const keep = (rows: unknown) => (rows as Row[]).filter(({ model }) => models.includes(model));
  const [set, del] = [keep(message.set), keep(message.del)];
  return set.length + del.length > 0 ? { ...message, set, del } : undefined;
}

const snapshotEnd = (client: StreamClient) => client.messages.findIndex(({ type }) => type === "snapshot_end");

function sequencedAfter(messages: Message[], boundary: number): string[] {
  const sequenced = messages.filter(({ type, seq }) => SEQUENCED.has(type) && seq! > boundary);
  return [...new Map(sequenced.map((message) => [message.seq, canonical(message)])).values()];
}

function unlikeWhole(client: StreamClient, whole: StreamClient, models: string[]): string[] {
  const due = whole.messages.flatMap((message) => narrowed(message, models) ?? []);
  const boundary = Math.max(...[client, whole].map((each) => each.messages[snapshotEnd(each)]!.seq!));
  const [sent, expected] = [sequencedAfter(client.messages, boundary), sequencedAfter(due, boundary)];
  const first = expected.findIndex((message, index) => message !== sent[index]);
  const [shown, held] = [client.state(), whole.state()];
  const rows = [...held].filter(([key]) => models.includes(key.split(":")[0]!));
  const gap = seqGap(client.messages, "narrowed");
  return [
    ...(first >= 0 || sent.length !== expected.length
      ? [`got ${sent.length} messages where ${expected.length} were due, first unlike at ${first}`]
      : []),
    ...(shown.size === rows.length && rows.every(([key, value]) => shown.get(key) === value)
      ? []
      : [`holds ${shown.size} rows, the spectator ${rows.length} of its models`]),
    ...(gap ? [gap] : []),
    ...client.closes.map((close) => `closed ${close}`),
  ];
}

const kilobytes = (bytes: number) => `${(bytes / 1_000).toFixed(1)} KB`;

function cost(client: StreamClient, minutes: number): string {
  const end = snapshotEnd(client) + 1;
  const sum = (sizes: number[]) => sizes.reduce((total, size) => total + size, 0);
  const steady = client.sizes.slice(end);
  return `first answer ${kilobytes(sum(client.sizes.slice(0, end)))}, then ${kilobytes(sum(steady) / minutes)} and ${(steady.length / minutes).toFixed(1)} messages a minute`;
}

export function watchDashboards(base: string, game: string) {
  const whole = new StreamClient(streamUrl(base, { game }));
  const kept = Object.entries(DASHBOARDS).map(([name, models]) => {
    const subject: Subject = { game, models };
    return { name, models, client: new StreamClient(streamUrl(base, subject)) };
  });
  const broken = { ...kept[0]!, client: new StreamClient(streamUrl(base, { game, models: kept[0]!.models })) };
  const all = [whole, ...kept.map(({ client }) => client), broken.client];
  return {
    async open() {
      all.forEach((client) => client.open());
      const missing = await until(all, (client) => client.snapshotEnded());
      if (missing > 0) throw new Error(`${missing} dashboards never got their first answer`);
    },
    breakOff: () => broken.client.kill(),
    comeBack: () => broken.client.resume({ epoch: broken.client.epoch, seq: broken.client.seq }),
    check(minutes: number): string[] {
      console.log(
        `dashboard over ${minutes.toFixed(1)} minutes of recorded blocks, whole stream: ${cost(whole, minutes)}`,
      );
      for (const { name, models, client } of kept)
        console.log(`dashboard of ${name} (${models.join(", ")}): ${cost(client, minutes)}`);
      const again = broken.client.messages.filter(({ type }) => type === "snapshot_end").length - 1;
      return [
        ...kept.flatMap(({ name, models, client }) =>
          unlikeWhole(client, whole, models).map((difference) => `dashboard of ${name}: ${difference}`),
        ),
        ...unlikeWhole(broken.client, whole, broken.models).map((difference) => `dashboard resumed: ${difference}`),
        ...(again > 0 ? ["dashboard resumed: it was sent a second snapshot"] : []),
      ];
    },
    stop: () => all.forEach((client) => client.kill()),
  };
}

interface Opened {
  answer: string;
  close: () => void;
}

const HOLDER = "203.0.113.7";
const CROWD = "203.0.113.8";
const CROWD_SIZE = 300;

function openStream(base: string, path: string): Promise<Opened> {
  return new Promise((resolve, reject) => {
    const opening = request(base + path, {
      headers: {
        "X-Forwarded-For": HOLDER,
        Connection: "Upgrade",
        Upgrade: "websocket",
        "Sec-WebSocket-Version": "13",
        "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==",
      },
    });
    opening.on("upgrade", (_, socket) => {
      socket.on("error", () => undefined);
      resolve({ answer: "101", close: () => socket.destroy() });
    });
    opening.on("response", (response) => {
      let text = "";
      response.on("data", (chunk) => (text += chunk));
      response.on("end", () => resolve({ answer: `${response.statusCode} ${text}`, close: () => undefined }));
    });
    opening.on("error", reject).end();
  });
}

const PLACE_WAIT_MS = 5_000;

async function reopens(base: string, path: string): Promise<boolean> {
  const started = performance.now();
  while (performance.now() - started < PLACE_WAIT_MS) {
    const opened = await openStream(base, path);
    opened.close();
    if (opened.answer === "101") return true;
    await Bun.sleep(50);
  }
  return false;
}

async function crowdDifferences(base: string, game: string): Promise<string[]> {
  const url = streamUrl(base, { game, models: ["AspectHyperstructure"] });
  const crowd = Array.from({ length: CROWD_SIZE }, () => new StreamClient(url, false, CROWD));
  const other = new StreamClient(url);
  const answered = () => crowd.filter((client) => client.snapshotEnded()).length;
  const started = performance.now();
  crowd.forEach((client) => client.open());
  await until(crowd, () => answered() > 0);
  other.open();
  const unanswered = await until([other], (client) => client.snapshotEnded());
  const [waited, ahead] = [Math.round(performance.now() - started), answered()];
  const left = await until(crowd, (client) => client.snapshotEnded());
  const closed = crowd.filter(({ closes }) => closes.length > 0).length;
  console.log(
    `one address opening ${CROWD_SIZE} streams at once: all answered in ${Math.round(performance.now() - started)} ms, ${closed} closed; another address was answered after ${waited} ms, behind ${ahead} of them`,
  );
  [...crowd, other].forEach((client) => client.kill());
  return [
    ...(left + closed > 0 ? [`${left} streams of a crowd got no first answer, ${closed} were closed`] : []),
    ...(unanswered > 0 || ahead >= CROWD_SIZE / 2
      ? [`another address was answered behind ${ahead} of a crowd's ${CROWD_SIZE} streams`]
      : []),
  ];
}

const snapshotsBuilt = async (base: string) =>
  ((await (await fetch(`${base}/health`)).json()) as { snapshots: SnapshotPath }).snapshots.built;

type Leaving = "while it waits, after a ping" | "as soon as it asks";

function leaver(url: string, leaving: Leaving): Promise<() => void> {
  return new Promise((resolve) => {
    const socket = openedFrom(url, CROWD) as WebSocket & { ping(): void };
    socket.onmessage = () => {
      socket.onmessage = null;
      socket.send(JSON.stringify({ type: "resume", epoch: "", seq: 0 }));
      if (leaving === "as soon as it asks") socket.close();
      else socket.ping();
      resolve(() => socket.close());
    };
  });
}

async function leaverDifferences(base: string, game: string, leaving: Leaving): Promise<string[]> {
  const url = streamUrl(base, { game, models: ["AspectHyperstructure"] });
  const before = await snapshotsBuilt(base);
  const leavers = await Promise.all(Array.from({ length: CROWD_SIZE }, () => leaver(url, leaving)));
  leavers.forEach((leave) => leave());
  const last = new StreamClient(url, false, CROWD);
  last.open();
  const unanswered = await until([last], (client) => client.snapshotEnded());
  last.kill();
  const built = (await snapshotsBuilt(base)) - before;
  console.log(`${CROWD_SIZE} streams, each leaving ${leaving}: ${built} first answers begun`);
  return unanswered > 0 || built >= CROWD_SIZE / 4
    ? [
        `${built} first answers were begun for ${CROWD_SIZE} streams leaving ${leaving}, ${unanswered} after them unanswered`,
      ]
    : [];
}

export async function streamRefusals(base: string, game: string): Promise<string[]> {
  const at = (query: string) => `/games/${game}?${query}`;
  const refusals: [string, string][] = [
    ["models=", '400 {"error":"stream_models_required"}'],
    ["models=Seal,Nothing", '400 {"error":"Unknown stream models: Nothing"}'],
    ["models=GameplayRejected", '400 {"error":"Unknown stream models: GameplayRejected"}'],
  ];
  const differences: string[] = [];
  for (const [query, due] of refusals) {
    const { answer, close } = await openStream(base, at(query));
    close();
    if (answer !== due) differences.push(`dashboard ?${query} answered ${answer}, not ${due}`);
  }
  const whole = `/games/${game}`;
  const held: Opened[] = [];
  for (let index = 0; index < STREAMS_PER_ADDRESS; index++) held.push(await openStream(base, whole));
  const refused = held.filter(({ answer }) => answer !== "101");
  if (refused.length > 0) differences.push(`${refused.length} of ${held.length} allowed streams were refused`);
  const over = await openStream(base, at("models=Seal"));
  if (over.answer !== `429 {"error":"too_many_streams","limit":${STREAMS_PER_ADDRESS}}`)
    differences.push(`stream ${STREAMS_PER_ADDRESS + 1} of one address answered ${over.answer}`);
  [over, held[0]!].forEach(({ close }) => close());
  if (!(await reopens(base, whole))) differences.push("a closed stream gave no place back");
  held.forEach(({ close }) => close());
  return [
    ...differences,
    ...(await crowdDifferences(base, game)),
    ...(await leaverDifferences(base, game, "while it waits, after a ping")),
    ...(await leaverDifferences(base, game, "as soon as it asks")),
  ];
}

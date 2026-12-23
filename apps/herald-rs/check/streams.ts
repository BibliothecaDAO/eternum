import { getNeighborHexes } from "../../../packages/types/src/constants/hex";
import { expeditionRealmSite, readExpeditionRules } from "../../../packages/core/src/utils/expeditions";
import { openedFrom, stranger } from "./callers";
import type { RecordedBlock } from "./fake-madara";
import { canonical, type Answers } from "./golden";
import type { Facts } from "./routes";
import { heraldStreamUrl, heraldUrl } from "../../../packages/core/src/sync/herald-routes";
import { quantiles } from "./load";
import { felt } from "./preconfirmed";

export type Message = Record<string, unknown> & { type: string; seq?: number; epoch?: string };

export interface Subject {
  game: string;
  actor?: string;
  visit?: string;
  models?: string[];
}

export const streamUrl = (base: string, { game, actor, visit, models }: Subject) =>
  heraldStreamUrl(base, { id: game, actor, visit, models });

export const pageUrl = (base: string, { game, actor, models }: Subject) =>
  heraldUrl(base, "entry", { id: game, actor, models });

const SUBJECTS_PER_GAME = 3;
const HEAD_WAIT_MS = 10_000;

const identity = (row: unknown) => {
  const { model, key } = row as { model?: string; key: string };
  return `${model ?? ""}:${key}`;
};

export const isClockHead = (message: Message) => message.type === "head" && message.preconfirmed === true;
export const SEQUENCED = new Set(["diff", "head", "tx"]);

function comparable(messages: Message[]): string[] {
  return messages.filter((message) => !isClockHead(message)).map(normalized);
}

const ABSENT = "absent";

interface Shown {
  value: string;
  by: string;
  preconfirmed?: boolean;
  transaction?: string;
}

const isStepBack = (shown: Shown, earlier: Shown[]) =>
  earlier.some(
    (before) =>
      before.value === shown.value && (shown.transaction === undefined || shown.transaction === before.transaction),
  );

export function flickers(messages: Message[]): string[] {
  const histories = new Map<string, Shown[]>();
  const show = (row: string, shown: Shown) => {
    const history = histories.get(row) ?? [{ value: ABSENT, by: "start" }];
    if (history.at(-1)!.value !== shown.value) history.push(shown);
    histories.set(row, history);
  };
  for (const message of messages) {
    if (message.type === "snapshot")
      for (const row of message.rows as { key: string; value: unknown }[])
        histories.set(`${message.model}:${row.key}`, [{ value: canonical(row.value), by: "snapshot" }]);
    if (message.type !== "diff") continue;
    const transaction = typeof message.transaction_hash === "string" ? message.transaction_hash : undefined;
    const by = `${message.preconfirmed ? "pre-confirmed" : "confirmed"} block ${message.block} tx ${transaction ?? "none"}`;
    const preconfirmed = message.preconfirmed === true;
    for (const row of message.set as { model: string; key: string; value: unknown }[])
      show(identity(row), { value: canonical(row.value), by, preconfirmed, transaction });
    for (const row of message.del as { model: string; key: string }[])
      show(identity(row), { value: ABSENT, by, preconfirmed, transaction });
  }
  return [...histories].flatMap(([row, history]) => {
    const at = history.findIndex(
      (shown, index) =>
        index >= 2 &&
        history[index - 1]!.preconfirmed === true &&
        isStepBack(shown, history.slice(0, index - 1)) &&
        history[index + 1]?.value === history[index - 1]!.value,
    );
    return at < 0
      ? []
      : [
          `${row} shown by ${history
            .slice(0, at + 2)
            .map((shown) => shown.by)
            .join(", then ")}`,
        ];
  });
}

export function seqGap(messages: Message[], carried: "whole" | "narrowed" = "whole"): string | undefined {
  let last: number | undefined;
  let overlayOpen = false;
  for (const message of messages) {
    if (message.type === "hello") last ??= message.seq;
    if (message.type === "snapshot_end") [last, overlayOpen] = [message.seq, true];
    if (!SEQUENCED.has(message.type)) continue;
    if (overlayOpen && message.type === "diff" && message.preconfirmed === true && message.seq === last) continue;
    overlayOpen = false;
    const follows = last === undefined || (carried === "whole" ? message.seq === last + 1 : message.seq! > last);
    if (!follows) return `seq ${message.seq} after ${last}`;
    last = message.seq;
  }
  return undefined;
}

function normalized(message: Message): string {
  const { epoch: _, seq: __, ...rest } = message as Record<string, unknown>;
  for (const field of ["rows", "set", "del"])
    if (Array.isArray(rest[field]))
      rest[field] = [...(rest[field] as unknown[])].sort((a, b) => identity(a).localeCompare(identity(b)));
  return canonical(rest);
}

interface ResumeRequest {
  epoch: string;
  seq: number;
}

interface Plan {
  name: string;
  killAfter: number | "snapshot";
  resumeAfter: number;
  request: (client: StreamClient) => ResumeRequest;
  snapshot: boolean;
  byPage?: boolean;
}

const RESUME_PLANS: Plan[] = [
  {
    name: "killed between diffs",
    killAfter: 1,
    resumeAfter: 3,
    request: (client) => ({ epoch: client.epoch, seq: client.seq }),
    snapshot: false,
  },
  {
    name: "killed during its snapshot",
    killAfter: "snapshot",
    resumeAfter: 2,
    request: () => ({ epoch: "", seq: 0 }),
    snapshot: true,
  },
  {
    name: "resumed with the epoch and sequence of a Herald since restarted",
    killAfter: 1,
    resumeAfter: 3,
    request: (client) => ({ epoch: `${client.epoch}-restarted`, seq: client.seq }),
    snapshot: true,
  },
];

const PAGE_PLAN: Plan = {
  name: "entered by its page",
  killAfter: 1,
  resumeAfter: 3,
  request: (client) => ({ epoch: client.epoch, seq: client.seq }),
  snapshot: false,
  byPage: true,
};

export class StreamClient {
  messages: Message[] = [];
  arrivals: number[] = [];
  sizes: number[] = [];
  closes: string[] = [];
  epoch = "";
  seq = 0;
  resumedFrom = 0;
  resumedAt = 0;
  opened = 0;
  private socket?: WebSocket;

  constructor(
    private readonly url: string,
    private readonly killOnSnapshot = false,
    private readonly caller = stranger(),
  ) {}

  open(request: ResumeRequest = { epoch: "", seq: 0 }, killOnSnapshot = this.killOnSnapshot) {
    this.opened++;
    const socket = openedFrom(this.url, this.caller);
    socket.onmessage = (event) => {
      if (this.socket !== socket) return;
      const message = JSON.parse(String(event.data)) as Message;
      this.take(message, Buffer.byteLength(String(event.data)));
      if (message.type === "hello") socket.send(JSON.stringify({ type: "resume", ...request }));
      if (killOnSnapshot && message.type === "snapshot") this.kill();
    };
    socket.onclose = (event) => {
      if (this.socket === socket) this.lost(`${event.code} ${event.reason}`);
    };
    this.socket = socket;
  }

  private take(message: Message, size: number) {
    this.messages.push(message);
    this.arrivals.push(performance.now());
    this.sizes.push(size);
    if (typeof message.epoch === "string") this.epoch = message.epoch;
    if (typeof message.seq === "number" && message.type !== "hello") this.seq = message.seq;
  }

  async enter(page: string, address = stranger()) {
    const response = await fetch(page, { headers: { "x-forwarded-for": address } });
    if (!response.ok) return this.lost(`page ${response.status}`);
    for (const message of (await response.json()) as Message[]) this.take(message, JSON.stringify(message).length);
  }

  protected lost(close: string) {
    this.closes.push(close);
  }

  resume(request: ResumeRequest) {
    this.resumedFrom = this.messages.length;
    this.resumedAt = request.seq;
    this.open(request, false);
  }

  select(actor: string | null, visit: string | null = null) {
    this.socket!.send(JSON.stringify({ type: "select_actor", actor, visit }));
  }

  kill() {
    const socket = this.socket;
    this.socket = undefined;
    socket?.close();
  }

  heard(block: number) {
    return (
      this.closes.length > 0 ||
      this.messages.some((message) => message.type === "head" && !isClockHead(message) && message.block === block)
    );
  }

  changesBetween(after: number, upTo = Infinity) {
    return this.messages.filter(({ type, seq }) => type === "diff" && seq! > after && seq! <= upTo).length;
  }

  snapshotEnded() {
    return this.messages.some((message) => message.type === "snapshot_end");
  }

  afterResume() {
    return this.messages.slice(this.resumedFrom);
  }

  snapshotModels(): Set<string> {
    return new Set(this.messages.flatMap((message) => (message.type === "snapshot" ? [message.model as string] : [])));
  }

  state(): Map<string, string> {
    return stateAfter(this.messages);
  }

  statesAtHeads(): Generator<HeadState> {
    return headStates(this.messages);
  }
}

interface HeadState {
  block: number | "end";
  rows: Map<string, string>;
}

function* headStates(messages: Message[]): Generator<HeadState> {
  const rows = new Map<string, string>();
  let previous: Message | undefined;
  for (const message of messages) {
    if (message.type === "head" && !isClockHead(message)) yield { block: message.block as number, rows: new Map(rows) };
    if (message.type === "snapshot" && previous?.type !== "snapshot") rows.clear();
    if (message.type === "snapshot")
      for (const row of message.rows as { key: string; value: unknown }[])
        rows.set(`${message.model}:${row.key}`, canonical(row.value));
    if (message.type === "diff") {
      for (const row of message.set as { model: string; key: string; value: unknown }[])
        rows.set(identity(row), canonical(row.value));
      for (const row of message.del as { model: string; key: string }[]) rows.delete(identity(row));
    }
    previous = message;
  }
  yield { block: "end", rows };
}

export function stateAfter(messages: Message[]): Map<string, string> {
  let rows = new Map<string, string>();
  for (const state of headStates(messages)) rows = state.rows;
  return rows;
}

export async function routeSnapshot(base: string, subject: Subject): Promise<Map<string, string>> {
  const asked = subject.models ? `models=${subject.models.join(",")}` : `actor=${subject.actor}`;
  const response = await fetch(`${base}/games/${subject.game}/snapshot?${asked}`);
  const body = (await response.json()) as { models: { model: string; rows: { key: string; value: unknown }[] }[] };
  return new Map(
    body.models.flatMap(({ model, rows }) => rows.map((row) => [`${model}:${row.key}`, canonical(row.value)] as const)),
  );
}

export function unlikeSnapshot(state: Map<string, string>, snapshot: Map<string, string>): string[] {
  const models = new Set([...snapshot.keys()].map((key) => key.split(":")[0]));
  const shown = [...state.keys()].filter((key) => models.has(key.split(":")[0]) && !key.startsWith("TileOpt:"));
  return [...new Set([...snapshot.keys(), ...shown])].filter((key) => state.get(key) !== snapshot.get(key));
}

const hex = (value: number) => `0x${value.toString(16)}`;

export function homeRingAnswer(rules: Facts["rules"], calldata: string[]): string[] {
  const [game, region, timestamp] = calldata.map((felt) => Number(BigInt(felt)));
  const rows = rules.get(String(game));
  const expedition = rows ? readExpeditionRules((model) => rows[model], game!) : null;
  const site =
    expedition && timestamp! < expedition.endAt ? expeditionRealmSite(expedition, region!, timestamp!) : null;
  if (!site) throw { code: 40, message: "Contract error: no home ring for this day" };
  const tiles = [site, ...getNeighborHexes(site.col, site.row)];
  return [
    hex(tiles.length),
    ...tiles.flatMap(({ col, row }) => ["0x0", hex(col), hex(row), hex(((col * 7 + row * 13) % 20) + 1)]),
  ];
}

export function activeSenders(blocks: Iterable<RecordedBlock>): string[] {
  const sent = new Map<string, number>();
  for (const block of blocks)
    for (const transaction of block.transactions ?? []) {
      if (typeof transaction.sender_address !== "string") continue;
      const sender = `0x${BigInt(transaction.sender_address).toString(16)}`;
      sent.set(sender, (sent.get(sender) ?? 0) + 1);
    }
  return [...sent].sort(([, left], [, right]) => right - left).map(([sender]) => sender);
}

export function streamSubjects(games: string[], players: Map<string, string[]>, active: string[]): Subject[] {
  return games.flatMap((game) => {
    const joined = new Set(players.get(game) ?? []);
    const actors = [...new Set([...active.filter((sender) => joined.has(sender)), ...joined])];
    return [{ game }, ...actors.slice(0, SUBJECTS_PER_GAME).map((actor) => ({ game, actor }))];
  });
}

const SETTLED_MS = 500;

export async function untilSettled(count: () => number) {
  const started = performance.now();
  let seen = count();
  let since = performance.now();
  while (performance.now() - started < HEAD_WAIT_MS && performance.now() - since < SETTLED_MS) {
    await Bun.sleep(50);
    if (count() !== seen) [seen, since] = [count(), performance.now()];
  }
}

export async function until(clients: StreamClient[], done: (client: StreamClient) => boolean) {
  const started = performance.now();
  while (performance.now() - started < HEAD_WAIT_MS && !clients.every(done)) await Bun.sleep(50);
  return clients.filter((client) => !done(client)).length;
}

const counts = (messages: Message[]) =>
  Object.entries(Object.groupBy(messages, (message) => message.type))
    .map(([type, list]) => `${type} ${list!.length}`)
    .sort()
    .join(", ");

export const label = ({ game, actor, models }: Subject) =>
  `game ${game} actor ${actor ?? "none"}${models ? ` models ${models.join(",")}` : ""}`;

function unequalAfterResume(resumer: StreamClient, unbroken: StreamClient): string | undefined {
  const after = resumer.afterResume();
  const snapshotEnd = after.findLast((message) => message.type === "snapshot_end");
  const boundary = (snapshotEnd?.seq as number | undefined) ?? resumer.resumedAt;
  const sequenced = (messages: Message[]) =>
    messages.filter((message) => SEQUENCED.has(message.type) && (message.seq as number) > boundary);
  const replayed = sequenced(after);
  const gap = replayed.findIndex((message, position) => message.seq !== boundary + 1 + position);
  if (gap >= 0) return `seq ${replayed[gap]!.seq} where ${boundary + 1 + gap} was due`;
  const [rejoined, continuous] = [replayed.map(normalized), sequenced(unbroken.messages).map(normalized)];
  const first = continuous.findIndex((message, position) => message !== rejoined[position]);
  if (first < 0 && rejoined.length === continuous.length) return undefined;
  return `after seq ${boundary} it got ${rejoined.length} sequenced messages, the unbroken stream ${continuous.length}; first unlike at ${first < 0 ? Math.min(rejoined.length, continuous.length) : first}: resumed ${(rejoined[first] ?? "none").slice(0, 300)} unbroken ${(continuous[first] ?? "none").slice(0, 300)}`;
}

const stateLines = ({ rows }: HeadState) => [...rows].map(([key, value]) => `${key} ${value}`).sort();

type Order = "in order" | "by head";

export function watchStreams(subjects: Subject[], base: string, order: Order) {
  const watched = subjects.map((subject) => new StreamClient(streamUrl(base, subject)));
  const resumers = subjects.flatMap((subject, index) => {
    if (!subject.actor) return [];
    return [RESUME_PLANS[index % RESUME_PLANS.length]!, PAGE_PLAN].map((plan) => ({
      subject,
      plan,
      client: new StreamClient(streamUrl(base, subject), plan.killAfter === "snapshot"),
      unbroken: watched[index]!,
    }));
  });
  const every = [...watched, ...resumers.map(({ client }) => client)];
  return {
    openWatched: () => watched.forEach((client) => client.open()),
    openResumers: () => resumers.forEach(({ plan, client }) => plan.byPage || client.open()),
    async step(index: number) {
      for (const { subject, plan, client, unbroken } of resumers) {
        if (plan.killAfter === index) await (plan.byPage ? client.enter(pageUrl(base, subject)) : client.kill());
        const due = plan.byPage
          ? index >= plan.resumeAfter && client.opened === 0 && unbroken.changesBetween(client.seq) > 0
          : plan.resumeAfter === index;
        if (due) client.resume(plan.request(client));
      }
    },
    watchedSnapshotted: () => until(watched, (client) => client.snapshotEnded()),
    resumersSnapshotted: () =>
      until(
        resumers.filter(({ plan }) => plan.killAfter !== "snapshot" && !plan.byPage).map(({ client }) => client),
        (client) => client.snapshotEnded(),
      ),
    received: () => every.reduce((sum, client) => sum + client.messages.length, 0),
    heard: (block: number) => until(watched, (client) => client.heard(block)),
    actingLatency(pushed: Map<string, number>, senderOf: Map<string, string>) {
      return quantiles(
        subjects.flatMap(({ actor }, index) =>
          actor ? receiptArrivals(watched[index]!, felt(actor), pushed, senderOf) : [],
        ),
      );
    },
    async check(answers: Answers, phase: string) {
      const differences: string[] = [];
      for (const [index, subject] of subjects.entries()) {
        const client = watched[index]!;
        recordStream(answers, phase, label(subject), client, order);
        const gap = seqGap(client.messages);
        if (gap) differences.push(`stream ${label(subject)}: ${gap}`);
        const flickered = order === "by head" ? flickers(client.messages) : [];
        if (flickered.length > 0)
          differences.push(`stream ${label(subject)}: ${flickered.length} rows flickered, e.g. ${flickered[0]}`);
        differences.push(...client.closes.map((close) => `stream ${label(subject)} closed ${close}`));
      }
      for (const resumer of resumers) differences.push(...(await resumeDifferences(base, resumer)));
      const afterPages = resumers.filter(({ plan }) => plan.byPage).map(changesAfterPage);
      const messages = watched.flatMap((client) => client.messages);
      return {
        subjects: subjects.length,
        resumed: resumers.length,
        afterPages,
        messages: messages.length,
        kinds: counts(messages),
        clockHeads: messages.filter(isClockHead).length,
        preconfirmedDiffs: messages.filter((message) => message.type === "diff" && message.preconfirmed).length,
        statuses: messages.filter((message) => message.type === "tx").length,
        differences,
      };
    },
    stop: () => every.forEach((client) => client.kill()),
  };
}

function recordStream(answers: Answers, phase: string, name: string, client: StreamClient, order: Order) {
  const messages = comparable(client.messages);
  if (order === "in order") return answers.record(`${phase} stream messages in order`, name, messages.join("\n"));
  answers.record(`${phase} stream messages`, name, messages.sort().join("\n"));
  let index = 0;
  for (const state of client.statesAtHeads())
    answers.record(`${phase} stream state at heads`, `${name} ${index++} ${state.block}`, stateLines(state).join("\n"));
}

function receiptArrivals(
  client: StreamClient,
  actor: string,
  pushed: Map<string, number>,
  senderOf: Map<string, string>,
): number[] {
  const first = new Map<string, number>();
  client.messages.forEach((message, position) => {
    const hash = typeof message.transaction_hash === "string" ? felt(message.transaction_hash) : undefined;
    if (message.type !== "diff" || !message.preconfirmed || !hash || first.has(hash)) return;
    if (senderOf.get(hash) === actor && pushed.has(hash))
      first.set(hash, client.arrivals[position]! - pushed.get(hash)!);
  });
  return [...first.values()];
}

interface Resumer {
  subject: Subject;
  plan: Plan;
  client: StreamClient;
  unbroken: StreamClient;
}

function changesAfterPage({ client, unbroken }: Resumer): number {
  const hello = client.afterResume().find((message) => message.type === "hello");
  return client.opened > 0 && hello ? unbroken.changesBetween(client.resumedAt, hello.seq) : 0;
}

async function resumeDifferences(base: string, resumer: Resumer): Promise<string[]> {
  const { subject, plan, client, unbroken } = resumer;
  const differences: string[] = [];
  if (plan.byPage && changesAfterPage(resumer) === 0)
    differences.push("no change fell between its page and its stream");
  const snapshotted = client.afterResume().some((message) => message.type === "snapshot");
  if (snapshotted !== plan.snapshot) differences.push(`${snapshotted ? "sent" : "did not send"} a snapshot`);
  const [continuous, rejoined] = [unbroken.state(), client.state()];
  const persistent = new Set([...unbroken.snapshotModels(), ...client.snapshotModels()]);
  const unequal = [...new Set([...continuous.keys(), ...rejoined.keys()])].filter(
    (key) => persistent.has(key.split(":")[0]!) && continuous.get(key) !== rejoined.get(key),
  );
  if (unequal.length > 0)
    differences.push(`${unequal.length} rows differ from the unbroken stream, e.g. ${unequal[0]}`);
  const continued = unequalAfterResume(client, unbroken);
  if (continued) differences.push(continued);
  const unlike = unlikeSnapshot(rejoined, await routeSnapshot(base, subject));
  if (unlike.length > 0) differences.push(`${unlike.length} rows differ from the snapshot route, e.g. ${unlike[0]}`);
  return differences.map((difference) => `resume ${label(subject)} ${plan.name}: ${difference}`);
}

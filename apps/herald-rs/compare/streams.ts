import { getNeighborHexes } from "../../../packages/types/src/constants/hex";
import { expeditionRealmSite, readExpeditionRules } from "../../../packages/core/src/utils/expeditions";
import type { RecordedBlock } from "./fake-madara";
import { canonical, type readFacts } from "./routes";
import { felt } from "./preconfirmed";

type Herald = "ts" | "rs";
export type Message = Record<string, unknown> & { type: string; seq?: number; epoch?: string };

export interface Subject {
  game: string;
  actor?: string;
}

export const streamUrl = (base: string, subject: Subject) =>
  `${base.replace("http", "ws")}/games/${subject.game}${subject.actor ? `?actor=${subject.actor}` : ""}`;

const SUBJECTS_PER_GAME = 3;
const HEAD_WAIT_MS = 10_000;

const identity = (row: unknown) => {
  const { model, key } = row as { model?: string; key: string };
  return `${model ?? ""}:${key}`;
};

const isClockHead = (message: Message) => message.type === "head" && message.preconfirmed === true;
const SEQUENCED = new Set(["diff", "head", "tx"]);

function comparable(messages: Message[]): string[] {
  return messages.filter((message) => !isClockHead(message)).map(normalized);
}

const sorted = (messages: string[]) => [...messages].sort();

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

function flickers(messages: Message[]): string[] {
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

const FLICKER_CASES: { name: string; values: [number, string | undefined, boolean][]; flickers: boolean }[] = [
  {
    name: "a revert between two pre-confirmed facts",
    values: [
      [1, "t1", true],
      [2, "t2", true],
      [0, undefined, true],
      [2, "t2", true],
    ],
    flickers: true,
  },
  {
    name: "a carried receipt re-sent before the last",
    values: [
      [1, "t1", true],
      [2, "t2", true],
      [1, "t1", true],
      [2, "t2", true],
    ],
    flickers: true,
  },
  {
    name: "a revert before its confirmation",
    values: [
      [1, "t1", true],
      [0, undefined, true],
      [1, undefined, false],
    ],
    flickers: true,
  },
  {
    name: "a confirmed head before its receipt returns",
    values: [
      [1, "t1", true],
      [0, undefined, false],
      [1, "t1", true],
    ],
    flickers: true,
  },
  {
    name: "three pre-confirmed moves",
    values: [
      [1, "t1", true],
      [0, "t2", true],
      [1, "t3", true],
    ],
    flickers: false,
  },
  {
    name: "three confirmed moves",
    values: [
      [1, undefined, false],
      [0, undefined, false],
      [1, undefined, false],
    ],
    flickers: false,
  },
  {
    name: "a pre-confirmed fact confirmed",
    values: [
      [1, "t1", true],
      [1, undefined, false],
    ],
    flickers: false,
  },
];

export function misjudgedFlickers(): string[] {
  const snapshot: Message = { type: "snapshot", model: "M", rows: [{ key: "k", value: 0 }] };
  return FLICKER_CASES.filter(({ values, flickers: expected }) => {
    const diffs = values.map(
      ([value, transaction_hash, preconfirmed]): Message => ({
        type: "diff",
        block: 1,
        preconfirmed,
        transaction_hash,
        set: [{ model: "M", key: "k", value }],
        del: [],
      }),
    );
    return flickers([snapshot, ...diffs]).length > 0 !== expected;
  }).map(({ name, flickers: expected }) => `the flicker check ${expected ? "misses" : "flags"} ${name}`);
}

function seqGap(messages: Message[]): string | undefined {
  let last: number | undefined;
  let overlayOpen = false;
  for (const message of messages) {
    if (message.type === "hello") last = message.seq;
    if (message.type === "snapshot_end") overlayOpen = true;
    if (!SEQUENCED.has(message.type)) continue;
    if (overlayOpen && message.type === "diff" && message.preconfirmed === true && message.seq === last) continue;
    overlayOpen = false;
    if (last !== undefined && message.seq !== last + 1) return `seq ${message.seq} after ${last}`;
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
  request: (client: StreamClient, other: StreamClient) => ResumeRequest;
  snapshot: boolean;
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
    name: "resumed with the other Herald's epoch and sequence, as across a swap",
    killAfter: 1,
    resumeAfter: 3,
    request: (_, other) => ({ epoch: other.epoch, seq: other.seq }),
    snapshot: true,
  },
];

class StreamClient {
  messages: Message[] = [];
  arrivals: number[] = [];
  closes: string[] = [];
  epoch = "";
  seq = 0;
  resumedFrom = 0;
  resumedAt = 0;
  private socket?: WebSocket;

  constructor(
    private readonly url: string,
    private readonly killOnSnapshot = false,
  ) {}

  open(request: ResumeRequest = { epoch: "", seq: 0 }, killOnSnapshot = this.killOnSnapshot) {
    const socket = new WebSocket(this.url);
    socket.onmessage = (event) => {
      if (this.socket !== socket) return;
      const message = JSON.parse(String(event.data)) as Message;
      this.messages.push(message);
      this.arrivals.push(performance.now());
      if (typeof message.epoch === "string") this.epoch = message.epoch;
      if (typeof message.seq === "number") this.seq = message.seq;
      if (message.type === "hello") socket.send(JSON.stringify({ type: "resume", ...request }));
      if (killOnSnapshot && message.type === "snapshot") this.kill();
    };
    socket.onclose = (event) => {
      if (this.socket === socket) this.closes.push(`${event.code} ${event.reason}`);
    };
    this.socket = socket;
  }

  resume(request: ResumeRequest) {
    this.resumedFrom = this.messages.length;
    this.resumedAt = request.seq;
    this.open(request, false);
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
    return this.statesAtHeads().at(-1)?.rows ?? new Map();
  }

  statesAtHeads(): HeadState[] {
    return headStates(this.messages, this.arrivals);
  }
}

interface Touch {
  seq: number;
  block: number | null;
  preconfirmed: boolean;
  at: number;
}

const touchedKeys = (diff: Message) => [
  ...(diff.set as { model: string; key: string }[]).map(identity),
  ...(diff.del as { model: string; key: string }[]).map(identity),
];

export function headStates(messages: Message[], arrivals: number[]): HeadState[] {
  const states: HeadState[] = [];
  const rows = new Map<string, string>();
  const touched = new Map<string, Touch>();
  const inFlight = new Map<string, number>();
  let confirmed = 0;
  let previous: Message | undefined;
  for (const [index, message] of messages.entries()) {
    if (message.type === "head" && !isClockHead(message)) {
      confirmed = message.block as number;
      const ahead = new Set([...inFlight].filter(([, block]) => block > confirmed).map(([key]) => key));
      states.push({ block: confirmed, rows: new Map(rows), ahead, touched: new Map(touched), at: arrivals[index]! });
      for (const [key, block] of inFlight) if (block <= confirmed) inFlight.delete(key);
    }
    if (message.type === "snapshot" && previous?.type !== "snapshot") rows.clear();
    if (message.type === "snapshot")
      for (const row of message.rows as { key: string; value: unknown }[])
        rows.set(`${message.model}:${row.key}`, canonical(row.value));
    if (message.type === "diff") {
      for (const row of message.set as { model: string; key: string; value: unknown }[])
        rows.set(identity(row), canonical(row.value));
      for (const row of message.del as { model: string; key: string }[]) rows.delete(identity(row));
      const block = typeof message.block === "number" ? message.block : null;
      const touch = { seq: message.seq!, block, preconfirmed: message.preconfirmed === true, at: arrivals[index]! };
      for (const key of touchedKeys(message)) {
        touched.set(key, touch);
        if (touch.preconfirmed) inFlight.set(key, Math.max(inFlight.get(key) ?? 0, block ?? confirmed + 1));
      }
    }
    previous = message;
  }
  states.push({ block: "end", rows, ahead: new Set(), touched, at: arrivals.at(-1) ?? 0 });
  return states;
}

async function routeSnapshot(base: string, subject: Subject): Promise<Map<string, string>> {
  const response = await fetch(`${base}/games/${subject.game}/snapshot?actor=${subject.actor}`);
  const body = (await response.json()) as { models: { model: string; rows: { key: string; value: unknown }[] }[] };
  return new Map(
    body.models.flatMap(({ model, rows }) => rows.map((row) => [`${model}:${row.key}`, canonical(row.value)] as const)),
  );
}

function unlikeSnapshot(state: Map<string, string>, snapshot: Map<string, string>): string[] {
  const models = new Set([...snapshot.keys()].map((key) => key.split(":")[0]));
  const shown = [...state.keys()].filter((key) => models.has(key.split(":")[0]) && !key.startsWith("TileOpt:"));
  return [...new Set([...snapshot.keys(), ...shown])].filter((key) => state.get(key) !== snapshot.get(key));
}

const hex = (value: number) => `0x${value.toString(16)}`;

export function homeRingAnswer(rules: ReturnType<typeof readFacts>["rules"], calldata: string[]): string[] {
  const [game, region, timestamp] = calldata.map((felt) => Number(BigInt(felt)));
  const rows = rules.get(String(game));
  const expedition = rows ? readExpeditionRules((model) => rows[model], game!) : null;
  const site = expedition ? expeditionRealmSite(expedition, region!, timestamp!) : null;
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

async function until(clients: StreamClient[], done: (client: StreamClient) => boolean) {
  const started = performance.now();
  while (performance.now() - started < HEAD_WAIT_MS && !clients.every(done)) await Bun.sleep(50);
  return clients.filter((client) => !done(client)).length;
}

const counts = (messages: Message[]) =>
  Object.entries(Object.groupBy(messages, (message) => message.type))
    .map(([type, list]) => `${type} ${list!.length}`)
    .sort()
    .join(", ");

const label = (subject: Subject) => `game ${subject.game} actor ${subject.actor ?? "none"}`;

interface HeadState {
  block: number | "end";
  rows: Map<string, string>;
  ahead: Set<string>;
  touched: Map<string, Touch>;
  at: number;
}

const touchLine = (state: HeadState, key: string) => {
  const touch = state.touched.get(key);
  if (!touch) return "never touched by a diff";
  const kind = touch.preconfirmed ? "pre-confirmed" : "confirmed";
  return `last ${kind} diff seq ${touch.seq} block ${touch.block ?? "none"}, ${Math.round(state.at - touch.at)} ms before the head`;
};

function unequalAtHead(ts: HeadState, rs: HeadState): { setAside: number; unlike?: string } {
  const aside = new Set([...ts.ahead, ...rs.ahead]);
  const settled = (rows: Map<string, string>) => new Map([...rows].filter(([key]) => !aside.has(key)));
  const unlike = unequalRows(settled(ts.rows), settled(rs.rows));
  if (!unlike) return { setAside: aside.size };
  const key = [...new Set([...ts.rows.keys(), ...rs.rows.keys()])].find(
    (key) => !aside.has(key) && ts.rows.get(key) !== rs.rows.get(key),
  )!;
  return { setAside: aside.size, unlike: `${unlike}; ts ${touchLine(ts, key)}; rs ${touchLine(rs, key)}` };
}

export function compareHeadStates(ts: HeadState[], rs: HeadState[]) {
  const reached = new Map(rs.map((state) => [state.block, state]));
  const compared = ts.filter((state) => state.block !== "end" && reached.has(state.block));
  const results = compared.map((state) => ({ block: state.block, ...unequalAtHead(state, reached.get(state.block)!) }));
  return {
    heads: results.length,
    setAside: results.reduce((sum, { setAside }) => sum + setAside, 0),
    differences: results.flatMap(({ block, unlike }) => (unlike ? [`at head ${block}: ${unlike}`] : [])),
  };
}

function unequalRows(ts: Map<string, string>, rs: Map<string, string>): string | undefined {
  const keys = [...new Set([...ts.keys(), ...rs.keys()])].filter((key) => ts.get(key) !== rs.get(key));
  if (keys.length === 0) return undefined;
  return `${keys.length} rows differ, e.g. ${keys[0]}: ts ${(ts.get(keys[0]!) ?? ABSENT).slice(0, 300)} rs ${(rs.get(keys[0]!) ?? ABSENT).slice(0, 300)}`;
}

function unequalHeads(ts: StreamClient, rs: StreamClient): string | undefined {
  const [left, right] = [ts.statesAtHeads(), rs.statesAtHeads()];
  if (left.length !== right.length) return `ts saw ${left.length - 1} confirmed heads, rs ${right.length - 1}`;
  for (const [index, { block, rows }] of left.entries()) {
    const other = right[index]!;
    const unlike = unequalRows(rows, other.rows);
    if (block !== other.block || unlike) return `state at head ${block} (rs ${other.block}): ${unlike ?? "same rows"}`;
  }
  return undefined;
}

export async function compareLiveStreams(subjects: Subject[], bases: Record<Herald, string>, watchMs: number) {
  const url = (herald: Herald, subject: Subject) => streamUrl(bases[herald], subject);
  const pairs = subjects.map((subject) => ({
    subject,
    ts: new StreamClient(url("ts", subject)),
    rs: new StreamClient(url("rs", subject)),
  }));
  for (const { ts, rs } of pairs) [ts, rs].forEach((client) => client.open());
  await Bun.sleep(watchMs);
  for (const { ts, rs } of pairs) [ts, rs].forEach((client) => client.kill());
  const differences: string[] = [];
  let heads = 0;
  let setAside = 0;
  for (const { subject, ts, rs } of pairs) {
    for (const herald of ["ts", "rs"] as const) {
      const client = herald === "ts" ? ts : rs;
      const gap = seqGap(client.messages);
      if (gap) differences.push(`stream ${herald} ${label(subject)}: ${gap}`);
      if (client.closes.length > 0) differences.push(`stream ${herald} ${label(subject)} closed: ${client.closes[0]}`);
    }
    const compared = compareHeadStates(ts.statesAtHeads(), rs.statesAtHeads());
    heads += compared.heads;
    setAside += compared.setAside;
    differences.push(...compared.differences.map((difference) => `stream ${label(subject)} ${difference}`));
  }
  return { subjects: subjects.length, heads, setAside, differences };
}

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

function unequalMessages(ts: Message[], rs: Message[]): string | undefined {
  const [left, right] = [sorted(comparable(ts)), sorted(comparable(rs))];
  const missing = left.filter((message) => !right.includes(message));
  const extra = right.filter((message) => !left.includes(message));
  if (left.length === right.length && missing.length === 0 && extra.length === 0) return undefined;
  return `ts sent ${left.length} messages, rs ${right.length}; only ts ${missing.length}, e.g. ${(missing[0] ?? "none").slice(0, 300)}; only rs ${extra.length}, e.g. ${(extra[0] ?? "none").slice(0, 300)}`;
}

export type Comparison = "in order" | "by head";

export function watchStreams(subjects: Subject[], bases: Record<Herald, string>, comparison: Comparison = "in order") {
  const url = (herald: Herald, subject: Subject) => streamUrl(bases[herald], subject);
  const watched = {
    ts: subjects.map((subject) => new StreamClient(url("ts", subject))),
    rs: subjects.map((subject) => new StreamClient(url("rs", subject))),
  };
  const resumed = subjects
    .filter((subject) => subject.actor)
    .map((subject, index) => ({ subject, plan: RESUME_PLANS[index % RESUME_PLANS.length]! }));
  const resumers = {
    ts: resumed.map(({ subject, plan }) => new StreamClient(url("ts", subject), plan.killAfter === "snapshot")),
    rs: resumed.map(({ subject, plan }) => new StreamClient(url("rs", subject), plan.killAfter === "snapshot")),
  };
  const both = <T>(pick: (herald: Herald) => T[]) => [...pick("ts"), ...pick("rs")];
  const every = () => both((herald) => [...watched[herald], ...resumers[herald]]);
  const unbroken = (herald: Herald, subject: Subject) => watched[herald][subjects.indexOf(subject)]!;
  return {
    openWatched() {
      for (const client of both((herald) => watched[herald])) client.open();
    },
    openResumers() {
      for (const client of both((herald) => resumers[herald])) client.open();
    },
    step(index: number) {
      resumed.forEach(({ plan }, position) => {
        for (const herald of ["ts", "rs"] as const) {
          const client = resumers[herald][position]!;
          if (plan.killAfter === index) client.kill();
          const other = resumers[herald === "ts" ? "rs" : "ts"][position]!;
          if (plan.resumeAfter === index) client.resume(plan.request(client, other));
        }
      });
    },
    async watchedSnapshotted() {
      return await until(
        both((herald) => watched[herald]),
        (client) => client.snapshotEnded(),
      );
    },
    async resumersSnapshotted() {
      const expected = both((herald) =>
        resumers[herald].filter((_, position) => resumed[position]!.plan.killAfter !== "snapshot"),
      );
      return await until(expected, (client) => client.snapshotEnded());
    },
    actingLatency(pushed: Map<string, number>, senderOf: Map<string, string>) {
      const measure = (herald: Herald) => {
        const samples = subjects.flatMap((subject, index) => {
          if (!subject.actor) return [];
          const client = watched[herald][index]!;
          const first = new Map<string, number>();
          client.messages.forEach((message, position) => {
            const hash = typeof message.transaction_hash === "string" ? felt(message.transaction_hash) : undefined;
            if (message.type !== "diff" || !message.preconfirmed || !hash || first.has(hash)) return;
            if (senderOf.get(hash) === felt(subject.actor!) && pushed.has(hash))
              first.set(hash, client.arrivals[position]! - pushed.get(hash)!);
          });
          return [...first.values()];
        });
        samples.sort((left, right) => left - right);
        const at = (share: number) =>
          samples.length === 0 ? null : Math.round(samples[Math.round((samples.length - 1) * share)]! * 10) / 10;
        return { samples: samples.length, p50: at(0.5), p99: at(0.99), max: at(1) };
      };
      return { ts: measure("ts"), rs: measure("rs") };
    },
    received() {
      return every().reduce((sum, client) => sum + client.messages.length, 0);
    },
    async heard(block: number) {
      return await until(
        both((herald) => watched[herald]),
        (client) => client.heard(block),
      );
    },
    async compare() {
      const differences: string[] = [];
      subjects.forEach((subject, index) => {
        const ts = comparable(watched.ts[index]!.messages);
        const rs = comparable(watched.rs[index]!.messages);
        for (const herald of ["ts", "rs"] as const) {
          const gap = seqGap(watched[herald][index]!.messages);
          if (gap) differences.push(`stream ${herald} ${label(subject)}: ${gap}`);
        }
        if (comparison === "by head") {
          const [tsClient, rsClient] = [watched.ts[index]!, watched.rs[index]!];
          const heads = unequalHeads(tsClient, rsClient);
          if (heads) differences.push(`stream ${label(subject)} ${heads}`);
          const messages = unequalMessages(tsClient.messages, rsClient.messages);
          if (messages) differences.push(`stream ${label(subject)} ${messages}`);
          const flickered = flickers(rsClient.messages);
          if (flickered.length > 0)
            differences.push(`stream rs ${label(subject)}: ${flickered.length} rows flickered, e.g. ${flickered[0]}`);
          return;
        }
        const first = ts.findIndex((message, position) => message !== rs[position]);
        if (first >= 0 || ts.length !== rs.length)
          differences.push(
            `stream ${label(subject)} message ${first < 0 ? Math.min(ts.length, rs.length) : first} of ts ${ts.length} rs ${rs.length}: ts ${(ts[first] ?? "none").slice(0, 400)} rs ${(rs[first] ?? "none").slice(0, 400)}; ts sent ${counts(watched.ts[index]!.messages)}, rs ${counts(watched.rs[index]!.messages)}`,
          );
      });
      for (const [position, { subject, plan }] of resumed.entries()) {
        const named = `${label(subject)} ${plan.name}`;
        for (const herald of ["ts", "rs"] as const) {
          const client = resumers[herald][position]!;
          const snapshotted = client.afterResume().some((message) => message.type === "snapshot");
          if (snapshotted !== plan.snapshot)
            differences.push(`resume ${herald} ${named}: ${snapshotted ? "sent" : "did not send"} a snapshot`);
          const continuous = unbroken(herald, subject).state();
          const rejoined = client.state();
          const persistent = new Set([...unbroken(herald, subject).snapshotModels(), ...client.snapshotModels()]);
          const unequal = [...new Set([...continuous.keys(), ...rejoined.keys()])].filter(
            (key) => persistent.has(key.split(":")[0]!) && continuous.get(key) !== rejoined.get(key),
          );
          if (unequal.length > 0)
            differences.push(
              `resume ${herald} ${named}: ${unequal.length} rows differ from the unbroken stream, e.g. ${unequal[0]}`,
            );
          const continued = unequalAfterResume(client, unbroken(herald, subject));
          if (continued) differences.push(`resume ${herald} ${named}: ${continued}`);
          const snapshot = await routeSnapshot(bases[herald], subject);
          const unlike = unlikeSnapshot(rejoined, snapshot);
          if (unlike.length > 0)
            differences.push(
              `resume ${herald} ${named}: ${unlike.length} rows differ from the snapshot route, e.g. ${unlike[0]}`,
            );
        }
      }
      for (const herald of ["ts", "rs"] as const)
        for (const client of watched[herald])
          for (const close of client.closes) differences.push(`stream ${herald} closed ${close}`);
      const total = (herald: Herald, pick: (message: Message) => boolean) =>
        watched[herald].reduce((sum, client) => sum + client.messages.filter(pick).length, 0);
      return {
        subjects: subjects.length,
        messages: { ts: total("ts", () => true), rs: total("rs", () => true) },
        clockHeads: { ts: total("ts", isClockHead), rs: total("rs", isClockHead) },
        kinds: counts(both((herald) => watched[herald]).flatMap((client) => client.messages)),
        preconfirmedDiffs: total("ts", (message) => message.type === "diff" && message.preconfirmed === true),
        statuses: total("ts", (message) => message.type === "tx"),
        flickers: {
          ts: watched.ts.reduce((sum, client) => sum + flickers(client.messages).length, 0),
          rs: watched.rs.reduce((sum, client) => sum + flickers(client.messages).length, 0),
        },
        resumed: resumed.length,
        differences,
      };
    },
    stop() {
      for (const client of every()) client.kill();
    },
  };
}

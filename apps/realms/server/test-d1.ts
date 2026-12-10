import { disposeWorker } from "../../../packages/value-ledger/test-support/workerd";
import { Miniflare } from "miniflare";
import { afterAll } from "vitest";

/**
 * A D1 database in workerd for Worker tests, reached by one request per statement or batch. Miniflare's binding proxy
 * (getD1Database, getPlatformProxy) blocks the test on a round trip to workerd for every prepare, every bind and the
 * first read of each statement's methods, about five per statement: the referral tests' 226 statements took 2.4 s
 * locally and over 5 s on CI.
 */
export function createTestD1(): D1Database {
  const { send, database } = handOutDatabase();
  const ask = (request: D1Request) => send(database, request);
  return {
    prepare: (sql: string) => preparedStatement(ask, { sql, params: [] }),
    batch: (statements: D1PreparedStatement[]) => ask({ op: "batch", queries: statements.map(queryOf) }),
    exec: (sql: string) => ask({ op: "exec", sql }),
  } as unknown as D1Database;
}

const DATABASES_PER_WORKER = 16;
const runners: Runner[] = [];
let current: Runner | undefined;

afterAll(async () => {
  current = undefined;
  for (const { close } of runners.splice(0)) await close();
});

const handOutDatabase = () => {
  if (!current || current.handedOut === DATABASES_PER_WORKER) runners.push((current = startRunner()));
  return { send: current.send, database: `DB${current.handedOut++}` };
};

type Waiting = Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>;

interface Runner {
  handedOut: number;
  send: (database: string, request: D1Request) => Promise<unknown>;
  close: () => Promise<void>;
}

const startRunner = (): Runner => {
  const worker = new Miniflare({ modules: true, script: RUNNER, d1Databases: databaseBindings() });
  const socket = worker.ready.then(openSocket);
  const waiting: Waiting = new Map();
  let nextId = 0;
  void socket.then((open) => {
    open.addEventListener("message", (event) => settleReply(waiting, String(event.data)));
    open.addEventListener("close", () => {
      for (const { reject } of waiting.values()) reject(new Error("the test D1 worker closed"));
      waiting.clear();
    });
  });
  const send = async (database: string, request: D1Request) => {
    const open = await socket;
    const id = nextId++;
    return new Promise((resolve, reject) => {
      waiting.set(id, { resolve, reject });
      open.send(JSON.stringify({ id, database, ...request }));
    });
  };
  const close = async () => {
    (await socket.catch(() => null))?.close();
    await disposeWorker(worker);
  };
  return { handedOut: 0, send, close };
};

const databaseBindings = () =>
  Object.fromEntries(Array.from({ length: DATABASES_PER_WORKER }, (_, index) => [`DB${index}`, `test-${index}`]));

const openSocket = (url: URL) =>
  new Promise<WebSocket>((resolve, reject) => {
    const socket = new WebSocket(url.href.replace(/^http/, "ws"));
    socket.addEventListener("open", () => resolve(socket), { once: true });
    socket.addEventListener("error", () => reject(new Error("the test D1 worker refused its socket")), { once: true });
  });

const settleReply = (waiting: Waiting, data: string) => {
  const reply = JSON.parse(data) as { id: number } & ({ value: unknown } | { error: string });
  const asked = waiting.get(reply.id);
  waiting.delete(reply.id);
  if ("error" in reply) asked?.reject(new Error(reply.error));
  else asked?.resolve(reply.value);
};

export async function seedSettledFragments(db: D1Database, owner: string, fragments: number, moment: number) {
  const intentId = `pi_seed_${owner}_${fragments}_${moment}`;
  await db.batch([
    db
      .prepare(
        `INSERT INTO "stripe_payment_intents" ("intent_id", "owner", "chain_id", "game_id", "fragments", "cents", "status", "created_at")
         VALUES (?1, ?2, '0x1', 7, ?3, ?3, 'succeeded', ?4)`,
      )
      .bind(intentId, owner, fragments, moment),
    db
      .prepare(
        `INSERT INTO "store_receipts" ("receipt", "product", "received_at", "owner", "outcome")
         VALUES (?1, 'stripe', ?2, ?3, 'fragments')`,
      )
      .bind(`stripe:${intentId}`, moment, owner),
  ]);
}

type Param = string | number | boolean | null;
interface Query {
  sql: string;
  params: Param[];
}
type D1Request =
  | { op: "all" | "run"; queries: [Query] }
  | { op: "first"; queries: [Query]; column?: string | undefined }
  | { op: "batch"; queries: Query[] }
  | { op: "exec"; sql: string };

const queries = new WeakMap<object, Query>();
const queryOf = (statement: D1PreparedStatement): Query => {
  const query = queries.get(statement);
  if (!query) throw new TypeError("D1 batch takes only statements this database prepared");
  return query;
};

const preparedStatement = (send: (request: D1Request) => Promise<unknown>, query: Query): D1PreparedStatement => {
  const statement = {
    bind: (...params: unknown[]) =>
      preparedStatement(send, {
        sql: query.sql,
        params: withinParameterLimit(params).map(bindable).map(withinPatternLimit(query.sql)),
      }),
    first: (column?: string) => send({ op: "first", queries: [query], column }),
    all: () => send({ op: "all", queries: [query] }),
    run: () => send({ op: "run", queries: [query] }),
  };
  queries.set(statement, query);
  return statement as unknown as D1PreparedStatement;
};

const BOUND_PARAMETERS = 100;
const withinParameterLimit = (params: unknown[]) => {
  if (params.length > BOUND_PARAMETERS) throw new Error("D1_ERROR: too many SQL variables");
  return params;
};

const LIKE_PATTERN_BYTES = 50;
const BOUND_PATTERN = /\b(?:LIKE|GLOB)\s+\?/i;
const withinPatternLimit = (sql: string) => (value: Param) => {
  if (
    typeof value === "string" &&
    BOUND_PATTERN.test(sql) &&
    new TextEncoder().encode(value).length > LIKE_PATTERN_BYTES
  )
    throw new Error("D1_ERROR: LIKE or GLOB pattern too complex");
  return value;
};

/** D1 binds only these; anything else fails as D1 fails it, rather than reaching workerd changed by JSON. */
const bindable = (value: unknown): Param => {
  if (value === null || ["string", "number", "boolean"].includes(typeof value)) return value as Param;
  throw new TypeError(`D1_TYPE_ERROR: Type '${typeof value}' not supported`);
};

/** The Worker holding the binding: runs each request's statements and answers their result or D1's error. */
const RUNNER = `
async function answer({ database, op, queries = [], sql, column }, env) {
  try {
    const db = env[database];
    const bound = queries.map((query) => db.prepare(query.sql).bind(...query.params));
    const value =
      op === "batch" ? await db.batch(bound)
      : op === "exec" ? await db.exec(sql)
      : op === "first" ? await (column === undefined ? bound[0].first() : bound[0].first(column))
      : await bound[0][op]();
    return { value };
  } catch (error) {
    return { error: error.message };
  }
}

export default {
  async fetch(request, env) {
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    server.addEventListener("message", async (event) => {
      const { id, ...asked } = JSON.parse(event.data);
      server.send(JSON.stringify({ id, ...(await answer(asked, env)) }));
    });
    return new Response(null, { status: 101, webSocket: client });
  },
};
`;

import { disposeWorker } from "../../../packages/value-ledger/test-support/workerd";
import { SIGN_IN_CODE_LENGTH } from "@realms-world/identity";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Miniflare } from "miniflare";
import type { ApnsCredentials } from "./apns-push";
import type { ChatModerationApi } from "./chat/moderation-api";
import { afterAll } from "vitest";
import { unstable_readConfig } from "wrangler";

/**
 * The Worker as Cloudflare runs it, for tests: the bundle wrangler would deploy, its Durable Objects, alarms and D1 in
 * workerd, over storage that survives a restart. Only the network is faked: the email provider by the harness, which
 * keeps each sign-in code it is asked to send, and everything else by `outbound`.
 */
export const WORKER_NAME = "identity";
const OPERATOR_WORKER = "operator";
const OPERATOR_PAGE = `export default {
  async fetch(request, env) {
    const { method, given } = await request.json();
    try {
      return Response.json((await env.CHAT[method](...given)) ?? null);
    } catch (error) {
      return new Response(String(error), { status: 502 });
    }
  },
};`;
const STAGING_CONFIG = unstable_readConfig({
  config: new URL("../wrangler.jsonc", import.meta.url).pathname,
  env: "staging",
});
/** The origin the staging Worker serves, read from its wrangler config so no test repeats the hostname. */
export const ORIGIN = new URL(String(STAGING_CONFIG.vars.BASE_URL)).origin;
const EMAIL_PROVIDER = "https://api.resend.com/emails";

const directories = new Set<string>();
const workers = new Set<Miniflare>();
const temporaryDirectory = (prefix: string) => {
  const directory = mkdtempSync(join(tmpdir(), prefix));
  directories.add(directory);
  return directory;
};

afterAll(async () => {
  try {
    const disposed = await Promise.allSettled([...workers].map((worker) => disposeWorker(worker)));
    const failures = disposed.filter((result) => result.status === "rejected");
    if (failures.length)
      throw new AggregateError(
        failures.map((result) => result.reason),
        "Worker cleanup failed",
      );
  } finally {
    for (const directory of directories) rmSync(directory, { recursive: true, force: true });
  }
});

export const buildWorkerBundle = (aliases: Record<string, string> = {}): string => {
  const bundle = join(temporaryDirectory("identity-bundle-"), "bundle");
  execFileSync(
    "pnpm",
    [
      "exec",
      "wrangler",
      "deploy",
      "--dry-run",
      "--env",
      "staging",
      "--outdir",
      bundle,
      ...Object.entries(aliases).flatMap(([name, path]) => ["--alias", `${name}:${path}`]),
    ],
    {
      cwd: new URL("..", import.meta.url).pathname,
      stdio: "ignore",
    },
  );
  return bundle;
};

export const startWorker = async (options: {
  bundle: string;
  environment?: "staging" | "production";
  storage: string;
  vapid: { publicKey: string; privateKey: string };
  /** The APNs key, for an environment that pushes to the iOS app. */
  apns?: ApnsCredentials;
  outbound: (request: Request) => Response | Promise<Response>;
  launchDirectory?: (request: Request) => Response | Promise<Response>;
  clockOffset?: number;
}) => {
  const identity = {
    name: WORKER_NAME,
    modulesRoot: options.bundle,
    modules: [
      { type: "ESModule" as const, path: join(options.bundle, "test-clock.js"), contents: TEST_CLOCK },
      { type: "ESModule" as const, path: join(options.bundle, "worker.js") },
    ],
    compatibilityDate: "2026-07-30",
    compatibilityFlags: ["nodejs_compat"],
    d1Databases: { DB: "identity" },
    durableObjects: Object.fromEntries(
      Object.entries(DURABLE_OBJECTS).map(([binding, className]) => [binding, { className, useSQLite: true }]),
    ),
    r2Buckets: { SHARE_CARDS: "share-cards" },
    ratelimits: {
      DIRECTORY_RATE_LIMIT: { namespace_id: "1005", simple: { limit: 600, period: 60 } },
      PUBLIC_RATE_LIMIT: { namespace_id: "1001", simple: { limit: 1000, period: 60 } },
      CODE_RATE_LIMIT: { namespace_id: "1003", simple: { limit: 1000, period: 60 } },
    },
    bindings: {
      ENVIRONMENT: options.environment ?? "staging",
      TEST_CLOCK_OFFSET: String(options.clockOffset ?? 0),
      BASE_URL: ORIGIN,
      VERSION: { id: "workerd-test", tag: "", timestamp: "" },
      BETTER_AUTH_SECRET: "workerd-test-secret-workerd-test-secret",
      MARKETPLACE_API_URL: "https://market.test/api/marketplace",
      L2_RPC_URL: "https://starknet-mainnet.g.alchemy.com/v2/test",
      EVM_RPC_URL: "https://eth-mainnet.g.alchemy.com/v2/test",
      OPERATOR_TOKEN,
      RESEND_API_KEY: "unused",
      WEB_PUSH_VAPID_PUBLIC_KEY: options.vapid.publicKey,
      WEB_PUSH_VAPID_PRIVATE_KEY: options.vapid.privateKey,
      ...(options.apns
        ? {
            APNS_TEAM_ID: options.apns.teamId,
            APNS_KEY_ID: options.apns.keyId,
            APNS_PRIVATE_KEY: options.apns.privateKey,
          }
        : {}),
    },
    serviceBindings: {
      LAUNCH: (request: Request) => options.launchDirectory?.(request) ?? Response.json({ chains: [] }),
    },
    outboundService: async (request: Request) => {
      if (request.url !== EMAIL_PROVIDER) return options.outbound(request);
      const email = (await request.json()) as { to: string[]; text: string };
      inbox.set(email.to[0]!, email.text.match(new RegExp(`\\b\\d{${SIGN_IN_CODE_LENGTH}}\\b`))![0]);
      return Response.json({ id: "sent" });
    },
  };
  const operator = {
    name: OPERATOR_WORKER,
    modules: true as const,
    script: OPERATOR_PAGE,
    compatibilityDate: identity.compatibilityDate,
    serviceBindings: { CHAT: { name: WORKER_NAME, entrypoint: "ChatModeration" } },
  };
  const mf = new Miniflare({
    d1Persist: join(options.storage, "d1"),
    durableObjectsPersist: join(options.storage, "do"),
    r2Persist: join(options.storage, "r2"),
    workers: [identity, operator],
  });
  const moderate = async (method: string, ...given: unknown[]) => {
    const worker = await mf.getWorker(OPERATOR_WORKER);
    const response = await worker.fetch("https://operator.test", {
      method: "POST",
      body: JSON.stringify({ method, given }),
    });
    if (!response.ok) throw new Error(await response.text());
    return response.json();
  };
  const chatModeration: ChatModerationApi = {
    rooms: () => moderate("rooms") as ReturnType<ChatModerationApi["rooms"]>,
    room: (...given) => moderate("room", ...given) as ReturnType<ChatModerationApi["room"]>,
    remove: (...given) => moderate("remove", ...given) as ReturnType<ChatModerationApi["remove"]>,
    timedOut: () => moderate("timedOut") as ReturnType<ChatModerationApi["timedOut"]>,
    timeOut: (...given) => moderate("timeOut", ...given) as ReturnType<ChatModerationApi["timeOut"]>,
    liftTimeout: async (...given) => void (await moderate("liftTimeout", ...given)),
  };
  workers.add(mf);
  const inbox = new Map<string, string>();
  const signedIn = (response: { headers: { getSetCookie(): string[] } }) =>
    response.headers
      .getSetCookie()
      .map((header) => header.split(";")[0])
      .join("; ");
  /** A player in a browser, signed in with an emailed code: its session cookie and Realms id. */
  const signInWithEmailCode = async (email: string) => {
    const post = (path: string, body: unknown) =>
      mf.dispatchFetch(`${ORIGIN}${path}`, {
        method: "POST",
        headers: { origin: ORIGIN, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    await post("/api/auth/email-otp/send-verification-otp", { email, type: "sign-in" });
    const cookie = signedIn(await post("/api/auth/sign-in/email-otp", { email, otp: inbox.get(email) }));
    const session = (await (
      await mf.dispatchFetch(`${ORIGIN}/api/auth/get-session`, { headers: { cookie } })
    ).json()) as {
      user: { realmsId: string };
    };
    return { cookie, realmsId: session.user.realmsId };
  };
  return {
    mf,
    signInWithEmailCode,
    chatModeration,
    /** The last sign-in code the email provider was asked to send to this address. */
    sentCode: (email: string) => inbox.get(email),
    db: (await mf.getD1Database("DB")) as unknown as D1Database,
    dispose: async () => {
      await disposeWorker(mf);
      workers.delete(mf);
    },
    runCron: async () => (await mf.getWorker()).scheduled({ cron: "* * * * *" }),
    moveClock: async (from: number, to: number, objects: ClockedObject[], release: boolean) => {
      const response = await mf.dispatchFetch(`${ORIGIN}${TEST_CLOCK_PATH}`, {
        method: "POST",
        body: JSON.stringify({ from, to, objects, release }),
      });
      const answer = await response.text();
      if (!response.ok) throw new Error(`the test clock did not move: ${answer}`);
      return JSON.parse(answer) as ObjectClock[];
    },
  };
};

const DURABLE_OBJECTS = {
  SHARD_NOTIFIER: "ShardNotifier",
  RATING_READER: "RatingReader",
  CHAT_ROOM: "ChatRoom",
  CHAT_INBOX: "ChatInbox",
};

type TestWorker = Awaited<ReturnType<typeof startWorker>>;

interface ClockedObject {
  binding: keyof typeof DURABLE_OBJECTS;
  name: string;
}

interface ObjectClock {
  due: number | null;
  alarmsRun: number;
  running: boolean;
  now: number;
}

const ALARM_RUN_MS = 10_000;
const SETTLE_MS = 25;
const LAST_CHANCE_MS = 2_000;
const CLOCK_SLACK_MS = 50;

export const testClock = (objects: ClockedObject[]) => {
  let offset = 0;
  let worker: TestWorker | undefined;
  const now = () => Date.now() + offset;
  const moveObjects = async (to: number, release = false) => {
    const asked = Date.now() + to;
    const from = offset;
    offset = to;
    const clocks = worker ? await worker.moveClock(from, to, objects, release) : [];
    if (clocks.some((clock) => clock.now < asked - CLOCK_SLACK_MS || clock.now > now() + CLOCK_SLACK_MS))
      throw new Error("a Durable Object reads another clock than the test");
    return clocks;
  };
  const move = async (to: number, release = false) => everyObject(await moveObjects(to, release), now());
  const alarms = async () => (await moveObjects(offset)).map(({ due }) => due);
  const settled = async () => {
    const deadline = Date.now() + ALARM_RUN_MS;
    for (;;) {
      await pause(SETTLE_MS);
      const clock = await move(offset);
      if (!clock.running) return clock;
      if (Date.now() > deadline) throw new Error("a Durable Object's alarm did not finish");
    }
  };
  const jumpTo = (time: number, release = false) => move(offset + Math.max(0, time - now()), release);
  const runDueAlarm = async ({ due, alarmsRun }: ObjectClock) => {
    await jumpTo(due!, true);
    const deadline = Date.now() + ALARM_RUN_MS;
    while ((await settled()).alarmsRun === alarmsRun)
      if (Date.now() > deadline) throw new Error("a Durable Object's due alarm did not run");
  };
  const advance = async (ms: number) => {
    const until = now() + ms;
    for (let clock = await settled(); clock.due !== null && clock.due <= until; clock = await settled())
      await runDueAlarm(clock);
    await jumpTo(until);
  };
  const waitFor = async (condition: () => boolean, budgetMs: number) => {
    const deadline = now() + budgetMs;
    let lastChance = Infinity;
    while (!condition()) {
      const clock = await settled();
      if (condition()) return;
      if (now() < deadline && clock.due !== null && clock.due <= deadline) await runDueAlarm(clock);
      else if (now() < deadline) await jumpTo(deadline);
      else if (lastChance === Infinity) lastChance = Date.now() + LAST_CHANCE_MS;
      else if (Date.now() > lastChance)
        throw new Error(`${condition} was still false after ${budgetMs} ms on the test clock`);
    }
  };
  const start = async (startAt: (clockOffset: number) => Promise<TestWorker>) => {
    const started = await startAt(offset);
    worker = started;
    await settled();
    const dispose = async () => {
      worker = undefined;
      await started.dispose();
    };
    return { ...started, dispose };
  };
  return { now, advance, waitFor, start, alarms };
};

const everyObject = (clocks: ObjectClock[], now: number): ObjectClock => {
  const dues = clocks.flatMap(({ due }) => (due === null ? [] : [due]));
  return {
    due: dues.length ? Math.min(...dues) : null,
    alarmsRun: clocks.reduce((sum, { alarmsRun }) => sum + alarmsRun, 0),
    running: clocks.some(({ running }) => running),
    now,
  };
};

export const objectStorage = (storage: string, className: string, id: string) => {
  const file = join(storage, "do", `${WORKER_NAME}-${className}`, `${id}.sqlite`);
  if (!existsSync(file)) throw new Error(`${className} ${id} stored nothing`);
  return file;
};

const TEST_CLOCK_PATH = "/test-clock";

const TEST_CLOCK = `
import * as bundled from "./worker.js";
export * from "./worker.js";

const realNow = Date.now.bind(Date);
const HOLD_MS = 3_600_000;
let offset;
const startClock = (env) => {
  offset ??= Number(env.TEST_CLOCK_OFFSET);
};
Date.now = () => realNow() + (offset ?? 0);

const isHeld = (real) => real > realNow() + HOLD_MS / 2;
const testTimeOf = (real, at) => (isHeld(real) ? real - HOLD_MS : real) + at;
const realAlarmFor = (time) => (time <= Date.now() ? realNow() : time - offset + HOLD_MS);

const withShiftedAlarm = (state) => {
  const storage = new Proxy(state.storage, {
    get(target, key) {
      if (key === "setAlarm") return (time, options) => target.setAlarm(realAlarmFor(Number(time)), options);
      if (key === "getAlarm")
        return async (options) => {
          const real = await target.getAlarm(options);
          return real === null ? null : testTimeOf(real, offset);
        };
      const value = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return new Proxy(state, {
    get(target, key) {
      if (key === "storage") return storage;
      const value = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
};

const onTheTestClock = (DurableObject) =>
  class extends DurableObject {
    constructor(state, env) {
      startClock(env);
      super(state, env);
      Object.defineProperty(this, "ctx", { value: withShiftedAlarm(state) });
      this.realStorage = state.storage;
      this.alarmsRun = 0;
      this.alarmRunning = false;
    }

    async alarm(info) {
      this.alarmRunning = true;
      try {
        return await super.alarm(info);
      } finally {
        this.alarmRunning = false;
        this.alarmsRun += 1;
      }
    }

    async moveTestClock(from, to, release) {
      const real = await this.realStorage.getAlarm();
      const due = real === null ? null : testTimeOf(real, from);
      if (due !== null) {
        const next = release && due <= realNow() + to ? realNow() : isHeld(real) ? due - to + HOLD_MS : real;
        if (next !== real) await this.realStorage.setAlarm(next);
      }
      return { due, alarmsRun: this.alarmsRun, running: this.alarmRunning, now: Date.now() };
    }
  };

${Object.values(DURABLE_OBJECTS)
  .map((className) => `export const ${className} = onTheTestClock(bundled.${className});`)
  .join("\n")}

export default {
  ...bundled.default,
  scheduled(controller, env, context) {
    startClock(env);
    return bundled.default.scheduled(controller, env, context);
  },
  async fetch(request, env, context) {
    startClock(env);
    if (new URL(request.url).pathname !== "${TEST_CLOCK_PATH}") return bundled.default.fetch(request, env, context);
    const { from, to, objects, release } = await request.json();
    offset = to;
    const object = ({ binding, name }) => env[binding].get(env[binding].idFromName(name));
    return Response.json(await Promise.all(objects.map((clocked) => object(clocked).moveTestClock(from, to, release))));
  },
};
`;

/** Every migration in order, as `wrangler d1 migrations apply` would run them. */
export const migrationStatements = (): string[] => {
  const migrations = new URL("../migrations/", import.meta.url);
  return readdirSync(migrations)
    .sort()
    .map((file) => readFileSync(new URL(file, migrations), "utf8"))
    .join(";\n")
    .replace(/^--.*$/gm, "")
    .split(";")
    .map((statement) => statement.trim())
    .filter(Boolean);
};

export const newStorage = () => temporaryDirectory("identity-storage-");

const base64url = (bytes: ArrayBuffer | Uint8Array) => Buffer.from(bytes as ArrayBuffer).toString("base64url");

export const vapidKeys = async () => {
  const keys = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
  ])) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey("jwk", keys.privateKey)) as JsonWebKey;
  const raw = (await crypto.subtle.exportKey("raw", keys.publicKey)) as ArrayBuffer;
  return { publicKey: base64url(raw), privateKey: jwk.d! };
};

/** An APNs signing key as Apple issues it (a .p8 file's PEM), and its public half, which checks what was signed with it. */
export const apnsKey = async () => {
  const keys = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const der = Buffer.from((await crypto.subtle.exportKey("pkcs8", keys.privateKey)) as ArrayBuffer).toString("base64");
  const privateKey = `-----BEGIN PRIVATE KEY-----\n${der.match(/.{1,64}/g)!.join("\n")}\n-----END PRIVATE KEY-----\n`;
  // Apple names each key by its own id; a provider token is cached by it.
  const keyId = crypto.randomUUID().replaceAll("-", "").slice(0, 10).toUpperCase();
  const credentials: ApnsCredentials = { teamId: "TEAM000001", keyId, privateKey };
  return { credentials, publicKey: keys.publicKey };
};

/**
 * A phone's push keys, and `open`, which reads a push sent to them as the phone does (RFC 8291's aes128gcm), so a test
 * asserts the words a player sees.
 */
export const deviceKeys = async () => {
  const keys = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
    "deriveBits",
  ])) as CryptoKeyPair;
  const devicePublic = new Uint8Array((await crypto.subtle.exportKey("raw", keys.publicKey)) as ArrayBuffer);
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const open = async (body: ArrayBuffer): Promise<unknown> => {
    const bytes = new Uint8Array(body);
    const salt = bytes.slice(0, 16);
    const idLength = bytes[20]!;
    const serverPublic = bytes.slice(21, 21 + idLength);
    const server = await crypto.subtle.importKey("raw", serverPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
    // The Workers types spell ECDH's peer key `$public`; the test runs on Node's Web Crypto, which reads `public`.
    const ecdh = { name: "ECDH", public: server } as unknown as SubtleCryptoDeriveKeyAlgorithm;
    const shared = await crypto.subtle.deriveBits(ecdh, keys.privateKey, 256);
    const info = (label: string, ...parts: Uint8Array[]) =>
      new Uint8Array(Buffer.concat([Buffer.from(label), ...parts.map((part) => Buffer.from(part))]));
    const hkdf = async (ikm: ArrayBuffer | Uint8Array, hkdfSalt: Uint8Array, hkdfInfo: Uint8Array, length: number) =>
      crypto.subtle.deriveBits(
        { name: "HKDF", hash: "SHA-256", salt: hkdfSalt, info: hkdfInfo },
        await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]),
        length * 8,
      );
    const ikm = await hkdf(shared, auth, info("WebPush: info\0", devicePublic, serverPublic), 32);
    const key = await hkdf(ikm, salt, info("Content-Encoding: aes128gcm\0"), 16);
    const nonce = await hkdf(ikm, salt, info("Content-Encoding: nonce\0"), 12);
    const plain = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: nonce },
        await crypto.subtle.importKey("raw", key, "AES-GCM", false, ["decrypt"]),
        bytes.slice(21 + idLength),
      ),
    );
    // The last record ends with its delimiter (2) and any zero padding.
    return JSON.parse(Buffer.from(plain.slice(0, plain.lastIndexOf(2))).toString("utf8"));
  };
  return { p256dh: base64url(devicePublic), auth: base64url(auth), open };
};

export const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The operator's bearer token, as the deploy presents it. */
export const OPERATOR_TOKEN = "workerd-operator-token";

export const waitUntil = async (condition: () => boolean, timeoutMs: number) => {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() >= deadline) throw new Error(`waitUntil: ${condition} was still false after ${timeoutMs} ms`);
    await pause(100);
  }
};

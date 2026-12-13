const now = Date.parse("2026-10-16T14:30:00Z");
const probe = (id, name, status, latency_ms) => ({ id, name, status, latency_ms });
const run = (gameName, environment, status, gameId, kind = "game") => ({
  gameName,
  environment,
  kind,
  status,
  createdAt: new Date(now - gameName.length * 60_000).toISOString(),
  artifacts: { gameId },
  recovery: {
    canContinue: status === "attention",
    canDelete: kind === "game" && environment !== "madara.frontier" && status === "attention",
  },
});

const ENVIRONMENTS = {
  dev: {
    origin: "https://play.dev-realms.party",
    components: [
      probe("play", "Play", "up", 182),
      probe("herald-0x6230", "Herald · chain …6230", "up", 96),
      probe("node-0x6230", "Node head", "up", 140),
      probe("launch", "Launch service", "up", 120),
      probe("value", "Value relay", "degraded", 1420),
    ],
    phases: [{ phase: "frontier", startsAt: "2026-10-15T20:00:00Z", endsAt: "2026-10-22T20:00:00Z" }],
    slots: [
      {
        chainId: "0x6230",
        slotId: 4,
        name: "blitz-20261016-1600",
        closesAt: "2026-10-16T15:55:00Z",
        closed: false,
      },
      {
        chainId: "0x6230",
        slotId: 3,
        name: "blitz-20261016-1400",
        closesAt: "2026-10-16T13:55:00Z",
        closed: true,
      },
    ],
    runs: [
      run("test-owner-crates", "madara.blitz", "complete", 7),
      run("frontier-1760558400", "madara.frontier", "running", 1),
      run("blitz-20261016-1400", "madara.blitz", "attention", undefined),
    ],
    workers: { version: "5c1d…", revision: "7ba76ed03a0" },
    client: "7ba76ed03a0",
    shards: [{ url: "https://herald.dev-realms.party", chainId: "0x4445565f…6230" }],
  },
  production: {
    origin: "https://play.realms.party",
    components: [
      probe("play", "Play", "up", 88),
      probe("herald-mainnet", "Herald · mainnet shard", "up", 74),
      probe("launch", "Launch service", "up", 91),
      probe("value", "Value relay", "up", 230),
    ],
    phases: [{ phase: "frontier", startsAt: "2026-12-01T12:00:00.000Z", endsAt: "2027-01-20T12:00:00.000Z" }],
    slots: [],
    runs: [run("frontier-1761933600", "madara.frontier", "queued", undefined)],
    workers: { version: "a90e…", revision: "b015a52b6c9" },
    client: "b015a52b6c9",
    shards: [{ url: "https://herald.realms.party", chainId: "0x…mainnet" }],
  },
};

const audit = [
  {
    id: 1,
    at: now - 90 * 60_000,
    email: "owner@realms.world",
    environment: "dev",
    action: "Set frontier phase",
    request: "{}",
    state: "done",
    status: 200,
    response: "{}",
    removed: [],
  },
];

const chat = {
  rooms: [
    { id: "world:global", name: "Global" },
    { id: "aspect:0x6230:1:2", name: "Luminary, Season 1" },
  ],
  messages: [
    ["m3", "0xc3", "Corwin", "Anyone near the western altar?", 4],
    ["m2", "0xa1", "Aldric", "A message an operator deletes", 9],
    ["m1", "0xa1", "Aldric", "Another message by the same player", 12],
  ].map(([id, realmsId, name, text, minutes]) => ({ id, realmsId, name, text, at: now - minutes * 60_000 })),
  timedOut: [],
};

const chatAct = (verb, { id, realmsId, hours }) => {
  if (verb === "time-out") {
    const { name } = chat.messages.find((message) => message.realmsId === realmsId) ?? { name: "Aldric" };
    const timedOut = { realmsId, name, until: now + hours * 60 * 60_000 };
    chat.timedOut = [timedOut];
    return [`Time out a player in chat, ${hours} h`, { until: timedOut.until }];
  }
  if (verb === "lift-timeout") {
    chat.timedOut = [];
    return ["Lift a player's chat timeout", { lifted: realmsId }];
  }
  const isRemoved = (message) => (id ? message.id === id : message.realmsId === realmsId);
  const removed = chat.messages.filter(isRemoved);
  chat.messages = chat.messages.filter((message) => !isRemoved(message));
  return [id ? "Delete a chat message" : "Delete a player's chat messages", { removed }];
};

const json = (value, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
const ok = (value) => ({ ok: true, value });

const games = (environment) => {
  const env = ENVIRONMENTS[environment];
  return {
    environment,
    origin: env.origin,
    status: ok({ checkedAt: Math.floor(now / 1000), components: env.components }),
    calendar: ok(env.phases),
    slots: ok(env.slots),
    runs: ok(env.runs),
  };
};

const deploys = (environment) => {
  const env = ENVIRONMENTS[environment];
  return {
    environment,
    workers: ok(env.workers),
    client: ok(env.client),
    shards: ok(env.shards),
    commands: {
      box: `pnpm run deploy ${environment}`,
      cloudflare: `pnpm run deploy:cloudflare ${environment} "$HOME/.realms-${environment}"`,
    },
  };
};

/** A write as the Worker answers it, with the audit row it leaves. */
const write = (environment, route, body) => {
  const env = ENVIRONMENTS[environment];
  const [first, ...rest] = route;
  let action = route.join(" ");
  let answer = { status: "queued" };
  if (first === "chat") [action, answer] = chatAct(rest[0], body);
  if (first === "slots" && rest.length === 0) {
    env.slots.unshift({
      chainId: "",
      slotId: env.slots.length + 1,
      name: body.name,
      closesAt: body.closesAt,
      closed: false,
    });
    action = "Open Blitz slot";
  }
  if (first === "calendar") {
    env.phases = [...env.phases.filter((entry) => entry.phase !== rest[0]), { phase: rest[0], ...body }];
    action = `Set ${rest[0]} phase`;
  }
  if (first === "runs" || first === "results") {
    const [, name, verb] = rest;
    const target = env.runs.find((entry) => entry.gameName === name);
    if (verb === "delete") env.runs = env.runs.filter((entry) => entry !== target);
    else if (target) Object.assign(target, { status: "queued", recovery: { canContinue: false } });
    action = `${verb} ${first} ${name}`;
  }
  audit.unshift({
    id: audit.length + 1,
    at: Date.now(),
    email: "owner@realms.world",
    environment,
    action,
    request: JSON.stringify(body ?? null),
    state: "done",
    status: 202,
    response: JSON.stringify(answer),
    removed: answer.removed ?? [],
  });
  return json(answer, 202);
};

// Each environment has its own admin; the lab plays either, named by `?environment=`, and links to the other.
const environment = new URLSearchParams(location.search).get("environment") === "production" ? "production" : "dev";
const other = environment === "dev" ? "production" : "dev";

window.fetch = async (input, init = {}) => {
  const path = new URL(input, location.href).pathname;
  const method = init.method ?? "GET";
  if (path === "/api/session")
    return json({
      email: "owner@realms.world",
      environment,
      other: { environment: other, url: `?environment=${other}` },
    });
  if (path === "/api/audit") return json({ actions: audit.filter((row) => row.environment === environment) });
  if (path === "/api/games") return json(games(environment));
  if (path === "/api/chat") {
    const id = new URL(input, location.href).searchParams.get("room") ?? chat.rooms[0].id;
    const { messages, timedOut } = chat;
    return json({
      rooms: ok(chat.rooms),
      room: ok({ id, messages }),
      timedOut: ok(timedOut),
      timeoutHours: [1, 24, 168, 720],
      removalLimit: 100,
    });
  }
  if (path === "/api/deploys") return json(deploys(environment));
  if (method !== "GET" && path.startsWith("/api/actions/"))
    return write(
      environment,
      path.slice("/api/actions/".length).split("/"),
      init.body ? JSON.parse(init.body) : undefined,
    );
  return json({ error: "Not Found" }, 404);
};

import { RESOURCE_PRECISION, aspects } from "@bibliothecadao/types";
import type { HeraldAspectRosterMember } from "@bibliothecadao/eternum/game-sync";
import productionRelease from "../../../../deploy/release/production.json";
import {
  HISTORY_PAGE_DEFAULT,
  HISTORY_PAGE_LIMIT,
  QUERY_PAGE_DEFAULT,
  QUERY_PAGE_LIMIT,
  ROSTER_PAGE_DEFAULT,
  ROSTER_PAGE_LIMIT,
  SNAPSHOT_ROW_LIMIT,
  STATS_CACHE_SECONDS,
  STREAMS_PER_ADDRESS,
} from "../../../../packages/core/src/sync/herald-http-limits";
import { HERALD_ROUTES, HERALD_STREAM, type HeraldRouteName } from "../../../../packages/core/src/sync/herald-routes";
import { aspectMeaning } from "../../../game/src/ui/design-system/icon-meaning";

export interface PublicRouteSpec {
  readonly method: "GET" | "POST" | "WebSocket";
  readonly base: "herald" | "stream" | "rpc";
  readonly path: string;
  readonly params: string;
  readonly returns: string;
}

const heraldUrl = productionRelease.public_herald_url;
const streamUrl = heraldUrl.replace(/^http/, "ws");
const rpcUrl = productionRelease.public_rpc_url;
const rpcPath = new URL(rpcUrl).pathname;
const aspectMapLiteral = `{ ${aspects.map((aspect) => `${aspect.id}: "${aspect.name}"`).join(", ")} }`;
const aspectListLine = aspects.map((aspect) => `${aspect.id} = ${aspect.name}`).join(", ");
const sampleAspectId = aspects[1].id;
const precisionText = RESOURCE_PRECISION.toLocaleString("en-US");
const statsCacheText = STATS_CACHE_SECONDS.toLocaleString("en-US");
const gloryUnitNote = `season-total decimal string scaled by ${precisionText} — divide by ${precisionText} for whole Glory`;
const ROSTER_MEMBER_FIELDS = {
  rank: "rank",
  entity_id: "entity_id",
  realm_id: "realm_id",
  owner: "owner",
  glory: `glory as ${gloryUnitNote}`,
  ancient_seal: "ancient_seal (whether the owner holds the Ancient Seal in that game)",
  eternal_glory: `eternal_glory as the owner's Glory across all seasons, a decimal string scaled by ${precisionText}`,
} satisfies Record<keyof HeraldAspectRosterMember, string>;

export const SNAPSHOT_MODELS = [
  "AspectHyperstructure",
  "AspectMembers",
  "AspectActivity",
  "HomeAspect",
  "RaceMember",
  "RaceResult",
  "ExplorerTroops",
  "DeepArmy",
  "DeepSite",
  "GarrisonSlot",
  "AltarMinutes",
  "BoonDay",
  "Seal",
  "Structure",
] as const;

export const LEADERBOARD_RULE =
  "Calling /games/:id/leaderboard on a Season 1 game returns 404 season_one_ranks_aspects, so read /games/:id/aspects/:aspect_id/members instead.";

export const RATE_ETIQUETTE = [
  `Most Herald routes set Cache-Control: no-store (/games/:id/stats sets public, max-age=${STATS_CACHE_SECONDS}), so cache responses on your side for at least 60 seconds (or 1 hour for dashboards and spreadsheets).`,
  `Pass ?models=... (or ?actor=...) on /snapshot: without ?actor, a read naming no models is refused (400 snapshot_models_required), and one over ${SNAPSHOT_ROW_LIMIT.toLocaleString("en-US")} rows too (413 snapshot_too_large).`,
  `Use the maximum page size (limit=${ROSTER_PAGE_LIMIT} on /members, limit=${HISTORY_PAGE_LIMIT} on /history) and page sequentially rather than firing dozens of concurrent requests.`,
  "A filter a route cannot apply is refused with a 400 that names it, never ignored: read the error's fields before retrying.",
  "Read one model's rows from /query, a page at a time: pass each page's next as after=, and stop when it is null. Over its budget it answers 429 with Retry-After in seconds.",
  "/history pages by cursor: pass each page's next_cursor as before= for the next older page, and stop when it is null. It takes no offset and returns no total; /games/:id/stats counts transactions, tiles explored and battles.",
  "Subscribe to GET /games/updates (SSE) instead of polling /games every second.",
  `Subscribe to the game's stream instead of polling /snapshot: name the models you show with ?models= and Herald sends their rows once, then only what changes. Herald builds one first answer at a time for an address, so streams opened together wait their turn. One address holds at most ${STREAMS_PER_ADDRESS.toLocaleString("en-US")} streams (429 too_many_streams). On a public site, read the stream once on your server and share it with your visitors.`,
  "When your stream drops, reconnect and send back the epoch and seq of the last message you read: Herald sends only what you missed, or a new snapshot if you were away too long.",
  "Do not scan tens of thousands of historical blocks over RPC from a browser; read Herald's folded /snapshot and /history routes instead.",
] as const;

const HERALD_WORDS: Record<HeraldRouteName, Pick<PublicRouteSpec, "params" | "returns"> | "undocumented"> = {
  directory: {
    params: "optional ?player=0x...",
    returns:
      "confirmed_block, world_address, and games[] (game_id, name, mode, status, player_count, settled_realms_count, aspect_members, aspect_race, clock)",
  },
  manifest: {
    params: "none",
    returns: "version, chainId, rpcUrl, and contracts.games",
  },
  health: {
    params: "none",
    returns:
      "confirmed_block, decoded_models, service, success, undecodable_events, and stopped_games when a game could not be read",
  },
  snapshot: {
    params:
      "?models=Name1,Name2, optional &actor=0x... (what that player sees), &owner=0x... (what that player holds); every model named must be one an owner can hold, or the read is refused",
    returns: "game_id, confirmed_block, and models[] with hex-encoded row values",
  },
  query: {
    params: `?model=Name, optional key fields or one indexed field of that model (&entity_id=...), &limit=1..${QUERY_PAGE_LIMIT} (default ${QUERY_PAGE_DEFAULT}), &after=<next>`,
    returns: "block, rows[] with hex-encoded values, and next (null on the last page)",
  },
  entry: {
    params: "?models=Name1,Name2 (every model when absent), optional ?actor=0x... and &visit=0x...",
    returns:
      'array of initial stream messages (hello, one snapshot per model, snapshot_end, then any newer changes); to continue live, open the stream with the same models and player and, after its hello, send {"type":"resume"} with the last message\'s epoch and seq',
  },
  aspectMembers: {
    params: `?limit=1..${ROSTER_PAGE_LIMIT} (default ${ROSTER_PAGE_DEFAULT})&offset=0`,
    returns: `total, limit, offset, and members[] (${Object.values(ROSTER_MEMBER_FIELDS).join(", ")})`,
  },
  history: {
    params: `?model=StoryEvent or BattleEvent, optional &story=..., optional one of &owner=0x..., &entity_id=... or &aspect=..., &limit=1..${HISTORY_PAGE_LIMIT} (default ${HISTORY_PAGE_DEFAULT}), &before=<next_cursor>`,
    returns: "complete_through_block, limit, next_cursor (null on the oldest page), and items[] newest first",
  },
  site: {
    params: "decimal site entity_id in path",
    returns: "ExpeditionSite row or 404 unknown_site",
  },
  stats: {
    params: "none",
    returns: `game_id, players, realms, tiles_explored, battles, and transactions ({ total, days: [{ day, transactions }] }); Cache-Control: public, max-age=${STATS_CACHE_SECONDS} (${statsCacheText}s)`,
  },
  directoryUpdates: {
    params: "Server-Sent Events stream",
    returns: "data: changed whenever the game directory updates",
  },
  dayRanks: {
    params: "closed day number in path",
    returns: "closed Frontier day ranks (404 until the day closes)",
  },
  review: {
    params: "optional ?actor=0x... and &visit=0x...",
    returns:
      "the finished game's frozen rows within that reader's scope, as its live stream held them: a spectator's without ?actor (404 while the game is live)",
  },
  schema: "undocumented",
  giftSeals: "undocumented",
  leaderboard: "undocumented",
  stories: "undocumented",
};

const heraldRoutes = (Object.keys(HERALD_WORDS) as HeraldRouteName[]).flatMap((name): PublicRouteSpec[] => {
  const words = HERALD_WORDS[name];
  return words === "undocumented" ? [] : [{ method: "GET", base: "herald", path: HERALD_ROUTES[name].path, ...words }];
});

const STREAM_ROUTE: PublicRouteSpec = {
  method: "WebSocket",
  base: "stream",
  path: HERALD_STREAM.path,
  params:
    '?models=Name1,Name2 (every model when absent), optional ?actor=0x... (what that player sees); after hello, send {"type":"resume","epoch":"","seq":0}',
  returns:
    "hello, one snapshot message per model (model, rows[]), snapshot_end, then diff (set[], del[], preconfirmed) and head (block, timestamp) messages; seq never goes down, and changes of the block being built repeat the seq of snapshot_end, so apply every message; without ?actor, models kept per realm or army carry only the rows a spectator sees, so read those from /query",
};

export const PUBLIC_ROUTES: readonly PublicRouteSpec[] = [
  ...heraldRoutes,
  STREAM_ROUTE,
  {
    method: "POST",
    base: "rpc",
    path: rpcPath,
    params: "JSON-RPC 2.0 body (e.g. starknet_blockNumber, starknet_getBlockWithTxHashes)",
    returns: "standard Starknet JSON-RPC response",
  },
];

export const routeUrl = ({ base, path }: PublicRouteSpec) =>
  ({ herald: `${heraldUrl}${path}`, stream: `${streamUrl}${path}`, rpc: rpcUrl })[base];

const snapshotModelsList = SNAPSHOT_MODELS.join(", ");

const routesTable = PUBLIC_ROUTES.map(
  (route) => `${route.method} ${route.path} | ${route.params} | ${route.returns}`,
).join("\n");

export const buildAgentPrompt = (routes: readonly PublicRouteSpec[]) => {
  const routeLines = routes.map(
    (route) => `- ${route.method} ${routeUrl(route)} (${route.params}) -> ${route.returns}`,
  );
  return [
    "You are helping me read public Realms: Frontier onchain game data. All data is read-only and public; no API key, wallet, or account is needed.",
    "",
    "Base URLs (CORS enabled for browsers; send a standard User-Agent header if using Python urllib):",
    `- Herald HTTP API: ${heraldUrl}`,
    `- Shard Starknet JSON-RPC: ${rpcUrl}`,
    "",
    "Finding the active game_id:",
    `- Call GET ${heraldUrl}/games first.`,
    "- Pick the game whose name matches /^frontier-\\d+$/ for the season game.",
    "",
    `Faction IDs (the data calls a Faction an aspect): ${aspectListLine}.`,
    "",
    "Units and encoding:",
    `- Snapshot row numbers are hex strings ("0x..."). Parse with BigInt(value) and divide raw resource, troop, or Glory amounts by ${precisionText} (10^9).`,
    `- /games/:id/aspects/:aspect_id/members returns glory as a ${gloryUnitNote} (for example, "${10 * RESOURCE_PRECISION}" is 10 Glory).`,
    "- History item.value.timestamp values are Unix timestamps in seconds (hex or decimal string).",
    `- Useful /snapshot models: ${snapshotModelsList}.`,
    "",
    "Public routes:",
    ...routeLines,
    "",
    "Rate limits and caching etiquette:",
    ...RATE_ETIQUETTE.map((rule) => `- ${rule}`),
    "",
    "What NOT to do:",
    "- Read-only only: never send write calls, transactions, or mutations.",
    "- Never ask for private keys, API keys, or private endpoints.",
    `- ${LEADERBOARD_RULE}`,
    "",
    "Example questions you can answer for me:",
    "1. Show the top Glory earners per Faction this season.",
    "2. Show my Faction's standing (hyperstructure height, member count, top 10 Glory).",
    "3. Export all Faction rosters as a CSV.",
    "4. Count realms created per UTC day.",
    "",
    "My question: Show the top Glory earners per Faction this season.",
  ].join("\n");
};

export const PUBLIC_DATA = {
  heraldUrl,
  rpcUrl,
  aspectsCount: String(aspects.length),
  aspects: aspects.map((aspect) => ({
    id: String(aspect.id),
    name: aspect.name,
    icon: aspectMeaning(aspect.id),
  })),
  limits: {
    rosterDefault: String(ROSTER_PAGE_DEFAULT),
    rosterMax: String(ROSTER_PAGE_LIMIT),
    queryDefault: String(QUERY_PAGE_DEFAULT),
    queryMax: String(QUERY_PAGE_LIMIT),
    historyDefault: String(HISTORY_PAGE_DEFAULT),
    historyMax: String(HISTORY_PAGE_LIMIT),
  },
  streamsPerAddress: STREAMS_PER_ADDRESS.toLocaleString("en-US"),
  streamUrl,
  snapshotModelsList,
  gloryUnitNote,
  leaderboardRule: LEADERBOARD_RULE,
  rateEtiquette: RATE_ETIQUETTE.join("\n"),
  routesTable,
  agentPrompt: buildAgentPrompt(PUBLIC_ROUTES),
  snippets: {
    gamesCurl: `curl -sS ${heraldUrl}/games`,
    gamesJs: `const directory = await fetch("${heraldUrl}/games").then((r) => r.json());
const season = directory.games.find((g) => /^frontier-\\d+$/.test(g.name)) ?? directory.games[0];
console.log(season.game_id, season.name, season.status, season.aspect_race);`,
    manifestCurl: `curl -sS ${heraldUrl}/manifest`,
    manifestJs: `const manifest = await fetch("${heraldUrl}/manifest").then((r) => r.json());
console.log(manifest.chainId, manifest.rpcUrl, manifest.contracts.games);`,
    healthCurl: `curl -sS ${heraldUrl}/health`,
    healthJs: `const health = await fetch("${heraldUrl}/health").then((r) => r.json());
console.log(health.confirmed_block, health.success);`,
    snapshotCurl: `curl -sS "${heraldUrl}/games/1/snapshot?models=AspectHyperstructure,AspectActivity,DeepSite"`,
    snapshotJs: `const models = "AspectHyperstructure,AspectActivity,DeepSite";
const snap = await fetch(\`${heraldUrl}/games/1/snapshot?models=\${models}\`).then((r) => r.json());
for (const entry of snap.models) console.log(entry.model, entry.rows.length);`,
    queryCurl: `curl -sS "${heraldUrl}/games/1/query?model=DeepSite&limit=${QUERY_PAGE_DEFAULT}"`,
    queryJs: `const rows = [];
let after = "";
do {
  const url = \`${heraldUrl}/games/1/query?model=DeepSite&limit=${QUERY_PAGE_LIMIT}\${after}\`;
  const page = await fetch(url).then((r) => r.json());
  rows.push(...page.rows);
  after = page.next ? \`&after=\${encodeURIComponent(page.next)}\` : "";
} while (after);
console.log(rows.length);`,
    streamJs: `let rows = new Map();
let last = { epoch: "", seq: 0 };

function subscribe() {
  const snapshot = new Map();
  const socket = new WebSocket("${streamUrl}/games/1?models=AspectHyperstructure,DeepSite");
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.type === "hello") return socket.send(JSON.stringify({ type: "resume", ...last }));
    if (message.type === "snapshot") {
      for (const row of message.rows) snapshot.set(message.model + row.key, row.value);
      return;
    }
    if (message.type === "snapshot_end") rows = snapshot;
    if (message.type === "diff") {
      for (const row of message.set) rows.set(row.model + row.key, row.value);
      for (const row of message.del) rows.delete(row.model + row.key);
    }
    last = { epoch: message.epoch, seq: message.seq };
    if (message.type === "head" && !message.preconfirmed) console.log(message.block, rows.size);
  };
  socket.onclose = () => setTimeout(subscribe, 1_000);
}

subscribe();`,
    membersCurl: `curl -sS "${heraldUrl}/games/1/aspects/${sampleAspectId}/members?limit=${ROSTER_PAGE_DEFAULT}&offset=0"`,
    membersJs: `const roster = await fetch(
  "${heraldUrl}/games/1/aspects/${sampleAspectId}/members?limit=${ROSTER_PAGE_DEFAULT}&offset=0",
).then((r) => r.json());
console.log(roster.total, roster.members);`,
    historyCurl: `curl -sS "${heraldUrl}/games/1/history?model=StoryEvent&story=RealmCreatedStory&limit=${HISTORY_PAGE_DEFAULT}"`,
    historyJs: `const url = "${heraldUrl}/games/1/history?model=StoryEvent&story=RealmCreatedStory&limit=${HISTORY_PAGE_DEFAULT}";
const page = await fetch(url).then((r) => r.json());
const older = page.next_cursor && (await fetch(\`\${url}&before=\${page.next_cursor}\`).then((r) => r.json()));
console.log(page.complete_through_block, page.items.length, older?.items.length ?? 0);`,
    siteCurl: `curl -sS "${heraldUrl}/games/1/sites/1"`,
    siteJs: `const response = await fetch("${heraldUrl}/games/1/sites/1");
console.log(response.status, await response.json());`,
    rpcCurl: `curl -sS -X POST ${rpcUrl} \\
  -H "Content-Type: application/json" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"starknet_blockNumber","params":[]}'`,
    rpcJs: `const rpc = (method, params) =>
  fetch("${rpcUrl}", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  }).then((r) => r.json());

const head = await rpc("starknet_blockNumber", []);
const latest = await rpc("starknet_getBlockWithTxHashes", ["latest"]);
console.log(head.result, latest.result.block_number, latest.result.transactions.length);`,
    recipeStanding: `const HERALD = "${heraldUrl}";
const ASPECTS = ${aspectMapLiteral};
const myAspect = ${sampleAspectId};

const dir = await fetch(\`\${HERALD}/games\`).then((r) => r.json());
const game = dir.games.find((g) => /^frontier-\\d+$/.test(g.name)) ?? dir.games[0];
const top = await fetch(\`\${HERALD}/games/\${game.game_id}/aspects/\${myAspect}/members?limit=10&offset=0\`).then((r) =>
  r.json(),
);

console.log(
  JSON.stringify(
    {
      game: game.name,
      status: game.status,
      aspect: ASPECTS[myAspect],
      height: game.aspect_race.heights[String(myAspect)],
      finish_height: game.aspect_race.finish_height,
      members: game.aspect_members[String(myAspect)],
      top_members: top.members,
    },
    null,
    2,
  ),
);`,
    recipeCsv: `const HERALD = "${heraldUrl}";
const ASPECTS = ${aspectMapLiteral};

const dir = await fetch(\`\${HERALD}/games\`).then((r) => r.json());
const game = dir.games.find((g) => /^frontier-\\d+$/.test(g.name)) ?? dir.games[0];

const rows = ["aspect,rank,owner,realm_id,glory"];
for (const [id, name] of Object.entries(ASPECTS)) {
  for (let offset = 0; ; offset += ${ROSTER_PAGE_LIMIT}) {
    const page = await fetch(
      \`\${HERALD}/games/\${game.game_id}/aspects/\${id}/members?limit=${ROSTER_PAGE_LIMIT}&offset=\${offset}\`,
    ).then((r) => r.json());
    for (const m of page.members) {
      rows.push(\`\${name},\${m.rank},\${m.owner},\${m.realm_id},\${m.glory}\`);
    }
    if (offset + page.limit >= page.total) break;
  }
}

console.log(rows.join("\\n"));`,
    recipeRealmsPerDay: `const HERALD = "${heraldUrl}";

const dir = await fetch(\`\${HERALD}/games\`).then((r) => r.json());
const game = dir.games.find((g) => /^frontier-\\d+$/.test(g.name)) ?? dir.games[0];

const counts = {};
const realms = \`\${HERALD}/games/\${game.game_id}/history?model=StoryEvent&story=RealmCreatedStory&limit=${HISTORY_PAGE_LIMIT}\`;
for (let before = ""; ; ) {
  const page = await fetch(before ? \`\${realms}&before=\${before}\` : realms).then((r) => r.json());
  for (const item of page.items) {
    const day = new Date(Number(BigInt(item.value.timestamp)) * 1000).toISOString().slice(0, 10);
    counts[day] = (counts[day] ?? 0) + 1;
  }
  if (!page.next_cursor) break;
  before = page.next_cursor;
}

console.log(JSON.stringify(counts, null, 2));`,
  },
} as const;

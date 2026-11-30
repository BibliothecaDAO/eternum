import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import type { JoinedShare } from "@realms-world/identity";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { LAB_GUARDIAN, LAB_SESSION } from "@/shell/lab/app-lab-fixtures";
import { answerLabChat } from "@/shell/lab/lab-chat";
import { gameChatZoneId } from "@/ui/features/world/containers/hud-chat-window";
import { L2_LEDGER, l2Provider } from "@/runtime/l2-rpc";
import { getShardRpcProvider } from "@/utils/shard-rpc-provider";
import {
  dayOf,
  equippedRealmSkin,
  fragmentsSold,
  frontierCalendarOf,
  holdsWonder,
  nativeGameModeOfFamily,
  raceSeasonDaysOf,
  readExpeditionRules,
  realmSkinEnabled,
  visibleFragmentsBalance,
} from "@bibliothecadao/eternum";
import {
  compareAspectMembers,
  NativeFactStore,
  ordinaryHash,
  questBonusPercent,
  raceFinishHeight,
  triumphPercentsOf,
  type PlayFrame,
} from "@bibliothecadao/eternum/game-client";
import {
  deriveGameSyncScope,
  type HeraldAspectRace,
  type HeraldFrontierLeaderboardEntry,
  type HeraldHistoryEvent,
  rowInGameSyncScope,
  scopeInputKeys,
} from "@bibliothecadao/eternum/game-sync";
import {
  aspects,
  catalogAspectId,
  seasonGameName,
  type AspectId,
  type NativeWorldBindings,
  type WorldChatMessage,
} from "@bibliothecadao/types";
import type { AccountInterface, Call } from "starknet";

import { LAB_CHAIN_ID } from "./lab-shard";

import { releaseLine } from "../../../../../packages/core/src/test-support/releases";
import {
  nativeFactModels,
  nativeFactSchemaIdentity,
  nativeIdentifiers,
  type NativeModelName,
} from "../../../../../contracts/l3/world-native/schema/client.gen";

/** The lab game's shard: listed in the tab's directory, served by the tab's Herald, never reached on the network. */
export const LAB_GAME = {
  chainId: LAB_CHAIN_ID,
  gameId: 1,
  family: nativeIdentifiers.family.FRONTIER,
  url: "https://herald.lab.invalid",
} as const;
/** The lab game's end: a month of chain seconds, so a session never sees it close. */
export const LAB_GAME_ENDS_AT = 30 * 86_400;
export const LAB_LINKED_WALLET = "0x456";
/** The lab shard's node and its account class, as its manifest names them. */
const LAB_SHARD_RPC = "https://rpc.lab.invalid";
const LAB_ACCOUNT_CLASS = "0x2";
/** The lab shard's one gas bound, as its manifest names it. */
const LAB_L2_GAS_BOUND = "0x47868c00";

/** A fact as Herald carries it: its model, its key, its wire value (null deletes the row). */
export type LabFact = { model: string; key: string; value: unknown };

/** A command the game signed, as the lab read it off the play call: its variant and its fields, in ABI order. */
export type LabCommand = { kind: string; fields: Record<string, string>; span: string[] };

export interface LabScenario {
  /** The game the route opens on: every fact Herald's snapshot carries. */
  store: NativeFactStore;
  /** The chain clock's first second; it runs on with the wall clock from there. */
  startsAt: number;
  /** The player the lab's account signs as. */
  player: string;
  /** The tile the map opens on, as the doorway opens it on the player's site (contract coordinates). */
  opensOn: { col: number; row: number };
  /** The facts the chain writes for a command, as the game's contract would apply it; none for one it ignores. */
  answer: (command: LabCommand, chain: NativeFactStore, now: number) => LabFact[];
  /** The game's history, newest first, on the lab's clock: Herald serves each event once its time has come. */
  history?: HeraldHistoryEvent[];
  /** Sites Herald holds outside the player's scope (wire rows), served only by its site read: fights far from them. */
  farSites?: Record<string, unknown>[];
  /** The lab second before which Herald's history holds its answers back (a slow Herald); none: it answers at once. */
  historyAnswersAt?: number;
  /** The season board's realms, as Herald ranks them; none: the board cannot be read, as an offline shard's. */
  board?: HeraldFrontierLeaderboardEntry[];
  /** What the player's device holds as the game starts (its storage); set once at the start, never on a reload. */
  startDevice?: () => void;
  /** The payout wallet the player's account has linked, used by withdrawals; none: the lab player has none. */
  wallet?: string;
  /** The player enters from the home page's game card, as one not yet settled does; otherwise on the map. */
  entersFromHome?: boolean;
  /** The link the player's account came by, as identity answers it; none: no link brought the account. */
  joined?: JoinedShare;
  /**
   * Herald serves each selection its scope alone, as a live shard does: the player's own expedition, and another
   * player's realm and armies only on a visit. None: the lab's game is all the player's to see.
   */
  scoped?: boolean;
  /** The chat's history by room, as the chat server answers it; none: every room is empty. */
  chat?: (zoneId: string) => readonly WorldChatMessage[];
}

interface LabChainRecord {
  /** Every command the game signed, in order, with the facts the lab answered it with. */
  sent: { hash: string; command: LabCommand; answered: LabFact[]; before: (Record<string, unknown> | null)[] }[];
  rejected: {
    hash: string;
    command: LabCommand;
    at: number;
    error: { name: string; message: string; stack?: string };
  }[];
  /** How many stream sockets the game opened to the lab's Herald since this page loaded. */
  streams: number;
  /** The stream goes silent, as a slept phone's does: its socket stays open and nothing more comes on it. */
  silence: () => void;
  /** The chain writes these rows in its next block, as its own tick would (the lab's stand-in for time passing in the game). */
  writeBlock: (facts: LabFact[]) => void;
  /** Each scope the lab's Herald served, in order: its selection and the structures and armies it carried. */
  scopes: { actor: string | null; visit: string | null; structures: number[]; armies: number[] }[];
}

declare global {
  interface Window {
    __labChain?: LabChainRecord;
  }
}

/** A row as Herald carries it on the wire: its bigints as decimal strings. */
export const wire = (value: unknown): Record<string, unknown> =>
  JSON.parse(JSON.stringify(value, (_, field) => (typeof field === "bigint" ? field.toString() : field)));

/**
 * A row's key as Herald carries it: its key fields' felts joined by ":". The store names a row by its decoded key, where
 * an enum key field (an army's running relic is keyed by its kind) is its variant's name; on the wire it is the
 * variant's index.
 */
const wireKey = (model: NativeModelName, key: string): string => {
  const fields = nativeFactModels[model].keys.map(
    (field) => nativeFactModels[model].fields[field as never],
  ) as unknown[];
  return key
    .split(":")
    .map((part, index) => {
      const type = fields[index];
      if (typeof type !== "object" || type === null || !("enum" in type)) return part;
      const variant = (type.enum as readonly string[]).indexOf(part);
      if (variant === -1) throw new Error(`${model} has no ${part} in its key`);
      return String(variant);
    })
    .join(":");
};

/** Every row of a store as Herald carries it. */
export const rowsOf = (store: NativeFactStore): LabFact[] =>
  (Object.keys(nativeFactModels) as NativeModelName[]).flatMap((model) =>
    [...store.entries(model)].map(([key, value]) => ({ model, key: wireKey(model, key), value: wire(value) })),
  );

/**
 * The rows a selection's scope holds, as Herald derives it from the same facts (deriveGameSyncScope over the chain's
 * own rows, then rowInGameSyncScope): the player's expedition, and a visited player's realm and armies.
 */
const scopedRowsOf = (store: NativeFactStore, actor: string | undefined, visit: string | undefined, now: number) => {
  const gameId = LAB_GAME.gameId;
  const scope = deriveGameSyncScope(
    actor,
    now,
    readExpeditionRules(store, gameId),
    (model, spacing, keys) => {
      const selected = new Set(keys);
      return [...store.inGame(model, gameId)]
        .filter((row) =>
          scopeInputKeys(model, row as Record<string, unknown>, spacing).some((key) => selected.has(key)),
        )
        .map((row) => ({ value: row as Record<string, unknown> }));
    },
    visit,
  );
  return (Object.keys(nativeFactModels) as NativeModelName[]).flatMap((model) =>
    [...store.entries(model)]
      .filter(([, value]) => rowInGameSyncScope(model, value as Record<string, unknown>, scope))
      .map(([key, value]) => ({ model, key: wireKey(model, key), value: wire(value) })),
  );
};

/**
 * Plays the game route on a fixture, in this tab only: the directory lists the lab shard, its Herald's socket is
 * answered here (the snapshot, the player's scope, a head each second), the player is signed in with an empty chat, and their account's signed
 * commands are recorded and answered by the scenario as the chain would apply them. Everything past the network is the
 * game's own: its client, scenes, input and HUD. Installed once per page load; the chain's clock started at `startedAt`
 * (wall time), so a reload of the game goes on where the chain stood, its commands' answers gone with the page.
 */
export const installLabChain = (makeScenario: () => LabScenario, startedAt: number): Promise<LabScenario> =>
  // One install per page, and every caller waits for all of it: a route that sees an install begun (the map's own route
  // after /lab/game, or a route's effect run twice) must not open the game before the tab answers its directory.
  (installing ??= installOnce(makeScenario, startedAt));

/** The blocks the lab has written on its own, for their transaction hashes. */
let blocksWritten = 0;

/** This page's install of the chain, begun or done. */
let installing: Promise<LabScenario> | undefined;

const installOnce = async (makeScenario: () => LabScenario, startedAt: number): Promise<LabScenario> => {
  // Building a scenario seats its fixture's player, so it is built only here, once, never over the lab's signing account.
  const scenario = makeScenario();
  const record: LabChainRecord = {
    sent: [],
    rejected: [],
    streams: 0,
    silence: () => herald.silence(),
    writeBlock: (facts) => herald.apply(`0xlab${(blocksWritten += 1)}`, facts.map(keyedAsHeldOnChain)),
    scopes: [],
  };
  window.__labChain = record;
  const { nativeBindings } = await import("@/runtime/world/native-bindings");
  const chain = chainOf(scenario);
  const now = () => scenario.startsAt + Math.floor((Date.now() - startedAt) / 1000);
  const events = new Set(nativeBindings.events.map((event) => event.name));
  const herald = new LabHerald(
    chain,
    events,
    now,
    () => (record.streams += 1),
    scenario.scoped === true,
    (served) => record.scopes.push(served),
  );
  answerDirectory(
    chain,
    now,
    () => herald.confirmedBlock(),
    (url) => answerHeraldRead(url, scenario, chain, now, herald.confirmedBlock()),
    () => playerState(chain, scenario.player),
    // The home page's entry reads the game's clock against the wall clock, as a live chain's runs with it: a game
    // entered from there has its clock in wall seconds, the lab chain's offset from it added.
    scenario.entersFromHome ? Math.floor(startedAt / 1000) - scenario.startsAt : 0,
  );
  answerAccountJoin(LAB_SHARD_RPC, LAB_ACCOUNT_CLASS);
  answerHeraldSocket(herald);
  answerLedgerReads(now);
  answerLabChat({ gameRooms: [gameChatZoneId(LAB_GAME.chainId, LAB_GAME.gameId)], history: scenario.chat });
  signInLabPlayer(scenario.wallet, scenario.joined ?? null);
  seatPlayer(labAccount(scenario, chain, nativeBindings, record, herald, now, events));
  return scenario;
};

/**
 * The chain's own state, keyed as its Herald serves each row: the snapshot, the scope and every answer agree. The chain
 * holds every row, so a row it lacks is absent (a realm with no wheat production makes none), as the client's store
 * knows once Herald's snapshot is complete.
 */
export const chainOf = (scenario: LabScenario): NativeFactStore => {
  const chain = new NativeFactStore();
  chain.applyFacts(rowsOf(scenario.store) as never);
  chain.setSnapshot({ gameId: LAB_GAME.gameId, complete: true, actor: scenario.player, timestamp: scenario.startsAt });
  return chain;
};

/**
 * The tab's directory and guardian, and the lab shard's own reads (its manifest, games, history and ranks): the lab
 * shard alone, with the one Frontier game on it, ending a month into the season. Any other read the shard is asked
 * fails as an offline shard's.
 */
/**
 * The player's row of the lab shard's directory, as Herald derives it from the chain: registered, and settled once the
 * chain holds a structure of theirs, each listed.
 */
const homeAspect = (chain: NativeFactStore, home: bigint) => {
  const row = chain.get("HomeAspect", { game_id: LAB_GAME.gameId, home });
  return row ? catalogAspectId(row.aspect) : null;
};

const playerState = (chain: NativeFactStore, player: string) => {
  const structures = [...chain.rows("Structure")]
    .filter((structure) => BigInt(structure.owner) === BigInt(player))
    .map((structure) => ({
      entity_id: Number(structure.entity_id),
      category: structure.base.category,
      level: structure.base.level,
      realm_id: structure.metadata.realm_id,
      coord_x: null,
      coord_y: null,
      resources_packed: String(structure.resources_packed),
      aspect: homeAspect(chain, structure.entity_id),
      has_wonder: holdsWonder(structure),
      realm_skin: equippedRealmSkin(chain, structure),
    }));
  const entitlements = [...chain.rows("EntryEntitlement")];
  const own = entitlements.find((row) => BigInt(row.owner) === BigInt(player));
  return {
    registered: true,
    settled: structures.length > 0,
    held_realm_id: own?.pass_kind === 2 ? own.realm_id : null,
    has_home_source: own !== undefined,
    taken_realm_ids: entitlements.filter((row) => row.pass_kind === 2).map((row) => row.realm_id),
    structures,
    fragments: visibleFragmentsBalance(
      Number(chain.get("Fragments", { game_id: LAB_GAME.gameId, account: BigInt(player) })?.balance ?? 0),
      fragmentsSold(chain, LAB_GAME.gameId),
    ),
    ancient_seal: chain.get("Seal", { game_id: LAB_GAME.gameId, account: BigInt(player) }) !== undefined,
  };
};

const answerDirectory = (
  chain: NativeFactStore,
  now: () => number,
  confirmedBlock: () => number,
  read: (url: URL) => unknown,
  playerStateNow: () => ReturnType<typeof playerState>,
  clockOffset: number,
) => {
  const network = window.fetch.bind(window);
  const manifest = {
    version: 1,
    chainId: LAB_GAME.chainId,
    releases: releaseLine(
      nativeFactSchemaIdentity,
      [...new Set([...chain.rows("GameRelease")].flatMap((row) => [row.created_release_id, row.release_id]))].sort(
        (left, right) => left - right,
      ),
    ),
    rpcUrl: LAB_SHARD_RPC,
    accountClassHash: LAB_ACCOUNT_CLASS,
    contracts: { games: "0x1ab" },
    guardianPublicKey: "0x3",
    l2GasBound: LAB_L2_GAS_BOUND,
  };
  const registry = chain.require("GameRegistry", { game_id: LAB_GAME.gameId });
  const rules = chain.require("SliceRules", { game_id: LAB_GAME.gameId });
  const mode = nativeGameModeOfFamily(registry.family);
  const clock = {
    start_settling_at: Number(registry.start_settling_at) + clockOffset,
    start_main_at: Number(registry.start_main_at) + clockOffset,
    scheduled_end_at: Number(registry.scheduled_end_at) + clockOffset,
    end_at: Number(registry.end_at) + clockOffset,
  };
  const game = {
    game_id: LAB_GAME.gameId,
    name: seasonGameName(clock.start_main_at),
    mode,
    status: "Live",
    dev_mode_on: false,
    clock_scale: registry.clock_scale,
    expedition: rules.day_unit_seconds
      ? { day_unit_seconds: rules.day_unit_seconds, seed: String(registry.seed) }
      : null,
    clock,
    player_count: 1,
    get aspect_members() {
      if (!chain.get("AspectRules", { game_id: LAB_GAME.gameId })) return null;
      return Object.fromEntries(
        aspects.map(({ id }) => [
          id,
          chain.get("AspectMembers", { game_id: LAB_GAME.gameId, aspect: id })?.members ?? 0,
        ]),
      );
    },
    get aspect_race(): HeraldAspectRace | null {
      const race = chain.get("RaceRules", { game_id: LAB_GAME.gameId });
      if (!race) return null;
      const current = chain.require("GameRegistry", { game_id: LAB_GAME.gameId });
      const calendar = frontierCalendarOf(nativeGameModeOfFamily(current.family), rules.day_unit_seconds, () => ({
        seed: current.seed,
        startMainAt: Number(current.start_main_at),
        endAt: Number(current.end_at),
        scheduledEndAt: Number(current.scheduled_end_at),
      }));
      return {
        finish_height: raceFinishHeight(race.stage_height),
        season_days: raceSeasonDaysOf(calendar, Number(race.season_days)),
        heights: Object.fromEntries(
          aspects.map(({ id }) => [
            id,
            chain.get("AspectHyperstructure", { game_id: LAB_GAME.gameId, aspect: id })?.height ?? 0,
          ]),
        ) as Record<AspectId, number>,
        triumph_percents: triumphPercentsOf(race),
      };
    },
    get quest_bonus_percent() {
      const rules = chain.get("QuestRules", { game_id: LAB_GAME.gameId });
      return rules ? questBonusPercent(rules) : null;
    },
    get player_state() {
      return playerStateNow();
    },
    registration: null,
    realm_skin_enabled: realmSkinEnabled(rules.command_mask),
    settled_realms_count: 1,
    settled_villages_count: 0,
    settlement: null,
  };
  const json = (body: unknown) =>
    Promise.resolve(
      new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } }),
    );
  const shard = new URL(LAB_GAME.url);
  window.fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.origin);
    if (url.pathname === "/api/guardian") return json(LAB_GUARDIAN);
    if (url.pathname === "/api/factory/calendar") return json({ phases: [] });
    if (url.pathname === "/api/directory")
      return json({
        shard: {
          url: LAB_GAME.url,
          chainId: LAB_GAME.chainId,
          games: [game],
          manifest,
          confirmedBlock: confirmedBlock(),
        },
      });
    if (url.host !== shard.host) return network(input, init);
    if (url.pathname === "/manifest") return json(manifest);
    if (url.pathname === "/games")
      return json({
        chain: LAB_GAME.chainId,
        world_address: "0x1ab",
        confirmed_block: confirmedBlock(),
        games: [game],
      });
    const answer = read(url);
    if (answer === NOT_FOUND) return Promise.resolve(new Response(null, { status: 404 }));
    if (answer instanceof Promise) return answer.then(json);
    if (answer !== undefined) return json(answer);
    return Promise.reject(new TypeError(`The lab shard does not serve ${url.pathname}`));
  };
};

/**
 * The lab's player is signed in as the app lab's (its session and guardian), so the game's HUD reads as a signed-in
 * player's. The identity client holds its own fetch, so its session read is answered on the client itself, and so are
 * its default wallet's (the lab's player has none; a payout wallet it links is another wallet) and the link the account
 * came by.
 */
const signInLabPlayer = (wallet: string | undefined, joined: JoinedShare) => {
  const session = wallet ? { ...LAB_SESSION, user: { ...LAB_SESSION.user, address: wallet } } : LAB_SESSION;
  identityClient.getSession = async () => session;
  identityClient.readDefaultWallet = async () => null;
  identityClient.joinedShare = async () => joined;
  identityClient.createShare = async ({ kind, gameId, moment }) => `lab-${kind}-${gameId}-${moment}`;
  identityClient.createInvite = async () => ({
    code: `lab-aspect-${LAB_GAME.gameId}`,
    aspect: 1,
    chainId: LAB_GAME.chainId,
    gameId: LAB_GAME.gameId,
  });
  identityClient.sharePosted = async () => undefined;
  identityClient.getOrderIntent = async () => ({ order: null, members: {} });
  answerLabOpening();
  useIdentitySessionStore.getState().applySession(session);
};

/**
 * The lab account's opening progress as its identity service keeps it: sets that only grow, kept for the tab (it outlives
 * a reload, as the account's service outlives a page).
 */
const answerLabOpening = () => {
  const key = "lab:opening";
  identityClient.addOpeningProgress = async (additions) => {
    const held = JSON.parse(sessionStorage.getItem(key) ?? '{"reached":[],"seen":[]}') as {
      reached: string[];
      seen: string[];
    };
    const next = {
      reached: [...new Set([...held.reached, ...(additions.reached ?? [])])],
      seen: [...new Set([...held.seen, ...(additions.seen ?? [])])],
    };
    sessionStorage.setItem(key, JSON.stringify(next));
    return next;
  };
};

/**
 * The lab RPC's answers to the one join a signed-in player's game makes: their account is deployed and this device is
 * already one of its keys, so the join sends nothing. starknet binds the tab's fetch when it loads, so the answers are
 * the shard provider's own, as the identity client's are.
 */
const answerAccountJoin = (rpcUrl: string, accountClassHash: string) =>
  Object.assign(getShardRpcProvider(rpcUrl), {
    getClassHashAt: async () => accountClassHash,
    callContract: async () => ["0x1"],
  });

/** Herald's 404: a day that has not closed (day_ranks_not_closed), a site it does not hold. */
const NOT_FOUND = Symbol("not found");
/**
 * The L2 ledger's reads a withdrawal makes, answered in this tab: payouts are not paused, its block is the lab chain's
 * second, and no payment has landed yet (the relay pays a claim on L2, which the lab has no stand-in for). Every other
 * read goes to the network as before.
 */
const answerLedgerReads = (now: () => number) => {
  const ledger = l2Provider();
  const call = ledger.callContract.bind(ledger);
  const events = ledger.getEvents.bind(ledger);
  Object.assign(ledger, {
    callContract: async (request: Parameters<typeof call>[0], block?: Parameters<typeof call>[1]) =>
      request.entrypoint === "is_paused" && request.contractAddress === L2_LEDGER ? ["0x0"] : call(request, block),
    getBlockNumber: async () => now(),
    getEvents: async (filter: Parameters<typeof events>[0]) =>
      filter.address === L2_LEDGER ? { events: [], continuation_token: undefined } : events(filter),
  });
};

/** How long the lab's chain takes to close a block: a command's facts land this long after it is sent. */
const LAB_BLOCK_MS = 300;

/** Herald's largest history page. */
const HISTORY_PAGE = 500;

/**
 * The lab shard's Herald reads: the game's history as Herald's history filters it (a player's events: the ones naming
 * them; then one story or model, newest first, a page at a time), each closed day's ranks, the lab's player first, and
 * the season board where the scenario has one. Undefined for any other read.
 */
const answerHeraldRead = (
  url: URL,
  scenario: LabScenario,
  chain: NativeFactStore,
  now: () => number,
  confirmedBlock: number,
): unknown => {
  const game = `/games/${LAB_GAME.gameId}`;
  if (url.pathname === `${game}/history`) {
    const heldFor = (scenario.historyAnswersAt ?? 0) - now();
    if (heldFor > 0)
      return new Promise((answered) =>
        setTimeout(() => answered(answerHeraldRead(url, scenario, chain, now, confirmedBlock)), heldFor * 1_000),
      );
    const query = url.searchParams;
    // Herald takes one owner or several: an event names any of them.
    const named = query.getAll("owner").map((owner) => `"0x${BigInt(owner).toString(16)}"`);
    const limit = Math.min(Number(query.get("limit") ?? 100), HISTORY_PAGE);
    const offset = Number(query.get("offset") ?? 0);
    const items = (scenario.history ?? []).filter(
      (event) =>
        hasHappened(event, now()) &&
        (named.length === 0 || named.some((owner) => JSON.stringify(event.value).includes(owner))) &&
        (!query.get("model") || event.model === query.get("model")) &&
        (!query.get("story") || storyOf(event) === query.get("story")),
    );
    return {
      complete_through_block: confirmedBlock,
      items: items.slice(offset, offset + limit),
      limit,
      offset,
      total: items.length,
    };
  }
  const site = url.pathname.match(new RegExp(`^${game}/sites/(\\d+)$`));
  if (site) {
    const id = Number(site[1]);
    const held = chain.get("ExpeditionSite", { game_id: LAB_GAME.gameId, entity_id: id });
    return held ? wire(held) : (scenario.farSites?.find((row) => Number(row.entity_id) === id) ?? NOT_FOUND);
  }
  const roster = url.pathname.match(new RegExp(`^${game}/aspects/(\\d+)/members$`));
  if (roster) return aspectRosterOf(chain, Number(roster[1]), url.searchParams);
  if (url.pathname === `${game}/leaderboard` && scenario.board)
    return { game_id: String(LAB_GAME.gameId), mode: "frontier", entries: scenario.board };
  const ranks = url.pathname.match(new RegExp(`^${game}/days/(\\d+)/ranks$`));
  if (ranks) {
    const rules = readExpeditionRules(chain, LAB_GAME.gameId);
    const today = rules && dayOf(rules, now());
    if (!today || Number(ranks[1]) >= today.index) return NOT_FOUND;
    return {
      game_id: String(LAB_GAME.gameId),
      day_index: Number(ranks[1]),
      entries: [{ rank: 1, address: scenario.player }],
    };
  }
  return undefined;
};

const aspectRosterOf = (chain: NativeFactStore, aspect: number, page: URLSearchParams) => {
  const gameId = LAB_GAME.gameId;
  const members = [...chain.inGame("HomeAspect", gameId)]
    .filter((row) => row.aspect === aspect)
    .map(({ home }) => ({ home, glory: chain.require("RaceMember", { game_id: gameId, entity_id: home }).glory }))
    .sort(compareAspectMembers);
  const offset = Number(page.get("offset") ?? 0);
  const limit = Number(page.get("limit") ?? members.length);
  return {
    game_id: String(gameId),
    aspect,
    total: members.length,
    offset,
    limit,
    members: members.slice(offset, offset + limit).map(({ home, glory }, index) => {
      const realm = chain.require("Structure", { game_id: gameId, entity_id: home });
      return {
        rank: offset + index + 1,
        entity_id: home.toString(),
        realm_id: Number(realm.metadata.realm_id),
        owner: `0x${realm.owner.toString(16)}`,
        glory: glory.toString(),
      };
    }),
  };
};

const hasHappened = (event: HeraldHistoryEvent, now: number): boolean =>
  typeof event.value.timestamp !== "string" || Number(BigInt(event.value.timestamp)) <= now;

const storyOf = (event: HeraldHistoryEvent): string | undefined => {
  const story = event.value.story;
  return story && typeof story === "object" ? Object.keys(story)[0] : undefined;
};

/** The lab shard's Herald socket is the tab's own; every other socket opens as before. */
const answerHeraldSocket = (herald: LabHerald) => {
  const Network = window.WebSocket;
  const host = new URL(LAB_GAME.url).host;
  window.WebSocket = function (url: string | URL, protocols?: string | string[]) {
    return new URL(String(url)).host === host ? herald.open() : new Network(url, protocols);
  } as unknown as typeof WebSocket;
};

/**
 * The lab's account is the player for the tab's life: the game route would let go of an account it did not join itself
 * (it joins one through a sign-in and the shard's node, neither of which the lab has), so the lab takes that setter.
 */
const seatPlayer = (account: AccountInterface) =>
  useAccountStore.setState({
    account,
    owner: LAB_SESSION.user.realmsId,
    provisioningError: null,
    setGameplayAccount: () => undefined,
  });

/**
 * The player's account: it signs nothing, it reads each play call's command, records it, and has the lab's Herald
 * report it pre-confirmed with the facts the scenario answers it with, as the chain would.
 */
const labAccount = (
  scenario: LabScenario,
  chain: NativeFactStore,
  bindings: NativeWorldBindings,
  record: LabChainRecord,
  herald: LabHerald,
  now: () => number,
  events: ReadonlySet<string>,
): AccountInterface => {
  let nonce = 0n;
  const account = {
    address: scenario.player,
    getNonce: async () => `0x${nonce.toString(16)}`,
    getChainId: async () => LAB_GAME.chainId,
    getTransactionStatus: async () => ({ finality_status: "PRE_CONFIRMED" }),
    execute: async (calls: Call | Call[], frame: PlayFrame) => {
      const call = Array.isArray(calls) ? calls[0] : calls;
      const command = readCommand(bindings, (call.calldata as string[]).map(String));
      nonce += 1n;
      // The hash a node gives the invoke, so the game's own record of the send finds its answer.
      const hash = ordinaryHash(
        scenario.player,
        calls,
        { chainId: LAB_GAME.chainId, l2GasBound: BigInt(LAB_L2_GAS_BOUND) },
        frame,
      );
      const at = now();
      let answered: LabFact[];
      try {
        answered = scenario
          .answer(command, chain, at)
          .map((fact) => (events.has(fact.model) ? fact : keyedAsHeldOnChain(fact)));
      } catch (error) {
        const detail =
          error instanceof Error
            ? { name: error.name, message: error.message, stack: error.stack }
            : { name: "Error", message: String(error) };
        record.rejected.push({ hash, command, at, error: detail });
        console.error("[lab chain] rejected", command, "at", at, error);
        setTimeout(() => herald.reject(hash, detail.message), LAB_BLOCK_MS);
        return { transaction_hash: hash };
      }
      record.sent.push({ hash, command, answered, before: heldBefore(chain, answered, events) });
      // The answer lands a moment later, as a block would; a lab answer that fails says so in the console.
      setTimeout(() => {
        try {
          herald.apply(hash, answered);
        } catch (error) {
          console.error("[lab chain] the answer to", command.kind, "could not apply", error);
        }
      }, LAB_BLOCK_MS);
      return { transaction_hash: hash };
    },
  };
  return account as unknown as AccountInterface;
};

/**
 * A fact under the key its row is held by on the chain, as Herald names every row by one key: a later answer that
 * finds the row in the chain's store (its entries) and changes or removes it then names the row the game holds.
 */
const heldBefore = (chain: NativeFactStore, answered: LabFact[], events: ReadonlySet<string>) =>
  answered.map((fact) => {
    if (fact.value === null || events.has(fact.model)) return null;
    const scratch = new NativeFactStore();
    scratch.applyFacts([fact] as never);
    const [[key]] = [...scratch.entries(fact.model as NativeModelName)];
    const held = [...chain.entries(fact.model as NativeModelName)].find(([at]) => at === key)?.[1];
    return held === undefined ? null : wire(held);
  });

export const keyedAsHeldOnChain = (fact: LabFact): LabFact => {
  if (fact.value === null) return fact;
  const held = new NativeFactStore();
  held.applyFacts([fact] as never);
  const [[key]] = [...held.entries(fact.model as NativeModelName)];
  return { ...fact, key: wireKey(fact.model as NativeModelName, key) };
};

type AbiItem = {
  type: string;
  name: string;
  members?: { name: string; type: string }[];
  variants?: { name: string; type: string; wireId?: number }[];
};

const readCommand = (bindings: NativeWorldBindings, calldata: string[]): LabCommand => {
  const span = calldata.slice(3);
  const abi = bindings.commandAbi as unknown as AbiItem[];
  const commands = abi.find((item) => item.type === "enum" && item.name === "world_native::commands::Command");
  const variant = commands?.variants?.find(({ wireId }) => wireId === Number(span[0]));
  if (!variant) throw new Error(`The lab cannot read command ${span[0]}`);
  // Flat commands (each field one felt) read field by field; anything else keeps its raw span.
  const members = abi.find((item) => item.name === variant.type)?.members ?? [];
  const fields =
    members.length === span.length - 1
      ? Object.fromEntries(members.map((member, index) => [member.name, BigInt(span[index + 1]).toString()]))
      : {};
  return { kind: variant.name, fields, span };
};

/** The lab shard's Herald, answering the game's one stream socket with Herald's own messages. */
class LabHerald {
  private socket: LabSocket | null = null;
  private seq = 0;
  private block = 1;
  private heads: number | undefined;
  private readonly epoch = "lab";

  constructor(
    private readonly chain: NativeFactStore,
    /** The schema's event models: they ride a diff to the game and are never the chain's rows. */
    private readonly events: ReadonlySet<string>,
    private readonly now: () => number,
    private readonly opened: () => void,
    /** Each selection is served its scope alone (LabScenario.scoped). */
    private readonly scoped: boolean,
    private readonly served: (scope: LabChainRecord["scopes"][number]) => void,
  ) {}

  confirmedBlock(): number {
    return this.block;
  }

  open(): LabSocket {
    this.socket?.close();
    this.opened();
    const socket = new LabSocket(this);
    this.socket = socket;
    setTimeout(() => {
      socket.onopen?.();
      this.send({
        type: "hello",
        epoch: this.epoch,
        seq: 0,
        confirmed_block: this.block,
        confirmed_timestamp: this.now(),
        preconfirmed_block: null,
      });
    }, 0);
    return socket;
  }

  /** The open socket is let go without a close: it stays open on the game's side and nothing more is sent on it. */
  silence() {
    this.socket = null;
    window.clearInterval(this.heads);
  }

  closed(socket: LabSocket) {
    if (this.socket !== socket) return;
    this.socket = null;
    window.clearInterval(this.heads);
  }

  receive(message: { type: string; actor?: string | null; visit?: string | null }) {
    if (message.type === "resume") {
      this.seq = 0;
      const byModel = new Map<string, LabFact[]>();
      for (const row of rowsOf(this.chain)) byModel.set(row.model, [...(byModel.get(row.model) ?? []), row]);
      for (const [model, rows] of byModel)
        this.send({
          type: "snapshot",
          epoch: this.epoch,
          seq: 0,
          model,
          rows: rows.map(({ key, value }) => ({ key, value })),
        });
      this.send({ type: "snapshot_end", epoch: this.epoch, seq: 0 });
      window.clearInterval(this.heads);
      this.heads = window.setInterval(
        () => this.sequenced({ type: "head", block: ++this.block, timestamp: this.now() }),
        1000,
      );
    } else if (message.type === "select_actor") {
      // The selection's scope: its rows alone on a scoped game, as Herald derives it; else every row.
      const actor = message.actor ?? undefined;
      const visit = message.visit ?? undefined;
      const set = this.scoped ? scopedRowsOf(this.chain, actor, visit, this.now()) : rowsOf(this.chain);
      this.served({
        actor: actor ?? null,
        visit: visit ?? null,
        structures: set
          .filter((row) => row.model === "Structure")
          .map((row) => Number((row.value as { entity_id: string }).entity_id)),
        armies: set
          .filter((row) => row.model === "ExplorerTroops")
          .map((row) => Number((row.value as { explorer_id: string }).explorer_id)),
      });
      this.send({
        type: "scope",
        epoch: this.epoch,
        seq: this.seq,
        // Herald names only the selection it serves: no actor for a spectator, no visit when none.
        ...(message.actor ? { actor: message.actor } : {}),
        ...(message.visit ? { visit: message.visit } : {}),
        expedition: true,
        set,
      });
    }
  }

  /**
   * A command's facts land pre-confirmed in the next block, then its status. Its events ride the same diff, each with
   * its place in the transaction, as Herald stamps them (a site's payout is paired with its battle by that place).
   */
  apply(hash: string, answered: LabFact[]) {
    const facts = answered.filter((fact) => !this.events.has(fact.model));
    this.chain.applyFacts(facts as never);
    const block = ++this.block;
    const events = answered
      .filter((fact) => this.events.has(fact.model))
      .map((event, index) => ({
        model: event.model,
        key: `${hash}:${index}`,
        value: {
          ...(event.value as Record<string, unknown>),
          event_position: { block_number: block, transaction_hash: hash, transaction_index: 0, event_index: index },
        },
      }));
    this.sequenced({
      type: "diff",
      block,
      preconfirmed: true,
      transaction_hash: hash,
      set: [...facts.filter((fact) => fact.value !== null), ...events],
      del: facts.filter((fact) => fact.value === null).map(({ model, key }) => ({ model, key })),
    });
    this.sequenced({ type: "tx", hash, status: "PRE_CONFIRMED", block });
  }

  reject(hash: string, reason: string) {
    this.sequenced({
      type: "tx",
      hash,
      status: "REJECTED",
      status_class: "GAMEPLAY_REJECTED",
      revert_reason: reason,
      block: ++this.block,
    });
  }

  private sequenced(message: Record<string, unknown>) {
    this.send({ ...message, epoch: this.epoch, seq: ++this.seq });
  }

  private send(message: Record<string, unknown>) {
    this.socket?.onmessage?.({ data: JSON.stringify(message) });
  }
}

/** The stream socket as the game's transport uses it: open, messages, close. */
class LabSocket {
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  readyState = 1;

  constructor(private readonly herald: LabHerald) {}

  send(data: string) {
    this.herald.receive(JSON.parse(data));
  }

  close() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.herald.closed(this);
    this.onclose?.();
  }
}

export interface LabBattleSide {
  player: string;
  category: string;
  tier: string;
  before: bigint;
  after: bigint;
  roll: number;
}

export function labBattleSide(
  owner: string | bigint,
  troops: { category: string; tier: string },
  before: bigint,
  after: bigint,
): LabBattleSide {
  return {
    player: typeof owner === "bigint" ? `0x${owner.toString(16)}` : owner,
    category: troops.category,
    tier: troops.tier,
    before,
    after,
    roll: 50,
  };
}

export function labBattleEvent(event: {
  key?: string;
  attackerId: number | bigint;
  defenderId: number | bigint;
  attackerOwner: number | bigint;
  defenderOwner: number | bigint;
  winnerId: number | bigint;
  coord: { x: number; y: number };
  attacker: LabBattleSide;
  defender: LabBattleSide;
  timestamp: number;
}): LabFact {
  return {
    model: "BattleEvent",
    key: event.key ?? `battle:${event.attackerId}:${event.defenderId}:${event.timestamp}`,
    value: wire({
      version: 1,
      game_id: 1,
      attacker_id: event.attackerId,
      defender_id: event.defenderId,
      attacker_owner: event.attackerOwner,
      defender_owner: event.defenderOwner,
      winner_id: event.winnerId,
      coord: event.coord,
      max_reward: [],
      attacker: event.attacker,
      defender: event.defender,
      timestamp: event.timestamp,
    }),
  };
}

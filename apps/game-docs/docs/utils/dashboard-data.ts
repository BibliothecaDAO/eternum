import { sharedWords, aspects, isSeasonGame, type AspectId } from "@bibliothecadao/types";
import type {
  HeraldAspectRosterMember,
  HeraldGameDirectory,
  HeraldGameDirectoryEntry,
  HeraldGameStatus,
  HeraldHistoryPage,
  HeraldSnapshotModel,
} from "../../../../packages/core/src/sync/herald-http-types";
import environments from "../../../../deploy/first/environments.json";
import devRelease from "../../../../deploy/release/dev.json";
import productionRelease from "../../../../deploy/release/production.json";
import { syncScopes } from "../../../../contracts/l3/world-native/schema/native-tables.json";
import {
  readGameRows,
  readHerald,
  type HeraldRead,
  type HeraldRouteName,
} from "../../../../packages/core/src/sync/herald-routes";
import { HISTORY_PAGE_LIMIT, ROSTER_PAGE_LIMIT } from "../../../../packages/core/src/sync/herald-http-limits";
import type { PublicRevenue, PurchaseRail, RevenueItem } from "../../../../packages/identity/src/revenue";
import { fetchIdentityProfiles } from "../../../../packages/identity/src/profiles";
import type { IdentityProfile } from "../../../../packages/identity/src/types";
import type { ShopPackId } from "../../../../packages/core/src/client/views/shop";
import { isDevEnvironment } from "../../../game/src/shell/frame/environment";
import { ASPECT_HEX } from "../../../game/src/tokens";
import { aspectMeaning, type IconMeaning } from "../../../game/src/ui/design-system/icon-meaning";
import { words } from "../../../game/src/ui/design-system/kit/words";

const DASHBOARD_CACHE_HOURS = 1;
export const DASHBOARD_CACHE_TTL_MS = DASHBOARD_CACHE_HOURS * 60 * 60 * 1000;
const CACHE_KEY_PREFIX = "realms-docs-dashboard-v2:";
const WELCOME_PACK = "Welcome" satisfies ShopPackId;
const TOP_MEMBERS_PER_ASPECT = 3;

export interface DashboardAspectMeta {
  id: AspectId;
  name: string;
  icon: IconMeaning;
  color: string;
}

export function dashboardOriginsFor(environment: string | undefined) {
  const dev = isDevEnvironment(environment);
  const release = dev ? devRelease : productionRelease;
  const env = dev ? environments.dev : environments.production;
  return {
    heraldUrl: release.public_herald_url,
    rpcUrl: release.public_rpc_url,
    identityOrigin: env.origin,
  };
}

const buildEnvironment =
  import.meta.env?.VITE_PUBLIC_ENVIRONMENT ??
  (typeof process !== "undefined" ? process.env.VITE_PUBLIC_ENVIRONMENT : undefined);

const origins = dashboardOriginsFor(buildEnvironment);

export const DASHBOARD_CONFIG = {
  heraldUrl: origins.heraldUrl,
  rpcUrl: origins.rpcUrl,
  identityOrigin: origins.identityOrigin,
  cacheHours: DASHBOARD_CACHE_HOURS,
  aspects: aspects.map(
    (aspect): DashboardAspectMeta => ({
      id: aspect.id,
      name: aspect.name,
      icon: aspectMeaning(aspect.id),
      color: ASPECT_HEX[aspect.id],
    }),
  ),
} as const;

export interface ChartPoint {
  key: string;
  label: string;
  value: number;
}

export interface AspectStandingRow {
  id: number;
  name: string;
  icon: IconMeaning;
  color: string;
  height: number;
  finishHeight: number;
  members: number;
  gloryTotal: string | null;
}

export interface TopGloryRow {
  aspectId: number;
  aspectName: string;
  aspectIcon: IconMeaning;
  rank: number;
  owner: string;
  displayName: string;
  realmId: number;
  glory: string;
}

export function topGloryByAspect(rows: readonly TopGloryRow[]): TopGloryRow[][] {
  const groups = new Map<number, TopGloryRow[]>();
  for (const row of rows) groups.set(row.aspectId, [...(groups.get(row.aspectId) ?? []), row]);
  return [...groups.values()];
}

const RAIL_LABELS: Record<PurchaseRail, string> = words.fragmentsPage.rails;
const ITEM_LABELS: Record<RevenueItem, string> = {
  fragments: sharedWords.fragments.other,
  pack: words.shop.tabs.packs,
  seal: sharedWords.ancientSeal.one,
  gift: words.shop.giftsHeading,
};

export interface RevenueRow {
  key: string;
  label: string;
  count: number;
  cents: number;
}

export interface DashboardRevenue {
  paid: PublicRevenue["paid"];
  centsByUtcDay: ChartPoint[];
  byRail: RevenueRow[];
  byItem: RevenueRow[];
}

export function summarizeRevenue(revenue: PublicRevenue): DashboardRevenue {
  return {
    paid: revenue.paid,
    centsByUtcDay: revenue.days.map((entry) => ({
      key: entry.day,
      label: formatShortUtcDay(entry.day),
      value: entry.cents,
    })),
    byRail: revenue.rails.map((entry) => ({
      key: entry.rail,
      label: RAIL_LABELS[entry.rail],
      count: entry.count,
      cents: entry.cents,
    })),
    byItem: revenue.items.map((entry) => ({
      key: entry.item,
      label: ITEM_LABELS[entry.item],
      count: entry.count,
      cents: entry.cents,
    })),
  };
}

export interface DashboardSnapshot {
  fetchedAt: number;
  complete: boolean;
  confirmedBlock: number;
  latestBlock: number | null;
  latestBlockTxs: number | null;
  gameId: number;
  gameName: string;
  status: string;
  dayIndex: number | null;
  seasonDays: number | null;
  players: number;
  realms: number;
  signedInAccounts: number | null;
  seals: number | null;
  welcomePacksClaimed: number | null;
  activeToday: number | null;
  playerActionsTotal: number | null;
  tilesExplored: number | null;
  battles: number | null;
  realmsCreatedTotal: number | null;
  totalArmies: number | null;
  expeditionArmies: number | null;
  deepArmies: number | null;
  deepSites: number | null;
  activeBanes: number | null;
  aspectStandings: AspectStandingRow[];
  activityByDay: ChartPoint[] | null;
  realmsByUtcDay: ChartPoint[] | null;
  actionsByUtcDay: ChartPoint[] | null;
  topGlory: TopGloryRow[] | null;
  revenue: DashboardRevenue | null;
}

export type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const STATUS_ORDER: Record<HeraldGameStatus, number> = {
  Live: 0,
  Registration: 1,
  Created: 2,
  Ended: 3,
  Settled: 4,
};

export function pickDefaultGame(games: readonly HeraldGameDirectoryEntry[]): HeraldGameDirectoryEntry | null {
  if (games.length === 0) return null;
  const sorted = [...games].sort((a, b) => {
    const aSeason = isSeasonGame(a.name) ? 0 : 1;
    const bSeason = isSeasonGame(b.name) ? 0 : 1;
    if (aSeason !== bSeason) return aSeason - bSeason;
    const statusDelta = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    if (statusDelta !== 0) return statusDelta;
    return b.game_id - a.game_id;
  });
  return sorted[0] ?? null;
}

export function formatShortAddress(address: string): string {
  const clean = address.trim();
  if (clean.length <= 12) return clean;
  return `${clean.slice(0, 6)}…${clean.slice(-4)}`;
}

export function formatUtcStamp(epochMs: number): string {
  const date = new Date(epochMs);
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const mm = String(date.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm} UTC`;
}

export function formatShortUtcDay(isoDay: string): string {
  const date = new Date(`${isoDay}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return isoDay;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

export function readCachedDashboard(
  storage: StorageLike | null,
  gameId: number,
  now = Date.now(),
): DashboardSnapshot | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(`${CACHE_KEY_PREFIX}${gameId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DashboardSnapshot;
    if (!parsed || parsed.complete !== true || typeof parsed.fetchedAt !== "number") return null;
    if (now - parsed.fetchedAt >= DASHBOARD_CACHE_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeCachedDashboard(storage: StorageLike | null, gameId: number, data: DashboardSnapshot): void {
  if (!storage || !data.complete) return;
  try {
    storage.setItem(`${CACHE_KEY_PREFIX}${gameId}`, JSON.stringify(data));
  } catch {}
}

const toInt = (value: unknown): number => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.length > 0) return Number(BigInt(value));
  return 0;
};

export function aggregateActivityByDay(rows: readonly { value: Record<string, unknown> }[]): ChartPoint[] {
  const byDay = new Map<number, number>();
  for (const row of rows) {
    const day = toInt(row.value.day);
    const active = toInt(row.value.active);
    byDay.set(day, (byDay.get(day) ?? 0) + active);
  }
  return [...byDay.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([day, value]) => ({
      key: String(day),
      label: `Day ${day + 1}`,
      value,
    }));
}

export function aggregateRealmsByUtcDay(items: readonly { value?: Record<string, unknown> }[]): ChartPoint[] {
  const byDay = new Map<string, number>();
  for (const item of items) {
    const ts = item.value?.timestamp;
    if (ts === undefined || ts === null) continue;
    const seconds = toInt(ts);
    if (seconds <= 0) continue;
    const isoDay = new Date(seconds * 1000).toISOString().slice(0, 10);
    byDay.set(isoDay, (byDay.get(isoDay) ?? 0) + 1);
  }
  return [...byDay.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([day, value]) => ({
      key: day,
      label: formatShortUtcDay(day),
      value,
    }));
}

const DASHBOARD_MODELS = [
  "AspectActivity",
  "ExplorerTroops",
  "DeepArmy",
  "DeepSite",
  "Seal",
  "PackClaimed",
  "BoonDay",
] as const satisfies readonly (keyof typeof syncScopes)[];
const MODELS_WHOLE_IN_REVIEW = DASHBOARD_MODELS.filter((model) =>
  ["shared", "asked"].includes(String(syncScopes[model])),
);

export function summarizeSnapshot(models: readonly HeraldSnapshotModel[], currentDayIndex: number | null) {
  const rowsOf = (name: (typeof DASHBOARD_MODELS)[number]) =>
    models.find((entry) => entry.model === name)?.rows ?? null;
  const countOf = (name: (typeof DASHBOARD_MODELS)[number]) => rowsOf(name)?.length ?? null;
  const activity = rowsOf("AspectActivity");
  const activityByDay = activity && aggregateActivityByDay(activity);
  const totalArmies = countOf("ExplorerTroops");
  const deepArmies = countOf("DeepArmy");
  const expeditionArmies = totalArmies === null || deepArmies === null ? null : Math.max(0, totalArmies - deepArmies);
  const welcomePacksClaimed =
    rowsOf("PackClaimed")?.filter((row) => row.value.claimed === true && row.value.pack_id === WELCOME_PACK).length ??
    null;
  const activeBanes =
    rowsOf("BoonDay")
      ?.filter((row) => toInt(row.value.day) === currentDayIndex)
      .reduce((sum, row) => sum + (Array.isArray(row.value.banes) ? row.value.banes.length : 0), 0) ?? null;
  const today =
    currentDayIndex === null
      ? activityByDay?.at(-1)
      : activityByDay?.find((entry) => entry.key === String(currentDayIndex));
  return {
    activityByDay,
    activeToday: activityByDay && (today?.value ?? 0),
    totalArmies,
    expeditionArmies,
    deepArmies,
    deepSites: countOf("DeepSite"),
    seals: countOf("Seal"),
    welcomePacksClaimed,
    activeBanes,
  };
}

async function fetchJsonOrNull<T>(fetcher: FetchLike, url: string, init?: RequestInit): Promise<T | null> {
  try {
    const response = await fetcher(url, init);
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

const heraldOrNull = <Name extends HeraldRouteName>(fetcher: FetchLike, name: Name, read: HeraldRead<Name>) =>
  readHerald(DASHBOARD_CONFIG.heraldUrl, name, read, { network: fetcher }).catch(() => null);

export async function loadDirectory(fetcher: FetchLike = fetch): Promise<HeraldGameDirectory> {
  return readHerald(DASHBOARD_CONFIG.heraldUrl, "directory", {}, { network: fetcher });
}

async function fetchAllRosterMembers(
  fetcher: FetchLike,
  gameId: number,
  aspectId: AspectId,
): Promise<HeraldAspectRosterMember[] | null> {
  const all: HeraldAspectRosterMember[] = [];
  for (let offset = 0; ; offset += ROSTER_PAGE_LIMIT) {
    const page = await heraldOrNull(fetcher, "aspectMembers", {
      id: gameId,
      aspect_id: aspectId,
      limit: ROSTER_PAGE_LIMIT,
      offset,
    });
    if (!page || !Array.isArray(page.members)) return null;
    all.push(...page.members);
    const step = page.limit || ROSTER_PAGE_LIMIT;
    const total = page.total ?? all.length;
    if (offset + step >= total || page.members.length === 0) break;
  }
  return all;
}

async function fetchAllRealmHistory(fetcher: FetchLike, gameId: number): Promise<HeraldHistoryPage["items"] | null> {
  const items: HeraldHistoryPage["items"] = [];
  for (let before: string | null = null; ; ) {
    const page: HeraldHistoryPage | null = await heraldOrNull(fetcher, "history", {
      id: gameId,
      model: "StoryEvent",
      story: "RealmCreatedStory",
      limit: HISTORY_PAGE_LIMIT,
      before,
    });
    if (!page || !Array.isArray(page.items)) return null;
    items.push(...page.items);
    if (!page.next_cursor) return items;
    before = page.next_cursor;
  }
}

export async function loadDashboardData(
  game: HeraldGameDirectoryEntry,
  confirmedBlock: number,
  fetcher: FetchLike = fetch,
  now = Date.now(),
): Promise<DashboardSnapshot> {
  const gameId = game.game_id;
  const [stats, accounts, revenue, snapshot, realmsHistory, rpcBlock, ...rosters] = await Promise.all([
    heraldOrNull(fetcher, "stats", { id: gameId }),
    fetchJsonOrNull<{ accounts?: number }>(fetcher, `${DASHBOARD_CONFIG.identityOrigin}/api/stats/accounts`),
    fetchJsonOrNull<PublicRevenue>(fetcher, `${DASHBOARD_CONFIG.identityOrigin}/api/stats/revenue?game=${gameId}`),
    readGameRows(
      DASHBOARD_CONFIG.heraldUrl,
      { id: gameId, models: DASHBOARD_MODELS },
      { network: fetcher, fromReview: MODELS_WHOLE_IN_REVIEW },
    ).catch(() => null),
    fetchAllRealmHistory(fetcher, gameId),
    fetchJsonOrNull<{ result?: { block_number?: number; transactions?: unknown[] } }>(
      fetcher,
      DASHBOARD_CONFIG.rpcUrl,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "starknet_getBlockWithTxHashes",
          params: ["latest"],
        }),
      },
    ),
    ...DASHBOARD_CONFIG.aspects.map((aspect) => fetchAllRosterMembers(fetcher, gameId, aspect.id)),
  ]);

  const currentDay = game.day_index ?? null;
  const snapSummary = snapshot ? summarizeSnapshot(snapshot.models, currentDay) : null;
  const finishHeight = game.aspect_race?.finish_height ?? 0;
  const seasonDays = game.aspect_race?.season_days ?? null;

  const allRostersLoaded = rosters.every((roster) => roster !== null);
  const rawTopEntries: { aspect: DashboardAspectMeta; member: HeraldAspectRosterMember }[] = [];
  const aspectStandings: AspectStandingRow[] = DASHBOARD_CONFIG.aspects.map((aspect, index) => {
    const members = rosters[index];
    const gloryTotal = members ? members.reduce((sum, member) => sum + BigInt(member.glory || "0"), 0n) : null;
    if (members) {
      for (const member of members.slice(0, TOP_MEMBERS_PER_ASPECT)) {
        rawTopEntries.push({ aspect, member });
      }
    }
    return {
      id: aspect.id,
      name: aspect.name,
      icon: aspect.icon,
      color: aspect.color,
      height: game.aspect_race?.heights[aspect.id] ?? 0,
      finishHeight,
      members: game.aspect_members?.[aspect.id] ?? (members ? members.length : 0),
      gloryTotal: gloryTotal !== null ? gloryTotal.toString() : null,
    };
  });

  const uniqueOwners = [...new Set(rawTopEntries.map(({ member }) => member.owner))];
  const profiles = await fetchIdentityProfiles(DASHBOARD_CONFIG.identityOrigin, uniqueOwners, fetcher).catch(
    (): Record<string, IdentityProfile> => ({}),
  );

  const topGlory: TopGloryRow[] | null = allRostersLoaded
    ? rawTopEntries.map(({ aspect, member }) => ({
        aspectId: aspect.id,
        aspectName: aspect.name,
        aspectIcon: aspect.icon,
        rank: member.rank,
        owner: member.owner,
        displayName: profiles[member.owner]?.name || formatShortAddress(member.owner),
        realmId: member.realm_id,
        glory: member.glory,
      }))
    : null;

  const actionsByUtcDay: ChartPoint[] | null = stats
    ? stats.transactions.days.map((entry) => ({
        key: entry.day,
        label: formatShortUtcDay(entry.day),
        value: entry.transactions,
      }))
    : null;

  const signedInAccounts = typeof accounts?.accounts === "number" ? accounts.accounts : null;
  const latestBlock = rpcBlock?.result?.block_number ?? null;
  const latestBlockTxs = rpcBlock?.result?.transactions?.length ?? null;
  const complete =
    snapshot !== null &&
    stats !== null &&
    signedInAccounts !== null &&
    revenue !== null &&
    realmsHistory !== null &&
    latestBlock !== null &&
    allRostersLoaded;

  return {
    fetchedAt: now,
    complete,
    confirmedBlock: snapshot?.confirmed_block ?? confirmedBlock,
    latestBlock,
    latestBlockTxs,
    gameId,
    gameName: game.name,
    status: game.status,
    dayIndex: currentDay,
    seasonDays,
    players: stats?.players ?? game.player_count,
    realms: stats?.realms ?? game.settled_realms_count,
    signedInAccounts,
    seals: snapSummary ? snapSummary.seals : null,
    welcomePacksClaimed: snapSummary ? snapSummary.welcomePacksClaimed : null,
    activeToday: snapSummary ? snapSummary.activeToday : null,
    playerActionsTotal: stats ? stats.transactions.total : null,
    tilesExplored: stats ? stats.tiles_explored : null,
    battles: stats ? stats.battles : null,
    realmsCreatedTotal: realmsHistory ? realmsHistory.length : null,
    totalArmies: snapSummary ? snapSummary.totalArmies : null,
    expeditionArmies: snapSummary ? snapSummary.expeditionArmies : null,
    deepArmies: snapSummary ? snapSummary.deepArmies : null,
    deepSites: snapSummary ? snapSummary.deepSites : null,
    activeBanes: snapSummary ? snapSummary.activeBanes : null,
    aspectStandings,
    activityByDay: snapSummary ? snapSummary.activityByDay : null,
    realmsByUtcDay: realmsHistory ? aggregateRealmsByUtcDay(realmsHistory) : null,
    actionsByUtcDay,
    topGlory,
    revenue: revenue ? summarizeRevenue(revenue) : null,
  };
}

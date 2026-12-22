import { SCOPE_INPUT_MODELS } from "../../sync/model-manifest";
import {
  type FragmentSpendCommand,
  questCatalog,
  questRewardPercent,
  ResourcesIds,
  StructureType,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";
import {
  nativeFragmentConstants,
  nativeQuestConstants,
} from "../../../../../contracts/l3/world-native/schema/balance.gen";
import { nativeReleaseConstants, type NativeRows } from "../../../../../contracts/l3/world-native/schema/client.gen";
import { RESOURCE_PRODUCTION_MODELS, ResourceManager } from "../../managers/resource-manager";
import { presentOrKnownAbsent } from "../known-fact";
import type { NativeFactResult, NativeFactStore } from "../native-fact-store";
import { dayAtIndex, dayOf, type SeasonCalendar } from "../../utils/days";
import { isCommandEnabled, spendsFragments, type GameCommand } from "../../utils/mode-rules";
import { dailyQuest } from "../../utils/daily-quest";
import { canonicalRealm } from "../../utils/canonical-realm";
import { BANE_MODELS, baneBroken, readBaneDay, type BaneDay } from "./banes";

export const DAILY_QUEST_MODELS = [
  ...SCOPE_INPUT_MODELS,
  ...BANE_MODELS,
  "QuestRules",
  "QuestProgress",
  "QuestUpgrade",
  "LaborGrant",
  "BaneGrant",
  "Seal",
  "SettledRealm",
  "QuestBoost",
] as const;

export const QUEST_DOCK_MODELS = [...DAILY_QUEST_MODELS, ...RESOURCE_PRODUCTION_MODELS] as const;

export interface QuestBonusPercents {
  full: number;
  realm: number;
}

export type QuestBonusSource = "seal" | "wonder" | "boost" | "realm";

export const questBonusPercent = (rules: Pick<NativeRows["QuestRules"], "bonus_percent">): number =>
  Number(rules.bonus_percent) - 100;

export const questBonusPercents = (full: number): QuestBonusPercents => ({
  full,
  realm: nativeQuestConstants.REALM_BONUS_PERCENT - 100,
});

export const questBonusFrom = (percents: QuestBonusPercents, source: QuestBonusSource): number =>
  source === "realm" ? percents.realm : percents.full;

export const settledRealmBonus = (percents: QuestBonusPercents, realmId: number): number =>
  questBonusFrom(percents, canonicalRealm(realmId).wonder === null ? "realm" : "wonder");

type QuestHome = Pick<NativeRows["Structure"], "game_id" | "entity_id" | "metadata">;

/** Unknown recorded rolls leave the quest itself unknown; no ordinary quest is invented while loading. */
export function readDailyQuest(store: NativeFactStore, gameId: number, home: number, timestamp: number) {
  const at = questCalendar(store, gameId, home, timestamp);
  return at && { day: at.day.index, reading: readQuestOnDay(store, at) };
}

export function seasonCalendar(store: NativeFactStore, gameId: number): SeasonCalendar {
  const game = store.require("GameRegistry", { game_id: gameId });
  const clock = store.require("SliceRules", { game_id: gameId });
  return {
    seed: game.seed,
    startMainAt: Number(game.start_main_at),
    endAt: Number(game.end_at),
    scheduledEndAt: Number(game.scheduled_end_at),
    dayUnitSeconds: clock.day_unit_seconds,
  };
}

function questCalendar(store: NativeFactStore, gameId: number, home: number, timestamp: number) {
  const game_id = gameId;
  const rules = store.get("QuestRules", { game_id });
  if (!rules || !playsTheseQuests(rules)) return undefined;
  const calendar = seasonCalendar(store, game_id);
  const day = dayOf(calendar, timestamp);
  if (!day) return undefined;
  const structure = store.require("Structure", { game_id, entity_id: home });
  if (structure.base.category !== StructureType.Realm) throw new Error("A daily quest belongs to a Realm");
  return { game_id, home, seed: calendar.seed, rules, structure, day, timestamp };
}

const playsTheseQuests = (rules: NativeRows["QuestRules"]) =>
  rules.base_counts.length === nativeQuestConstants.QUEST_COUNT * 4;

type QuestAt = NonNullable<ReturnType<typeof questCalendar>>;
export interface QuestFragmentDrip {
  min: number;
  max: number;
}
const NO_FRAGMENT_DRIP: QuestFragmentDrip = { min: 0, max: 0 };
type Reward = { labor: bigint; essence: bigint; fragments: QuestFragmentDrip };
export interface QuestRewardOverflow {
  labor: number;
  essence: number;
}
interface QuestReading {
  quest: (typeof questCatalog)[number];
  bane: BaneDay | null;
  target: bigint;
  progress: bigint;
  state: "running" | "done" | "collected" | "again";
  /** Resource precision for the next collection, or the exact received total once nothing waits. */
  reward: Reward;
  /** The actual amounts, in resource precision, including storage-cap clipping. */
  receipts: { ordinary: NativeRows["LaborGrant"] | undefined; bonus: NativeRows["BaneGrant"] | undefined };
  boost: { source: QuestBonusSource; percent: number } | null;
}

function readQuestOnDay(store: NativeFactStore, at: QuestAt): NativeFactResult<QuestReading> {
  const identity = readBaneDay(store, at.game_id, at.home, at.day);
  if (!identity.known) return identity;
  const bane = identity.known.bane;
  const kind = bane?.quest ?? dailyQuest(at.seed, at.day.index);
  const quest = questCatalog.find(({ id }) => id === kind);
  if (!quest) throw new Error(`Missing quest ${kind}`);
  const facts = readQuestFacts(store, at, kind, bane);
  if (!facts.known) return facts;
  const { progress, receipts, bonus, fragments } = facts.known;
  const boost =
    bonus === null
      ? null
      : { source: bonus, percent: questBonusFrom(questBonusPercents(questBonusPercent(at.rules)), bonus) };
  const level = progress.completed_level || at.structure.base.level + 1;
  const won = bane?.type === "world" && baneBroken(bane, at.timestamp);
  const grants = (receipts.ordinary ? 0 : 1) + (won && !receipts.bonus ? 1 : 0);
  const state =
    progress.completed_level === 0 ? "running" : !receipts.ordinary ? "done" : grants > 0 ? "again" : "collected";
  const reward =
    grants === 0
      ? receivedReward(receipts)
      : questReward(
          at.rules,
          level,
          boost?.percent ?? 0,
          grants,
          state === "running" || state === "done" ? fragments : NO_FRAGMENT_DRIP,
        );
  return {
    known: {
      quest,
      bane,
      target: questTarget(store, at, kind, level),
      progress: progress.progress,
      state,
      reward,
      receipts,
      boost,
    },
  };
}

function questTarget(store: NativeFactStore, at: QuestAt, kind: number, level: number): bigint {
  if (kind < nativeQuestConstants.QUEST_COUNT) {
    const target = at.rules.base_counts[kind * 4 + level - 1];
    if (!target) throw new Error(`Missing ordinary quest target ${kind} at level ${level}`);
    return BigInt(target);
  }
  const rules = store.require("BaneRules", { game_id: at.game_id });
  const target = rules.quest_counts[(kind - nativeQuestConstants.STAND) * 4 + level - 1];
  if (!target) throw new Error(`Missing bane quest target ${kind} at level ${level}`);
  return target;
}

function readQuestProgress(store: NativeFactStore, at: QuestAt, kind: number) {
  const { game_id, home } = at;
  const progress = store.requireOrAbsent("QuestProgress", { game_id, home, day: at.day.index });
  if (!progress.known || progress.known.completed_level !== 0 || kind !== nativeQuestConstants.UPGRADE) return progress;
  const upgrade = store.get("QuestUpgrade", { game_id, home });
  if (!upgrade) {
    const absent = store.absenceKnown("QuestUpgrade", { game_id, home });
    return absent.known ? progress : { unknown: absent.unknown };
  }
  if (Number(upgrade.day) + nativeQuestConstants.UPGRADE_DAYS_BEFORE < at.day.index) return progress;
  return { known: { ...progress.known, progress: 1n, completed_level: at.structure.base.level + 1 } };
}

function readQuestFacts(store: NativeFactStore, at: QuestAt, kind: number, bane: BaneDay | null) {
  const { game_id, home } = at;
  const key = { game_id, home, day: at.day.index };
  const progress = readQuestProgress(store, at, kind);
  if (!progress.known) return { unknown: progress.unknown };
  const ordinary = readReceipt(store, "LaborGrant", key, at.structure.owner);
  if (!ordinary.known) return ordinary;
  const extra: NativeFactResult<{ row: NativeRows["BaneGrant"] | undefined }> =
    bane?.type === "world" ? readReceipt(store, "BaneGrant", key, at.structure.owner) : { known: { row: undefined } };
  if (!extra.known) return extra;
  const bonus = readQuestBonus(store, at.structure, at.structure.owner, at.timestamp);
  if (!bonus.known) return bonus;
  const fragments = ordinary.known.row
    ? { known: NO_FRAGMENT_DRIP }
    : readDailyQuestFragmentDrip(store, game_id, at.structure.owner, at.timestamp, at.day.index);
  if (!fragments.known) return fragments;
  return {
    known: {
      progress: progress.known,
      bonus: bonus.known.source,
      fragments: fragments.known,
      receipts: { ordinary: ordinary.known.row, bonus: extra.known.row },
    },
  };
}

function readReceipt(
  store: NativeFactStore,
  model: "LaborGrant" | "BaneGrant",
  key: { game_id: number; home: number; day: number },
  account: bigint,
): NativeFactResult<{ row: NativeRows["LaborGrant"] | undefined }> {
  const row = store.get(model, key);
  if (row) return { known: { row } };
  const absent = store.absenceKnown(model, { ...key, account });
  return absent.known ? { known: { row: undefined } } : { unknown: absent.unknown };
}

export function readQuestBonus(
  store: NativeFactStore,
  home: QuestHome,
  owner: bigint,
  timestamp?: number,
): NativeFactResult<{ source: QuestBonusSource | null }> {
  const gameId = home.game_id;
  const seal = readSeasonPass(store, gameId, owner);
  if (!seal.known) return seal;
  if (seal.known.present) return { known: { source: "seal" } };
  const { realm_id, has_wonder } = home.metadata;
  const settled = store.get("SettledRealm", { game_id: gameId, realm_id })?.home === BigInt(home.entity_id);
  const realm = presentOrKnownAbsent(store, "SettledRealm", settled || undefined, {
    game_id: gameId,
    home: Number(home.entity_id),
  });
  if (!realm.known) return realm;
  if (settled && has_wonder) return { known: { source: "wonder" } };
  const boost = readQuestBoost(store, gameId, owner, timestamp);
  return boost.known ? { known: { source: boost.known.present ? "boost" : settled ? "realm" : null } } : boost;
}

function readQuestBoostRow(
  store: NativeFactStore,
  gameId: number,
  account: bigint,
): NativeFactResult<{ expiresAt: bigint | null }> {
  const key = { game_id: gameId, account };
  const row = store.get("QuestBoost", key);
  if (row) return { known: { expiresAt: row.expires_at } };
  const absence = store.absenceKnown("QuestBoost", key);
  return absence.known ? { known: { expiresAt: null } } : { unknown: absence.unknown };
}

function readQuestBoost(
  store: NativeFactStore,
  gameId: number,
  account: bigint,
  timestamp: number | undefined,
): NativeFactResult<{ present: boolean }> {
  const boost = readQuestBoostRow(store, gameId, account);
  if (!boost.known) return boost;
  return {
    known: {
      present: boost.known.expiresAt !== null && timestamp !== undefined && BigInt(timestamp) < boost.known.expiresAt,
    },
  };
}

export type { FragmentSpendCommand };

export function fragmentsSold(store: NativeFactStore, gameId: number): boolean {
  return sellsFragments(store.get("GameRelease", { game_id: gameId }), store.get("SliceRules", { game_id: gameId }));
}

export function fragmentCommandSold(store: NativeFactStore, gameId: number, command: GameCommand): boolean {
  return sellsFragmentCommand(
    store.get("GameRelease", { game_id: gameId }),
    store.get("SliceRules", { game_id: gameId }),
    command,
  );
}

const sellsFragmentCommand = (
  release: { readonly release_id: number } | undefined,
  rules: { readonly command_mask: bigint } | undefined,
  command: GameCommand,
): boolean =>
  release !== undefined &&
  release.release_id >= nativeReleaseConstants.SEAL_RELEASE &&
  rules !== undefined &&
  isCommandEnabled(rules, command);

const sellsFragments = (
  release: { readonly release_id: number } | undefined,
  rules: { readonly command_mask: bigint } | undefined,
): boolean =>
  release !== undefined &&
  release.release_id >= nativeReleaseConstants.SEAL_RELEASE &&
  rules !== undefined &&
  spendsFragments(rules);

export const visibleFragmentsBalance = (balance: number | null, sold: boolean): number | null => {
  if (balance !== null && balance > 0) return balance;
  return sold ? balance : null;
};

export function readSeasonPass(
  store: NativeFactStore,
  gameId: number,
  account: bigint,
): NativeFactResult<{ present: boolean }> {
  const key = { game_id: gameId, account };
  return presentOrKnownAbsent(store, "Seal", store.get("Seal", key), key);
}

const SECONDS_PER_DAY = 86_400;
const MAX_WELCOME_DRIP_CLAIMS = Math.floor(nativeFragmentConstants.WELCOME_PACK_BOOST_SECONDS / SECONDS_PER_DAY);

function readClaimedQuestDays(
  store: NativeFactStore,
  gameId: number,
  account: bigint,
): NativeFactResult<{ days: ReadonlySet<number> }> {
  const absence = store.absenceKnown("LaborGrant", { game_id: gameId, home: 0, day: 0, account });
  if (!absence.known) return { unknown: absence.unknown };
  const days = new Set<number>();
  for (const row of store.inGame("LaborGrant", gameId)) {
    if (row.account === account) days.add(Number(row.day));
  }
  return { known: { days } };
}

function readSealRow(
  store: NativeFactStore,
  gameId: number,
  account: bigint,
): NativeFactResult<{ grantedAt: bigint | null }> {
  const key = { game_id: gameId, account };
  const row = store.get("Seal", key);
  if (row) return { known: { grantedAt: row.granted_at } };
  const absence = store.absenceKnown("Seal", key);
  return absence.known ? { known: { grantedAt: null } } : { unknown: absence.unknown };
}

function welcomeClaimBounds(
  calendar: SeasonCalendar,
  claimedDays: ReadonlySet<number>,
  boostStart: number,
  boostEnd: number,
  excludeDay?: number,
): { min: number; max: number } {
  let min = 0;
  let max = 0;
  for (const claimedDay of claimedDays) {
    if (claimedDay === excludeDay) continue;
    const bounds = dayAtIndex(calendar, claimedDay);
    if (bounds.end <= boostStart || bounds.start >= boostEnd) continue;
    max += 1;
    if (bounds.start >= boostStart && bounds.end <= boostEnd) min += 1;
  }
  return { min, max };
}

export function readDailyQuestFragmentDrip(
  store: NativeFactStore,
  gameId: number,
  account: bigint,
  timestamp: number,
  day?: number,
): NativeFactResult<QuestFragmentDrip> {
  const seal = readSealRow(store, gameId, account);
  if (!seal.known) return seal;
  const boost = readQuestBoostRow(store, gameId, account);
  if (!boost.known) return boost;
  const sealPresent = seal.known.grantedAt !== null;
  const boostActive = boost.known.expiresAt !== null && BigInt(timestamp) < boost.known.expiresAt;
  if (!sealPresent && !boostActive) return { known: NO_FRAGMENT_DRIP };
  const claimed = readClaimedQuestDays(store, gameId, account);
  if (!claimed.known) return claimed;
  const claimedToday = day !== undefined && claimed.known.days.has(day);
  const calendar = boostActive || claimedToday ? seasonCalendar(store, gameId) : undefined;
  const dayStart = claimedToday ? dayAtIndex(calendar!, day!).start : undefined;
  const sealDrip = nativeFragmentConstants.SEAL_DAILY_QUEST_FRAGMENTS;
  const sealMin = sealPresent && !claimedToday ? sealDrip : 0;
  const sealMax = sealPresent && (!claimedToday || Number(seal.known.grantedAt!) > dayStart!) ? sealDrip : 0;
  let welcomeMin = 0;
  let welcomeMax = 0;
  if (boostActive) {
    const boostEnd = Number(boost.known.expiresAt!);
    const boostStart = boostEnd - nativeFragmentConstants.WELCOME_PACK_BOOST_SECONDS;
    const used = welcomeClaimBounds(calendar!, claimed.known.days, boostStart, boostEnd, day);
    const welcomeDrip = nativeFragmentConstants.WELCOME_PACK_DAILY_QUEST_FRAGMENTS;
    if (!claimedToday && used.max < MAX_WELCOME_DRIP_CLAIMS) welcomeMin = welcomeDrip;
    if ((!claimedToday || boostStart > dayStart!) && used.min < MAX_WELCOME_DRIP_CLAIMS) welcomeMax = welcomeDrip;
  }
  return { known: { min: sealMin + welcomeMin, max: sealMax + welcomeMax } };
}

export function questRewardOverflow(
  store: NativeFactStore,
  gameId: number,
  home: number,
  reward: Pick<Reward, "labor" | "essence">,
  timestamp: number,
): QuestRewardOverflow {
  const manager = new ResourceManager(store, home, gameId);
  return {
    labor: resourceOverflow(manager, ResourcesIds.Labor, reward.labor, timestamp),
    essence: resourceOverflow(manager, ResourcesIds.Essence, reward.essence, timestamp),
  };
}

function resourceOverflow(manager: ResourceManager, resource: ResourcesIds, amount: bigint, timestamp: number): number {
  if (amount <= 0n) return 0;
  const limit = manager.storeLimit(resource);
  if (limit === undefined) return 0;
  const held = manager.balanceWithProduction(timestamp, resource);
  if (!held) return 0;
  const balance = BigInt(Math.floor(held.balance));
  const room = limit > balance ? limit - balance : 0n;
  if (amount <= room) return 0;
  return Number((amount - room) / RESOURCE_PRECISION_BIGINT);
}

function questReward(
  rules: { labor: bigint; essence: bigint },
  level: number,
  bonusPercent: number,
  grants: number,
  fragments: QuestFragmentDrip,
): Reward {
  const percent = BigInt(questRewardPercent(level - 1, bonusPercent));
  return {
    labor: ((rules.labor * percent) / 100n) * BigInt(grants) * RESOURCE_PRECISION_BIGINT,
    essence: ((rules.essence * percent) / 100n) * BigInt(grants) * RESOURCE_PRECISION_BIGINT,
    fragments,
  };
}

function receivedReward(receipts: QuestReading["receipts"]): Reward {
  return {
    labor: (receipts.ordinary?.amount ?? 0n) + (receipts.bonus?.amount ?? 0n),
    essence: (receipts.ordinary?.essence ?? 0n) + (receipts.bonus?.essence ?? 0n),
    fragments: NO_FRAGMENT_DRIP,
  };
}

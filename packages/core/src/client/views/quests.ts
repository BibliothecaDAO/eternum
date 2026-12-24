import { SCOPE_INPUT_MODELS } from "../../sync/model-manifest";
import {
  type FragmentSpendCommand,
  dailyQuests,
  questRewardPercent,
  ResourcesIds,
  StructureType,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";
import {
  nativeFragmentConstants,
  nativeOffers,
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
import { seasonCalendar } from "./season-calendar";

export const DAILY_QUEST_MODELS = [
  ...SCOPE_INPUT_MODELS,
  "QuestRules",
  "QuestProgress",
  "QuestUpgrade",
  "LaborGrant",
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

const questBonusFrom = (percents: QuestBonusPercents, source: QuestBonusSource): number =>
  source === "realm" ? percents.realm : percents.full;

export const settledRealmBonus = (percents: QuestBonusPercents, realmId: number): number =>
  questBonusFrom(percents, canonicalRealm(realmId).wonder === null ? "realm" : "wonder");

type QuestHome = Pick<NativeRows["Structure"], "game_id" | "entity_id" | "metadata">;

export function readDailyQuest(store: NativeFactStore, gameId: number, home: number, timestamp: number) {
  const at = questCalendar(store, gameId, home, timestamp);
  return at && { day: at.day.index, reading: readQuestOnDay(store, at) };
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
  quest: (typeof dailyQuests)[number];
  target: bigint;
  progress: bigint;
  state: "running" | "done" | "collected";
  /** Resource precision for the next collection, or the exact received total once nothing waits. */
  reward: Reward;
  /** The actual amounts, in resource precision, including storage-cap clipping. */
  receipt: NativeRows["LaborGrant"] | undefined;
  boost: { source: QuestBonusSource; percent: number } | null;
}

function readQuestOnDay(store: NativeFactStore, at: QuestAt): NativeFactResult<QuestReading> {
  const kind = dailyQuest(at.seed, at.day.index);
  const quest = dailyQuests.find(({ id }) => id === kind);
  if (!quest) throw new Error(`Missing quest ${kind}`);
  const facts = readQuestFacts(store, at, kind);
  if (!facts.known) return facts;
  const { progress, receipt, bonus, fragments } = facts.known;
  const boost =
    bonus === null
      ? null
      : { source: bonus, percent: questBonusFrom(questBonusPercents(questBonusPercent(at.rules)), bonus) };
  const level = progress.completed_level || at.structure.base.level + 1;
  const state = receipt ? "collected" : progress.completed_level === 0 ? "running" : "done";
  return {
    known: {
      quest,
      target: questTarget(at.rules, kind, level),
      progress: progress.progress,
      state,
      reward: receipt ? receivedReward(receipt) : questReward(at.rules, level, boost?.percent ?? 0, fragments),
      receipt,
      boost,
    },
  };
}

function questTarget(rules: NativeRows["QuestRules"], kind: number, level: number): bigint {
  const target = rules.base_counts[kind * 4 + level - 1];
  if (!target) throw new Error(`Missing quest target ${kind} at level ${level}`);
  return BigInt(target);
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

function readQuestFacts(store: NativeFactStore, at: QuestAt, kind: number) {
  const { game_id, home } = at;
  const key = { game_id, home, day: at.day.index };
  const progress = readQuestProgress(store, at, kind);
  if (!progress.known) return { unknown: progress.unknown };
  const receipt = readReceipt(store, key, at.structure.owner);
  if (!receipt.known) return receipt;
  const bonus = readQuestBonus(store, at.structure, at.structure.owner, at.timestamp);
  if (!bonus.known) return bonus;
  const fragments = receipt.known.row
    ? { known: NO_FRAGMENT_DRIP }
    : readDailyQuestFragmentDrip(store, game_id, at.structure.owner, at.timestamp, at.day.index);
  if (!fragments.known) return fragments;
  return {
    known: {
      progress: progress.known,
      bonus: bonus.known.source,
      fragments: fragments.known,
      receipt: receipt.known.row,
    },
  };
}

function readReceipt(
  store: NativeFactStore,
  key: { game_id: number; home: number; day: number },
  account: bigint,
): NativeFactResult<{ row: NativeRows["LaborGrant"] | undefined }> {
  const row = store.get("LaborGrant", key);
  if (row) return { known: { row } };
  const absent = store.absenceKnown("LaborGrant", { ...key, account });
  return absent.known ? { known: { row: undefined } } : { unknown: absent.unknown };
}

function readQuestBonus(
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
const WELCOME_BOOST_DAYS = nativeOffers.Welcome.questBoostDays;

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
    const boostStart = boostEnd - WELCOME_BOOST_DAYS * SECONDS_PER_DAY;
    const used = welcomeClaimBounds(calendar!, claimed.known.days, boostStart, boostEnd, day);
    const welcomeDrip = nativeFragmentConstants.WELCOME_PACK_DAILY_QUEST_FRAGMENTS;
    if (!claimedToday && used.max < WELCOME_BOOST_DAYS) welcomeMin = welcomeDrip;
    if ((!claimedToday || boostStart > dayStart!) && used.min < WELCOME_BOOST_DAYS) welcomeMax = welcomeDrip;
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
  const lost = (resource: ResourcesIds, amount: bigint) =>
    overflowOf(manager.storeLimit(resource), heldAt(manager, resource, timestamp), amount);
  return { labor: lost(ResourcesIds.Labor, reward.labor), essence: lost(ResourcesIds.Essence, reward.essence) };
}

export function questFitsAfterUpgrade(
  store: NativeFactStore,
  gameId: number,
  home: number,
  costs: readonly { resource: number; amount: number }[],
  timestamp: number,
): boolean {
  const at = questCalendar(store, gameId, home, timestamp);
  if (!at) return false;
  const level = at.structure.base.level + 1;
  const upgraded = { ...at, structure: { ...at.structure, base: { ...at.structure.base, level } } };
  const reading = readQuestOnDay(store, upgraded).known;
  if (reading?.state !== "done") return false;
  const manager = new ResourceManager(store, home, gameId);
  const fits = (resource: ResourcesIds, reward: bigint) => {
    const held = heldAt(manager, resource, timestamp);
    const cost = costs.find((each) => each.resource === resource)?.amount ?? 0;
    const left = held === undefined ? undefined : held - BigInt(Math.ceil(cost)) * RESOURCE_PRECISION_BIGINT;
    return overflowOf(manager.storeLimitAt(level, resource), left, reward) === 0;
  };
  return fits(ResourcesIds.Labor, reading.reward.labor) && fits(ResourcesIds.Essence, reading.reward.essence);
}

function heldAt(manager: ResourceManager, resource: ResourcesIds, timestamp: number): bigint | undefined {
  const held = manager.balanceWithProduction(timestamp, resource);
  return held && BigInt(Math.floor(held.balance));
}

function overflowOf(limit: bigint | undefined, held: bigint | undefined, amount: bigint): number {
  if (amount <= 0n || limit === undefined || held === undefined) return 0;
  const room = limit > held ? limit - held : 0n;
  if (amount <= room) return 0;
  return Number((amount - room) / RESOURCE_PRECISION_BIGINT);
}

function questReward(
  rules: { labor: bigint; essence: bigint },
  level: number,
  bonusPercent: number,
  fragments: QuestFragmentDrip,
): Reward {
  const percent = BigInt(questRewardPercent(level - 1, bonusPercent));
  return {
    labor: ((rules.labor * percent) / 100n) * RESOURCE_PRECISION_BIGINT,
    essence: ((rules.essence * percent) / 100n) * RESOURCE_PRECISION_BIGINT,
    fragments,
  };
}

const receivedReward = ({ amount, essence }: NativeRows["LaborGrant"]): Reward => ({
  labor: amount,
  essence,
  fragments: NO_FRAGMENT_DRIP,
});

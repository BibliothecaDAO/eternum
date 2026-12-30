/**
 * The client's phrases (the glossary, frontier-narrative-2026-10/glossary.html, ruled final 7 October 2026, and every
 * screen's words), each spelled once. A screen that needs one imports it from here; nothing else spells it. The rules
 * every client and core's story text share (nouns, numbers, times, names, the voice) are @bibliothecadao/types' words.
 */
import { PREREGISTRATION_TICKETS } from "../../../../../../config/source/frontier/preregistration";
import { FRONTIER_SEASON } from "../../../../../../config/source/frontier/season";
import { APP_HOST } from "../../../config/app-address";
import {
  PRINTED_CODE_LENGTH,
  SHARED_MOMENT_WORDS,
  INVITE_CODE_DAYS,
  sharerName,
  PARTNER_NAMES,
  type InvitedFriendState,
  type Partner,
  type SealCodeRefusal,
  type PurchaseRail,
  type ShopRelayRefusal,
  type SocialProvider,
} from "@realms-world/identity";
import { LAYERSWAP_WALLET_FAMILIES, type LayerswapWalletFamily, type WalletPayNetwork } from "@realms-world/chain";
import type { AttackRefusal, CombatMark, Land, QuestRewardOverflow } from "@bibliothecadao/eternum";
import type { AmbushingFoes } from "@bibliothecadao/eternum/expeditions";
import {
  nativeAchievementConstants,
  nativeFragmentConstants,
  nativeRingConstants,
  type AchievementName,
  type AchievementPlace,
  type BoonKind,
  type QuestBonusSource,
  type ShopItemKind,
  type PackForSale,
  type ShopPackId,
  FIRST_PURCHASE_FRAGMENTS,
} from "@bibliothecadao/eternum/game-client";
import {
  ARMY_RELIC_KINDS,
  sharedWords,
  aspectName,
  type AspectId,
  formatAmount,
  formatDollars,
  formatExact,
  formatFigure,
  frontierTroopName,
  GIFT_ARCHER_SKIN,
  RealmLevels,
  type TroopType,
  type VeilBossKind,
  type PrizePoolName,
  formatPercent,
  formatCount,
  formatDate,
  type PluralForms,
  formatShort,
  FRIEND_FRAGMENTS,
  LEADER_EXTRA_FRAGMENTS,
  formatClockTime,
  formatDuration,
  ResourcesIds,
  formatCharge,
  formatRate,
  resourceName,
  structureName,
  StructureType,
  formatHeldAgainst,
  layerName,
  tierNumeral as rankNumeral,
  asRanked,
  type RankedWords,
  type QuestUnit,
  validUnixSeconds,
  DATE_LOCALE,
  type Language,
  LANGUAGE,
  type Translation,
} from "@bibliothecadao/types";

/** A step on that scale, common (1) to legendary (5). */
export type Tier = 1 | 2 | 3 | 4 | 5;
export type Rank = 0 | Tier;
/** A tier by its numeral, Common I to Legendary V; untrained is 0. */
export const tierNumeral = (tier: Rank): string => (tier === 0 ? "0" : rankNumeral(tier));
const COUNT_WORDS = {
  army: { one: "army", other: "armies" },
  attack: { one: "attack", other: "attacks" },
  buildablePlot: { one: "buildable plot", other: "buildable plots" },
  building: { one: "building", other: "buildings" },
  exchange: { one: "exchange", other: "exchanges" },
  player: { one: "player", other: "players" },
  realm: { one: "Realm", other: "Realms" },
  troop: { one: "troop", other: "troops" },
} as const satisfies Record<string, PluralForms>;

export { type RankedWords, rankedText } from "@bibliothecadao/types";

const FACTION = sharedWords.faction;

const LEFT = "left";
const DAY = "Day";
/** A day of the season against its last: "Day 10 of 14". */
const dayOfSeason = (day: string, lastDay: string) => `${DAY} ${day} of ${lastDay}`;
/** When the season ends, as a local day and clock time: "Season ends 31 Oct 21:40". */
const seasonEnds = (moment: string) => `Season ends ${moment}`;

/**
 * The day's clock, written here once (live-qa-night-1 P3-8: the HUD said "Tomorrow lasts 1d" where Play said "24h"):
 * when today ends in local clock time, the time left, and how long tomorrow lasts. A day runs 8 to 24 hours, so its
 * lengths read in hours, never days. Each phrase is its words and its reading, for a surface that sets the reading
 * apart; `phraseText` writes it whole: "Day ends 21:40", "7h 14m left", "Tomorrow lasts 24h".
 */
export type ClockPhrase = { words: string; reading: string; readingFirst?: boolean };
const dayLength = (seconds: number | undefined) => formatDuration(seconds, { days: false });
const dayEnds = (endsAt: number | undefined): ClockPhrase => ({
  words: "Day ends",
  reading: formatClockTime(endsAt),
});
const dayLeft = (secondsLeft: number | undefined): ClockPhrase => ({
  words: LEFT,
  reading: dayLength(secondsLeft),
  readingFirst: true,
});
const dayLeftCompact = (secondsLeft: number | undefined): string => dayLength(secondsLeft).split(" ")[0] ?? "";
const tomorrowLasts = (seconds: number | undefined): ClockPhrase => ({
  words: "Tomorrow lasts",
  reading: dayLength(seconds),
});
const phraseText = ({ words, reading, readingFirst }: ClockPhrase): string =>
  readingFirst ? `${reading} ${words}` : `${words} ${reading}`;

const CLOCK_WORDS = {
  starts: "Starts",
  opens: "Opens",
  ends: "Ends",
  expires: "Expires",
  /** A slot's registration: "Entry closes 16:25 · 1h 59m left". */
  closes: "Entry closes",
  /** The next game's registration, before the schedule opens it: "Entry opens 10:25 · in 17m". */
  entryOpens: "Entry opens",
  /** Before the time left to a beginning: "Starts 16:30 · in 2h 4m". */
  in: "in",
} as const;
const gameSpeed = (clockScale: number): string | undefined => (clockScale > 1 ? `${clockScale}×` : undefined);
export type CountdownParts = { days: string; hours: string; minutes: string; seconds: string };

export const countdownParts = (remainingSeconds: number): CountdownParts => {
  const total = Math.max(0, Math.floor(remainingSeconds));
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  const seconds = total % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  return { days: pad(days), hours: pad(hours), minutes: pad(minutes), seconds: pad(seconds) };
};

const UTC_LONG_DAY_MONTH = new Intl.DateTimeFormat(DATE_LOCALE, { day: "numeric", month: "long", timeZone: "UTC" });
const UTC_LONG_DAY_MONTH_YEAR = new Intl.DateTimeFormat(DATE_LOCALE, {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const UTC_CLOCK = new Intl.DateTimeFormat(DATE_LOCALE, {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "UTC",
});

const formatUtcOpening = (unixSeconds: number | null | undefined, nowSeconds: number): string => {
  const valid = validUnixSeconds(unixSeconds);
  if (valid === null) return sharedWords.unknown;
  const date = new Date(valid * 1000);
  const sameYear = date.getUTCFullYear() === new Date(nowSeconds * 1000).getUTCFullYear();
  const day = (sameYear ? UTC_LONG_DAY_MONTH : UTC_LONG_DAY_MONTH_YEAR).format(date);
  return `${day}, ${UTC_CLOCK.format(date)} UTC`;
};

const COUNTDOWN_WORDS = {
  opens: (date: string) => `Opens ${date}`,
  units: { days: "d", hours: "h", minutes: "m", seconds: "s" } satisfies CountdownParts,
  free: "Free to play",
} as const;
const untilOpening = (seconds: number): string => {
  const days = Math.floor(seconds / 86_400);
  return days > 0 ? formatCount(days, { one: "day", other: "days" }) : formatDuration(seconds);
};
const PRESEASON_WORDS = {
  opensIn: (seconds: number) => `Opens in ${untilOpening(seconds)}`,
  seasonOpensIn: (season: number, seconds: number) =>
    `${sharedWords.seasonName(season)} opens in ${untilOpening(seconds)}`,
  line: `Pre-register to win prizes. Press a tower to pick your ${FACTION.one}.`,
  changeTower: `Press another tower to change your ${FACTION.one} until the season opens.`,
  pickShort: `Press a tower to pick your ${FACTION.one}.`,
  changeShort: `Press a tower to change ${FACTION.one}.`,
  changeFaction: `Change ${FACTION.one}`,
  seasonOpened: (aspect: string) => `The season is open, so you cannot change ${FACTION.one}. You stay in ${aspect}.`,
  stayRegistered: "You stay pre-registered",
  registered: "You are pre-registered",
  register: "Pre-register",
  count: (players: number) => `${formatCount(players, COUNT_WORDS.player)} pre-registered`,
  prizes: "Prizes",
  winRealmsNft: "Win a Realms NFT",
  opensAt: (players: number) => `Opens at ${formatCount(players, COUNT_WORDS.player)}`,
  rules: "Rules",
  rulesTitle: (season: number) => `${sharedWords.seasonName(season)} pre-registration rules`,
  ticket: `Pre-register, then finish ${PREREGISTRATION_TICKETS.questsNeeded} of the first ${PREREGISTRATION_TICKETS.questDays} daily quests to earn ${formatCount(PREREGISTRATION_TICKETS.own, { one: "ticket", other: "tickets" })}.`,
  friendTicket: `+1 ticket for each friend who joins through your link and earns a ticket (up to ${PREREGISTRATION_TICKETS.mostForFriends}).`,
  level: (players: number) => formatCount(players, COUNT_WORDS.player),
  prize: {
    seal: (count: number) => formatCount(count, sharedWords.ancientSeal),
    "welcome-pack": (count: number) =>
      formatCount(count, { one: SHOP_PACK_WORDS.Welcome, other: `${SHOP_PACK_WORDS.Welcome}s` }),
    fragments: (count: number, amount: number) =>
      `${formatCount(count, { one: "prize", other: "prizes" })} of ${formatCount(amount, sharedWords.fragments)}`,
    "realms-nft": (count: number) => formatCount(count, { one: "Realms NFT", other: "Realms NFTs" }),
  },
  levelsLine: "Each level opens when that many players earn a ticket and adds its prizes. One account per person.",
  orderTitle: "Choose your Order",
  orderLine: (aspect: string) =>
    `Inside ${aspect}. Your Order is the sign on your castle and shields. It gives no bonus.`,
  playAs: (order: string) => `Play as ${order}`,
} as const;
/** The day-done card: "Day 12 done · Realm kept · Day 13 is open", and its one verb. */
const DAY_DONE = "complete";
const DAY_DONE_WORDS = {
  beginDay: (day: number) => `Begin ${DAY} ${formatExact(day)}`,
  upgradedTo: (level: string) => `upgraded to ${level}`,
  finishedQuest: "finished the quest",
  armiesGone: (armies: number, troops: number) =>
    `${armies === 1 ? "Army" : "Armies"} gone: ${formatCount(troops, COUNT_WORDS.troop)}`,
} as const;
const CONTINUE = "Continue";
const WON_THE_SEASON = "won the season";
/** Past the day end's rolling mist, to its summary. */
const SKIP = "Skip";
const FULL_IN = "Full in";
/** A production that never runs out, where its time left would stand. */
const NO_END = "no end";
/** A store's line on its tooltip: "Wheat 1,771 of 6,000 · +5/min · Full in 14h". */
const OF = "of";

const RETRY = "Retry";
const OFFLINE_BANNER = {
  connectionLost: "Connection lost",
  newVersion: "A new version of the game is out",
  reconnecting: "Reconnecting…",
  retry: RETRY,
} as const;
const TRY_AGAIN = "Try again";
const LATER = "Later";
const LOCKED = "Locked";
const OPEN = "Open";
const CLOSE = "Close";
const closeNamed = (name: string) => `Close ${name}`;
const MAX = "Max";
const BRAND = sharedWords.brand;
const PLAYER = "Player";
const NOT_NOW = "Not now";
const OK = "OK";
/** The safe choice on a confirm: the primary. */
const KEEP = "Keep";

/** The resources Frontier's stores hold, by the catalog's names: one casing, at a line's start or inside it. */
const ESSENCE = resourceName(ResourcesIds.Essence, false);
const LABOR = resourceName(ResourcesIds.Labor, false);
const WHEAT = resourceName(ResourcesIds.Wheat, false);
const FISH = resourceName(ResourcesIds.Fish, false);
const WOOD = resourceName(ResourcesIds.Wood, false);
/** The realm's troops, as a store and an army's figure are named. */
const TROOPS = "Troops";
const STAMINA = "stamina";
const staminaReading = (current: number | undefined, max: number | undefined) =>
  `${formatExact(current)}/${formatExact(max)}`;
const staminaLabel = (current: number, max: number) => `${STAMINA_TITLE} ${staminaReading(current, max)}`;

/** The HUD's tab for everything the player holds. */
const EMPIRE = "Empire";
/** The places: the nav's words. */
const REALM = "Realm";
const STARKNET_BUNKER = "Starknet Bunker";

const COSMETICS_WORDS = {
  title: "Cosmetics",
  families: { wonder: "Wonder", "season-1": "Season 1", devcon: "Devcon", starknet: "Starknet", base: "Base" },
  devcon: "Devcon",
  goldenDevcon: "Golden Devcon",
  starknetBunker: STARKNET_BUNKER,
  bunkerSkin: { figure: formatExact(1), label: "Realm skin" },
  bunkerAsk: {
    title: `Free ${STARKNET_BUNKER} skin`,
    line: (fragments: number) =>
      `Connect a Starknet wallet to get this ${REALM} skin and ${formatCount(fragments, sharedWords.fragments)}.`,
  },
  courtyardKeep: "Courtyard Keep",
  matchesYourAspect: `Matches your ${FACTION.one}`,
  anyRealm: "Any Realm",
  classicLook: "Classic look",
  equip: "Equip",
  equipping: "Equipping…",
  equipped: "Equipped",
  useBase: "Use Base",
  useAuto: "Auto",
  signInToEquip: "Sign in to equip",
  settleToEquip: "Create a Realm to equip",
  needsRealmAspect: `Needs a Realm in a ${FACTION.one}`,
  equipUnavailable: "You cannot equip skins in this game",
  seasonOneHolders: `${sharedWords.ancientSeal.one} holders in ${sharedWords.seasonName(1)} only`,
  eventExclusive: "Event exclusive",
  connectStarknetWallet: "Connect a Starknet wallet",
  connectWallet: "Connect wallet",
  wonderOnly: "Wonder Realms only",
  locked: LOCKED,
  castle: "Castle",
  states: {
    worn: "Worn",
    owned: "Owned",
    season: "Season",
    event: "Event",
    wallet: "Gift",
    wonder: "Wonder",
    seal: sharedWords.ancientSeal.one,
  },
  open: OPEN,
} as const;
const KNIGHTS = sharedWords.frontierTroopNames.Knight;
const GIFT_ARCHER_NAME = "Gilded Bone";
const WITH_FIRST_PAYMENT = "with your first payment";
const ARMY_SKIN_WORDS = {
  knights: {
    1: "Sunforged Brass",
    2: "Alabaster Choir",
    3: "Vitriol Scorch",
    4: "Astral Compass",
  } as const satisfies Record<AspectId, string>,
  archer: GIFT_ARCHER_NAME,
  wornBy: (troops: string) => `Worn by your ${troops}`,
  wornWhenPlaying: (aspect: string) => `Worn when you play ${aspect}`,
  withTheSeal: (count: number) => `The ${sharedWords.ancientSeal.one} opens all ${formatExact(count)}`,
  withFirstPurchase: `Free ${WITH_FIRST_PAYMENT}`,
  army: "Army",
  sealShort: (missing: number) => `You need ${formatExact(missing)} more ${sharedWords.fragments.other}`,
  sealFor: (fragments: number) =>
    `${sharedWords.ancientSeal.one}, ${formatExact(fragments)} ${sharedWords.fragments.other}`,
  openShop: "Open Shop",
  sealSkins: (count: number) => `${formatExact(count)} ${KNIGHTS.one} skins`,
  sealSkinsLine: `to keep · ${KNIGHTS.other} wear the one for your ${FACTION.one}`,
} as const;
const MAP_VIEW = "Map view";
const WORLD = "World";
const REALM_CARD_WORDS = {
  nextRank: "Next rank",
  needs: "Needs",
  stores: "Stores",
  bag: "Bag",
  lordsReading: "loading wallet…",
  lordsUnread: "could not load wallet",
  noAnswer: "Failed",
} as const;
const RESEARCH = "Research";
const CHAT = "Chat";
const MENU = "Menu";
const unreadChatMessages = (count: number) => `Unread chat messages: ${count}`;
const unreadFeedEvents = (count: number) => `Unread feed events: ${count}`;
const unreadUpdates = (count: number) => `Unread updates: ${count}`;

/** The Menu's rows and its two buttons. */
const TODAY = "Today";
const YESTERDAY = "Yesterday";
const TODAY_WORDS = {
  ends: (endsAt: number | undefined) => `Ends ${formatClockTime(endsAt)}`,
  yesterdaysRecap: "Yesterday's recap",
} as const;
const MILITARY = "Military";
const NO_HOLDING_MATCHES = "No holding matches.";
const FIND_HOLDING = "Find a holding…";
/** A store at its limit. */
const FULL = "Full";
/**
 * What the castle holds of a resource, and how much: its storage (owner, 26 October: "store its storage"). The one word
 * for it, on every card that says it.
 */
const STORAGE = "Storage";
const storeAdds = (amount: number) => `${formatShort(amount, { signed: true })} ${STORAGE.toLowerCase()}`;
/** On a payout's Full mark: the storage took what it had room for. */
const REST_DID_NOT_FIT = "Full: extra waits on cart";
/** The most troops one army takes, as a castle level sets it (owner, 26 October: "max army size you mean"). */
const MAX_ARMY_SIZE = "Max army size";
/** What a castle level gives, on its card: the one wording for each (owner, 26 October). */
const ARMY_SLOTS = "Army slots";
const CASTLE_GIVES = {
  plots: "Plots",
  wheatStorage: `${WHEAT} ${STORAGE.toLowerCase()}`,
  laborStorage: `${LABOR} ${STORAGE.toLowerCase()}`,
  slots: ARMY_SLOTS,
  maxArmySize: MAX_ARMY_SIZE,
} as const;
const SEASON = "Season";
/** The season board's columns, by their heads; the two number columns' full names on the heads' tooltip. */
const RANK = "Rank";
const SITES = "Sites";
const SITES_CLEARED = "Sites cleared";
const DEEP = layerName(3);
const heldCount = (count: number) => `${formatExact(count)} owned`;
const SHOP_ITEM_WORDS = {
  StaminaRefill: {
    name: "Stamina Refill",
    short: "Refill",
    detail: `No daily limit · ${formatPercent(nativeFragmentConstants.STAMINA_REFILL_DECAY_PERCENT / 100)} less each repeat on the same army today · resets each day · above the ${DEEP}`,
  },
  OathReroll: {
    name: "Oath Reroll",
    short: "Reroll",
    detail: "Swaps one offered Oath",
  },
  FillRelics: {
    name: "Fill Relics",
    short: "Fill Relics",
    wanted: "Relics",
    detail: `Tier I in every empty slot · above the ${DEEP}`,
  },
  Sword: {
    name: "Sword",
    short: "Sword",
    detail: "Doubles the rating one Blitz match of this season wins you",
  },
  Shield: {
    name: "Shield",
    short: "Shield",
    detail: "Halves the rating one Blitz match of this season costs you",
  },
} as const satisfies Record<
  ShopItemKind,
  { readonly name: string; readonly short: string; readonly wanted?: string; readonly detail: string }
>;
const wantedItem = (kind: ShopItemKind): string => {
  const item = SHOP_ITEM_WORDS[kind];
  return "wanted" in item ? item.wanted : item.short;
};
const SHOP_PACK_WORDS = {
  Welcome: "Welcome Pack",
  Expedition: "Expedition Pack",
  Refills10: `${SHOP_ITEM_WORDS.StaminaRefill.name} ×10`,
  Rerolls10: `${SHOP_ITEM_WORDS.OathReroll.name} ×10`,
  FillRelics10: `${SHOP_ITEM_WORDS.FillRelics.name} ×10`,
  SwordsShields5: "Swords and Shields",
  City: "City Pack",
  Kingdom: "Kingdom Pack",
  Empire: "Empire Pack",
  Boss: "Boss Pack",
  Boon: "Boon Pack",
} as const satisfies Record<PackForSale, string>;
const VEIL_BOSS = structureName(StructureType.VeilBoss);
const FRIEND_REWARD = formatCount(FRIEND_FRAGMENTS, sharedWords.fragments);

const SEAL_CODE_WORDS = {
  haveCode: "Have a code?",
  line: `A code gives the ${sharedWords.ancientSeal.one} or the ${SHOP_PACK_WORDS.Welcome}, or joins a friend's invite.`,
  label: "Your code",
  placeholder: `${PRINTED_CODE_LENGTH} letters and digits`,
  redeem: "Apply",
  redeeming: "Applying…",
  heldLine: "Yours for one season: the first you enter.",
  boundLine: "Yours for this season.",
  usedFor: (season: string) => `Your ${sharedWords.ancientSeal.one} for ${season}`,
  refused: {
    invalid_code: `A code is ${PRINTED_CODE_LENGTH} letters and digits.`,
    code_unavailable: "Code is used, expired, or invalid.",
    welcome_pack_held: `You already have the ${SHOP_PACK_WORDS.Welcome}.`,
    own_invite_code: "That is your own invite code.",
    referrer_held: "You already joined through a friend's invite.",
    account_too_old: `An invite code only works in an account's first ${INVITE_CODE_DAYS} days.`,
    already_playing: `An invite code only works before you beat a ${VEIL_BOSS}.`,
  } satisfies Record<SealCodeRefusal, string>,
  joinedInvite: (friend: string | null) =>
    `You joined through ${friend === null ? "a friend" : friend}'s invite. Beat your first ${VEIL_BOSS} and you both get ${FRIEND_REWARD}.`,
  welcomePackGranted: `${SHOP_PACK_WORDS.Welcome} redeemed: it arrives in your season game.`,
} as const;

const OATH_WAITING = "Oath ready: choose which army takes it";
const OATH_PICK = {
  title: "Swear an Oath",
  replaceTitle: "Pick an Oath to replace",
  slotOf: (slot: number, slots: number, troops: string, troop: string) =>
    `Slot ${formatExact(slot)} of ${formatExact(slots)} · ${troops} ${troop}`,
  swear: "Swear",
  chosen: (oath: string) => `${oath}, chosen`,
  replace: (oath: string) => `Replace ${oath}`,
  another: "Choose another",
  reroll: "Reroll",
  rerollFor: (oath: string, price: string) => `Reroll ${oath} for ${price}`,
  rerollWithItem: (oath: string, held: number) =>
    `Reroll ${oath} with 1 ${SHOP_ITEM_WORDS.OathReroll.name} · ${heldCount(held)}`,
  rerollsHeld: (held: number) => heldCount(held),
  rerollQuestion: (oath: string) => `Reroll ${oath} for a new Oath?`,
  rerollPays: (price: string) => `Costs ${price}. Once per card.`,
  rerollPaysItem: `Uses 1 ${SHOP_ITEM_WORDS.OathReroll.name}. Once per card.`,
  replaceQuestion: (lost: string, sworn: string) => `Replace ${lost} with ${sworn}?`,
  replaceLoses: (lost: string) => `You lose ${lost}.`,
  fresh: "New",
  swornInRealm: "Already sworn by your Realm",
  discard: "Discard",
  notChosen: "Could not choose Oath.",
  notRedrawn: "Could not reroll Oath.",
} as const;
const SITE_OATH = { label: "Oath", rule: "Clearing it opens an Oath pick" } as const;
const STRAGGLER_WORDS = {
  shadowCut: (troops: string) =>
    `Clearing it takes ${troops} troops off the ${structureName(StructureType.DeepShadow)}.`,
  relicOdds: (sites: number) => `1 in ${formatExact(sites)} drops a relic.`,
} as const;
const SUPPLY_POST = {
  title: "Outpost",
  chip: "Outpost",
  open: "Outpost open",
  rule: "Beating the boss opens an Outpost: reinforce armies beside it until day end",
  drawsFrom: "Draws from Realm stock",
  endsIn: (seconds: number | undefined) => `Ends in ${dayLength(seconds)}`,
  inRange: "Armies in range",
  beside: (count: number) => `${formatExact(count)} beside Outpost`,
} as const;
const ofAHundred = (percent: number): string => formatPercent(percent / 100);
const ACHIEVEMENTS = {
  title: "Achievements",
  newSteps: (count: number) => `New achievement steps: ${formatExact(count)}`,
  renown: (percent: number) => `Renown ${ofAHundred(percent)}`,
  renownRule: (each: number, most: number) => `+${ofAHundred(each)} per daily quest, up to ${ofAHundred(most)}`,
  done: "Done",
  fresh: "New",
  steps: (done: number, all: number) => `${formatExact(done)} of ${formatExact(all)} steps`,
  progress: (count: number, target: number) => `${formatShort(count)} / ${formatShort(target)}`,
  places: {
    realm: "The Realm",
    surface: `The ${layerName(0)}`,
    dark: "The Dark",
    veil: `The ${layerName(1)}`,
    hollow: `The ${layerName(2)}`,
    deep: `The ${layerName(3)}`,
    rivals: "Rivals",
  } satisfies Record<AchievementPlace, string>,
  names: {
    CROWN: "Crown",
    BUILDER: "Builder",
    SCHOLAR: "Scholar",
    GARDENER: "Gardener",
    KEEPER: "Keeper",
    SHEPHERD: "Shepherd",
    ANGLER: "Angler",
    FIGHTER: "Fighter",
    OATHKEEPER: "Oathkeeper",
    WELL_FINDER: "Well Finder",
    TACTICIAN: "Tactician",
    EXPLORER: "Explorer",
    CHAMPION: "Champion",
    SLAYER: "Slayer",
    CONQUEROR: "Conqueror",
    SEEKER: "Seeker",
    RELIC_MASTER: "Relic Master",
    BREAKER: "Breaker",
    ARCHIVIST: "Archivist",
    ALTAR_GUARD: "Altar Guard",
    MINER: "Miner",
    ALLY: "Ally",
    RAIDER: "Raider",
    DUELIST: "Duelist",
    WARLORD: "Warlord",
  } satisfies Record<AchievementName, string>,
  lines: {
    CROWN: "Reach City, Kingdom, and Empire",
    BUILDER: "Buildings standing at one time",
    SCHOLAR: "Learn research levels",
    GARDENER: `${nativeAchievementConstants.GARDEN_PLACE_KINDS} kinds of place helping a building`,
    KEEPER: "Free different pet kinds from the Mist",
    SHEPHERD: "Complete pet families of three",
    ANGLER: "Catch different kinds of fish",
    FIGHTER: `Beat guards on the ${layerName(0)}`,
    OATHKEEPER: `Swear Oaths at shrines or ${sharedWords.beastNames.wraith}`,
    WELL_FINDER: "Use wells on the map",
    TACTICIAN: "Beat foes half your size, low losses",
    EXPLORER: "Reveal tiles in the Dark",
    CHAMPION: "Largest guard beaten (in troops)",
    SLAYER: `Beat ${sharedWords.structureNames[StructureType.VeilBoss].other}`,
    CONQUEROR: `Beat ${sharedWords.structureNames[StructureType.VeilBoss].other} at ${formatExact(nativeRingConstants.VEIL_BOSS_POINTS_LIMIT)} points`,
    SEEKER: `Beat stragglers in the ${layerName(2)}`,
    RELIC_MASTER: "Use relics of Tier II or higher",
    BREAKER: `Kill troops on the ${sharedWords.structureNames[StructureType.DeepShadow].one}`,
    ARCHIVIST: "Earn Progress on Archives",
    ALTAR_GUARD: "Minutes guarding Altars",
    MINER: "Earn on Essence cores and mines",
    ALLY: `Guard a ${layerName(3)} site with other Realms`,
    RAIDER: `Take ${layerName(3)} sites from rival ${FACTION.other}`,
    DUELIST: "Beat armies of different rival Realms",
    WARLORD: `Kill rival troops in the ${layerName(3)}`,
  } satisfies Record<AchievementName, string>,
} as const;
const PRIZES = {
  title: "LORDS prizes",
  pools: {
    glory: "Glory pool",
    progress: "Progress pool",
    winnersBonus: "Winners' bonus",
  } satisfies Record<PrizePoolName, string>,
  joins: {
    glory: `Beat a ${sharedWords.structureNames[StructureType.VeilBoss].one} to join`,
    progress: `Guard an Archive in the ${layerName(3)} to join`,
    winnersBonus: `For the winning ${FACTION.one}, shared by Progress.`,
  } satisfies Record<PrizePoolName, string>,
  pool: "Pool",
  ifEndedNow: "if the season ended now",
  paid: "Paid when the season ends",
} as const;
const CART = {
  title: "Cart at the gate",
  moves: "Moves in when there is room",
  lost: (left: string) => `Lost when the day ends (${left})`,
} as const;
const SECONDS_A_MINUTE = 60;
const VEIL_BOSS_WORDS = {
  now: "Now",
  most: "At most",
  power: "Power",
  powerOf: {
    Hydra: (n) => `Venom ${formatExact(n)}`,
    Wyvern: (n) => `Inferno ${ofAHundred(n)}`,
    Ammit: (n) => `Thick Hide ${ofAHundred(n)}`,
    Kappa: (n) => `Drain ${formatExact(n)}`,
    Kitsune: (n) => `Charm ${ofAHundred(n)}`,
    Basilisk: (n) => `Execution ${ofAHundred(n)}`,
  } satisfies Record<VeilBossKind, (strength: number) => string>,
  wins: {
    Hydra: (n, tickSeconds) =>
      `Beat it: until the day ends, foes you hit lose ${formatExact((n * SECONDS_A_MINUTE) / tickSeconds)} troops a minute.`,
    Wyvern: (n) =>
      `Beat it: until the day ends, hits in a row on one foe add ${ofAHundred(n)} damage (up to ${formatExact(nativeRingConstants.INFERNO_STEPS)}).`,
    Ammit: (n) => `Beat it: until the day ends, a shield of ${ofAHundred(n)} of your troops takes losses first.`,
    Kappa: (n) => `Beat it: until the day ends, each hit takes ${formatExact(n)} stamina from a rival army.`,
    Kitsune: (n) => `Beat it: until the day ends, foes you hit deal ${ofAHundred(n)} less damage.`,
    Basilisk: (n) => `Beat it: until the day ends, a hit that kills ${ofAHundred(n)} of a foe kills it all.`,
  } satisfies Record<VeilBossKind, (strength: number, tickSeconds: number) => string>,
  against: "The boss uses this power against you while it lives.",
  grows: (troops: number, inTheFirstRing: number) =>
    `Beating ${layerName(1)} beasts adds 1 point per ${formatExact(troops)} troops (${formatExact(inTheFirstRing)} in ring 1).`,
  outpost: "Its tile becomes your Outpost until the day ends.",
} as const;
const SEASON_CLIMB = {
  rule: "Ranked by sites cleared, then deepest depth",
  climb: "Clear sites with your armies to climb",
} as const;
const LORDS_EARNED = "LORDS earned";
const SETTINGS = "Settings";
/** Settings' row for the keys, and the list it opens in Settings' place. */
const CASTLE_UPGRADE_WORDS = {
  levelUp: "Upgrade",
  create: "Create",
  upgradeTo: (level: string) => `Upgrade to ${level}`,
  upgradeFailed: "Upgrade failed.",
} as const;
const EVENTS_WORDS = {
  /** What Events and its Log say while the player's filter holds no story. */
  nothingYet: "Nothing here yet.",
  /** Frontier's one feed in its rail: the world's history, and lenses on it. */
  feed: "Feed",
  /** The lenses' group, for assistive technology: Events, the Log and the Feed alike. */
  lens: "Show",
  lenses: { important: "Important", all: "All" },
  lensTips: {
    important: "Your battles, captures, and lost armies",
    all: "Everything players do in the world",
  },
  feedAll: "All",
  feedAllTip: "Everything players do in the world",
  feedAspectTip: (aspect: string) => `Everything ${aspect} players do`,
  failed: "Could not load events.",
  unread: "Unread events",
  locationGone: "This event’s location is no longer available",
  vs: "vs",
} as const;
const SETTINGS_WORDS = {
  sound: "Sound",
  graphics: "Graphics",
  shortcuts: "Keyboard shortcuts",
  master: "Master",
  music: "Music",
  effects: "Effects",
  mute: "Mute everything",
  quality: "Quality",
  qualities: { low: "Low", balanced: "Balanced", high: "High" },
  shadows: "Shadows",
  reducedMotion: "Reduced motion",
  reducedMotionLine: "Fewer camera and screen movements",
  haptics: "Vibration",
  appliesAfterReload: "Applies after reload",
  reload: "Reload",
  leaveGame: "Leave game",
  account: "Account",
  signInLine: "Your games, name and wallet",
  nameLine: "Name and portrait",
  alertsLine: "What this device tells you",
  devicesLine: "Browsers that can play as you",
  noDevice: "None yet",
  deviceInUse: "In use",
  deviceAdded: "A browser is added when you enter a game with it.",
  deviceAddedLater: "Added when you enter a game",
  installLine: "Keep Realms as an app",
  aboutRealms: "About Realms",
  aboutLine: "Guide, community, terms",
  version: "Version",
} as const;
const SIGN_IN = "Sign in";

/** An army's two ways across the map, and backing out of an order. */
const EXPLORE = "Explore";
const MOVE = "Move";
const CANCEL = "Cancel";
/** A highlighted tile on its tooltip: ground not yet seen, and troops passed to another of the player's armies. */
const UNEXPLORED = "Unexplored";
/** A player whose name identity could not give: shown as a dash, named so for a screen reader, never the stand-in. */
const NAME_UNAVAILABLE = "Name unavailable";
/** A player whose name identity has not answered yet: an ellipsis, named so for a screen reader, never the stand-in. */
const NAME_WAITING = "Loading name";
const ACCOUNT_WAITING = "Loading account";

const needsHave = (need: string, noun: string, have: string) => `Needs ${need} ${noun}, have ${have}`;
const needsOverLimit = (need: string, noun: string, limit: string) => `Needs ${need} ${noun}, storage holds ${limit}`;
const inTime = (duration: string) => `in ${duration}`;
const NO_PRODUCTION = "no production";
/**
 * Every cost the HUD shows, the cost first and then what is held, as a newcomer reads it: "10 Labor (you have 1,574)".
 * Where a painting already names the resource (a cost chip) the noun is left out: "10 (you have 1,574)". The pair is
 * written as one (formatHeldAgainst), so a cost not yet held never reads as held.
 */
const costLine = (amount: number, held: number | undefined, resource?: ResourcesIds): string => {
  const noun = resource === undefined ? "" : ` ${resourceName(resource, false, amount)}`;
  const pair = formatHeldAgainst(held, amount);
  const holding = held === undefined ? "" : ` (you have ${pair.held})`;
  return `${pair.need}${noun}${holding}`;
};

/** What is held against what is needed, as a cost chip reads it: "9,640 / 15K", never an equal pair while short. */
const heldAgainstNeed = (held: number | undefined, need: number): string => {
  const pair = formatHeldAgainst(held, need);
  return `${pair.held} / ${pair.need}`;
};
/** Why a price is above its first, on the arrow beside it, in one line and no sum: "Costs more with each one standing: 2". */
const priceRaised = (standing: string) => `Price rises per copy built: ${standing}`;
/** What a building does, in one line on its card's tooltip: "Wheat +5/min". */
const makes = (noun: string, rate: string) => `${noun} ${rate}`;
const MAKES_NOTHING_YET = "Makes nothing yet";
const PRODUCTION_BUILDING = "production building";
const listed = (names: readonly string[]) => new Intl.ListFormat("en").format(names);
const raisesBeside = (percent: string, targets: readonly string[], far: string | undefined) =>
  `${percent} to every ${listed(targets)} beside it${far === undefined ? "" : `, ${far} two tiles away`}`;
const TURN = "Turn";
const TURN_BUILDING = "Turn the building";
const places = {
  nearby: (percent: string) => `${percent} from places near it`,
  givesNone: "No building near it to help",
  strength: "Strength now",
  fill: (pets: number) => `Fill with ${formatCount(pets, { one: "pet", other: "pets" })}`,
  housing: "Moving…",
  notHoused: "The pet could not move in",
  freePets: "Beat beasts on the map to free pets",
  pets: ({ taken, rooms }: { taken: number; rooms: number }) => `Pets: ${taken} of ${rooms}`,
  fish: ({ taken, rooms }: { taken: number; rooms: number }) => `Fish: ${taken} of ${rooms}`,
  allBuildings: "Buildings",
  likes: (names: readonly string[]) => `Likes: ${names.join(", ")}`,
  dislikes: (names: readonly string[]) => `Dislikes: ${names.join(", ")}`,
  castle: "Castle",
  outerWall: "Outer wall",
};

/** A map plate's words: a thing with no guard, the troops on their way to one. */
const UNDEFENDED = "Undefended";
const SLOT_ADD = "Add";
const SLOT_EMPTY = "Empty";
/**
 * A site as its map hover and its card both name it: its own name, then its kind ("Brimdeep Rift"); the kind alone
 * where it has no name. A kind that is its guard (a camp's Troll) is said once, as the guard, so it is left out here.
 */
const ownerAspect = (aspect: string) => `· ${aspect}`;
const siteTitle = (place: string | undefined, kind: string, guard: string | undefined): string =>
  [place, kind === guard ? undefined : kind].filter(Boolean).join(" ");
const ARRIVING = "Arriving";
/** A done site, and the chests the clears paid (screen-reader words; the screen shows Fl and Ch). */
const CHESTS = "Chests";
const SHRINE = "Shrine";
const WELL = "Well";
const USE = "Use";
const USING = "Using…";
const wellRefillShare = (percent: number): string => `${formatPercent(percent / 100)} max`;
const SITE_USE_WORDS = {
  verb: (site: string) => `${USE} ${site}`,
  shrineGives: "Swear an Oath",
  shrineRule: "Offers this army an Oath · disappears on use",
  wellRule: (gain: string) => `${gain} ${STAMINA} · disappears on use`,
  wellShareRule: (share: string) => `Refills ${share} ${STAMINA} · disappears on use`,
  wellFull: "Stamina full",
  wellWasted: "Stamina full · this Well would be wasted",
  wellToFull: (gain: string) => `${gain} ${STAMINA} · full`,
  moveBeside: "Move beside to use",
  alreadyUsed: "Site already used",
  oathPickFirst: "Finish your army's Oath pick first",
  failed: "Could not use this site.",
  armyAt: (tiles: number, nearest: boolean) =>
    `${tiles} ${tiles === 1 ? "tile" : "tiles"} away${nearest ? " · nearest" : ""}`,
};
const SPIRE = "Spire";
const SPIRE_LOOK_WORDS = {
  look: "Look",
  lookAt: (layer: string) => `Look at the ${layer}`,
  lookBelow: (layer: string) => `Look below the ${layer}`,
} as const;
const SITE_CLEARED_WORDS = {
  reward: "Clear reward",
  cleared: (site: string) => `Cleared · ${site}`,
} as const;
const loreOf = (site: string) => `${site} lore`;
const ATTACK = "Attack";
const ATTACKING = "Attacking…";
/** On an army's step while the order it was given before is still in flight. */
const ON_ITS_WAY = "Sending…";
/** The order bar while an army's order is in flight and a tile is tapped for it: that tile is its next order. */
const NEXT_ORDER = "Next order";
const AFTER_THIS_ONE = "After this one";
/** Why an attack cannot run, or what it costs, in one line under its button. */
const tooFarFrom = (site: string) => `Too far from the ${site}`;
/**
 * A site's fight card, read as its result will read (the owner's pick, 20 October 2026: "A for the fight"): what this
 * attack does to each side, what it comes to, and under Details the whole fight's figures.
 */
const VERSUS = "VS";
const FIGHT_WORDS = {
  forecast: "Battle forecast",
  willWin: "You will win",
  willLoseArmy: "You will lose this army",
  pickArmy: "Select an army to attack with",
  slotRestarts: "Slot drops to 0 stamina. Oaths stay until day end.",
  holds: "The guard will survive",
  armyHolds: "Their army will survive",
  defeated: "Defeated",
  withRefill: "With a Stamina Refill",
  attackFailed: "The attack failed.",
  staminaCost: (spent: bigint) => `${spent} stamina`,
  oneAttackThenCooldown: (cost: string) => `One attack, then cooldown · ${cost}`,
  outOfStaminaAfter: (exchanges: number) => `Out of stamina after ${formatCount(exchanges, COUNT_WORDS.exchange)}`,
  exchangesFor: (exchanges: number, cost: string) => `${formatCount(exchanges, COUNT_WORDS.exchange)} · ${cost}`,
  yourArmy: "Your army",
  versus: (you: string, target: string) => `${you} vs ${target}`,
  cooldown: (wait: string) => `Battle Cooldown: ${wait}`,
} as const;
const FIGHT_RESULT = {
  victory: "Victory",
  cleared: "cleared",
} as const;
const fightLost = (lost: string, share: string) => `−${lost} · ${share}% lost`;
const NONE_LOST = "None lost";

/** Making something you own better: the castle a level, a building type a tier, an army an attribute tier. */
const UPGRADE = "Upgrade";
const REALM_LEVEL_WORDS = {
  laborProduction: "Labor production",
  settlementLevel: "Settlement level",
  maxLevel: "Max level reached",
  setupFailed: "Realm setup failed.",
} as const;
const ERROR_SCREEN_WORDS = {
  updateTitle: "Game update detected",
  failedTitle: "Something went wrong",
  reloadAssets: "Reload Latest Assets",
  reloadGame: "Reload Game",
} as const;

/** The realm: its castle and levels, its buildings, and the row that counts a full realm's common buildings. */
const CASTLE = "Castle";
/** The castle rows that unlock the three depths beyond the spire. */
const LAYER = "Layer";

/**
 * A realm's spire, its card's words: whose it is, the army it acts for, each depth's entry or why not, and what entering
 * commits that army to.
 */
const SPIRE_WORDS = {
  title: SPIRE,
  lockedAt: (tier: Tier) => `${SPIRE} ${tierNumeral(tier)}`,
  /** The order on the spire's tile; its card then picks the Ethereal layer to enter. */
  order: "Enter the Spire",
  enterLayer: (layer: string) => `Enter the ${layer}`,
  leadsTo: (layer: string) => `${SPIRE} to the ${layer}`,
  show: `Show ${SPIRE}`,
  cannotComeBack: "This army cannot come back up.",
  foreign: "Another Realm's Spire",
  pickArmy: "Select an army beside the Spire",
  away: (army: string) => `${army} must be beside the Spire`,
  inDepth: (army: string, depth: string) => `${army} went to ${depth} today`,
  enterFailed: "The army could not enter the Spire.",
} as const;

const ATTACK_REFUSAL_WORDS = {
  "answer-oath-first": "Choose an Oath first",
  "game-not-started": "The season has not started",
  "game-ended": "The season has ended",
  "expired-army": "An army from an earlier day",
  "target-must-be-unowned": "Only neutral structures can be attacked",
  "own-target": "You already control this",
  "no-attack": "Cannot attack here",
  allied: "Allied armies cannot attack each other",
  "season-immunity": "Under season immunity",
  "village-immunity": "The village is under immunity",
  "out-of-range": "Out of range",
  "unguarded-site": "No guard left: nothing to take",
  "no-troops": "No troops",
  cooldown: "On cooldown",
  "insufficient-stamina": "Not enough stamina",
} as const satisfies Record<AttackRefusal, string>;

const BOON_BAR = "Boon bar";
const DEEP_WORDS = {
  siteAdvice: `Hold a ${DEEP} site or withdraw in time.`,
  title: DEEP,
  gate: "Gate",
  fromGate: (hexes: number) => `${formatExact(hexes)} hexes from your gate`,
  landing: (aspect: string) => `${aspect} lands at its own spot in the ${DEEP}, which moves each day.`,
  settling: `The ${DEEP} is settling for today. Orders open when it is ready`,
  wayDownClosed: `Beat the ${structureName(StructureType.DeepShadow)} to open the ${DEEP} for your ${FACTION.one} until day end.`,
  wayDownOpen: `Open for your ${FACTION.one} until day end.`,
  spireSettling: `The ${DEEP} is settling for today. Each try to enter helps it open.`,
  siteSettling: "Settling",
  syncing: `Loading the ${DEEP}…`,
  orderFailed: `Could not send ${DEEP} order.`,
  purpose: {
    foundation: `Raises ${FACTION.one} Progress while guarded.`,
    core: "Pays Essence by guards.",
    mine: "Pays Labor by guards.",
    altar: `Fills your ${BOON_BAR}. A full bar gives your ${FACTION.one} a next-day Boon and the leading rival a Bane.`,
  },
  tag: {
    heart: "Heart",
    ring: (ring: number) => `Ring ${formatExact(ring)}`,
  },
  side: {
    own: "Yours",
    ally: "Ally",
    rival: "Rival",
    held: "Held",
  },
  perTick: (cadence: string) => `/ ${cadence}`,
  poisonPanel: (troops: number, cadence: string, time: string) =>
    `${DEEP} poison · −${formatExact(troops)} every ${cadence} · ${time} left`,
  poisonCompact: (troops: number, cadence: string, time: string) =>
    `−${formatExact(troops)} / ${cadence} · ${time} left`,
  poisonToken: (troops: number, cadence: string) => `−${formatExact(troops)} troops/${cadence}`,
  poisonTokenShort: (troops: number, cadence: string) => `−${formatAmount(troops)}/${cadence}`,
  poisonTokenBare: (troops: number) => `−${formatAmount(troops)}`,
  poisonTitle: `${DEEP} poison`,
  poisonBreakdownLabel: `${DEEP} poison breakdown`,
  poisonBase: `${DEEP} base drain`,
  poisonVitriol: (troops: number) => `Vitriol Oath (−${formatExact(troops)} troops)`,
  poisonAntidote: (tier: string, troops: number) => `Antidote ${tier} (−${formatExact(troops)} troops)`,
  poisonTotal: "Active total",
  poisonRate: (troops: number, cadence: string) => `${formatExact(troops)} / ${cadence}`,
  poisonTotalRate: (troops: number, cadence: string) => `${formatExact(troops)} troops / ${cadence}`,
  kinds: { height: `${FACTION.one} Progress`, essence: ESSENCE, labor: LABOR, bar: BOON_BAR },
  /** A Deep site's plate on the map: nobody holds it, and what a tick held pays. */
  shared: `Every ${FACTION.one} fights for it`,
  foundationPlate: (height: number) => `+${raceProgress(height)} a tick when guarded`,
  altarPlate: `Fills ${FACTION.one} Boon bar when guarded`,
  glory: (amount: number) => `${formatExact(amount)} Glory`,
  bar: (charge: number, threshold: number) => `${formatExact(charge)} of ${formatExact(threshold)}`,
  guardCount: (filled: number, total: number) => `Guards · ${formatExact(filled)} / ${formatExact(total)}`,
  slotOrder: { cue: "Leftmost fought first", first: "1st", seize: "Clear all to seize" },
  slotShare: (share: number) => formatPercent(share / 100),
  beastTip: (beast: string, mark: string) => `${beast} · ${mark}`,
  slotDrain: (drain: number, cadence: string) => `${drain > 0 ? "−" : ""}${formatExact(drain)}/${cadence}`,
  openSlotTip: (aspect: string) => `Open slot · Owner & ${aspect} allies may guard (one slot per player)`,
  openOwnerSlotTip: "Open slot · Owner may guard (one slot per player)",
  oneSlotPerPlayer: "One slot per player · reinforce your slot",
  guardAmount: (count: number) => `Guard ${formatExact(count)}`,
  reinforceAmount: (count: number) => `Reinforce ${formatExact(count)}`,
  withdrawAmount: (count: number) => `Withdraw ${formatExact(count)}`,
  armyEnds: "Ends this army.",
  transferArmy: (count: number, troop: TroopType) => `${formatExact(count)} ${frontierTroopName(troop, count)}`,
  slotEmpties: "Empties your slot.",
  lastSlotEmpties: "Empties your slot. The site has no other guard.",
  onlyTroops: "Only troops go in. This slot will hold no Oaths or relics until it is emptied.",
  enters: "Enters the slot",
  keepsLoadout: (loadout: string) => `The slot keeps its own: ${loadout}.`,
  bareSlot: "The slot has no Oaths or relics and gains none.",
  emptyFirst: "To bring in Oaths and active Blade, Ward or Antidote, withdraw its troops first.",
  oathReadyGuard: "Oath ready on this army: swear it before it guards.",
  slotTaken: "Another player's guard holds this slot now. Cancel and pick another.",
  undefendedBetween: "The site is undefended between the two.",
  gainsNoLoadout: "This slot gains no Oaths or relics while it holds troops.",
  activateFirst: (names: string, plural: boolean) => `Activate ${names} first to bring ${plural ? "them" : "it"} in.`,
  guardQuestion: (count: number) => `Guard with all ${formatExact(count)}?`,
  reinforceQuestion: (count: number) => `Reinforce with all ${formatExact(count)}?`,
  withdrawQuestion: (count: number) => `Withdraw all ${formatExact(count)}?`,
  undefendedLine: "Place a guard to earn & defend.",
  dayEndLost: "Guards are lost at day's end.",
  addGuard: "Add guard",
  guardWith: (troop: string | undefined) => (troop ? `Guard with ${troop}` : "Add guard"),
  guardShort: "Guard",
  reinforceWith: (troop: string | undefined) => (troop ? `Reinforce with ${troop}` : "Reinforce"),
  reinforceShort: "Reinforce",
  withdraw: "Withdraw",
  noAdjacent: "Move an army beside to guard.",
  alreadyGuarding: "You already hold a guard slot here.",
  slotsFull: (total: number) => `All ${formatExact(total)} guard slots are full.`,
  /** What the army panel's chip of those ticks counts. */
  inTheDeep: `In the ${DEEP}`,
  attack: "Attack",
  take: "Take",
  ownerOnly: "Only the site's owner may guard here",
  pickArmy: `Select an army in the ${DEEP}`,
  otherDay: "Only today's armies can fight here",
  noTroops: "Army has no troops left",
  readingStamina: "Loading stamina…",
  reading: "Loading site…",
  /** The map's order on a Deep site beside the army: its card then offers the site's own verb. */
  order: "Open site",
} as const;
const QUEST_BONUS_HOLDERS = {
  seal: sharedWords.ancientSeal.one,
  wonder: `Wonder ${REALM}`,
  boost: SHOP_PACK_WORDS.Welcome,
  realm: REALM,
} as const satisfies Record<QuestBonusSource, string>;

const boonOnItsDay = (name: string, figure: string, percent: number) => `${name}: ${figure} ${formatExact(percent)}%`;
const lostReward = ({ labor, essence }: QuestRewardOverflow): string =>
  [
    labor > 0 ? `${formatExact(labor)} ${resourceName(ResourcesIds.Labor, false)}` : null,
    essence > 0 ? `${formatExact(essence)} ${resourceName(ResourcesIds.Essence, false)}` : null,
  ]
    .filter((part): part is string => part !== null)
    .join(" and ");
const DAY_BANNER_WORDS = {
  today: "Today",
  quest: "Quest",
  questFrom: (aspect: AspectId) => `${sharedWords.aspectOf(aspectName(aspect))} · ${DAY_BANNER_WORDS.quest}`,
  reading: "Loading today's quest…",
  claim: "Claim",
  claiming: "Claiming…",
  claimed: "Claimed",
  count: (progress: number, target: number, unit: QuestUnit) =>
    `${formatExact(progress)} of ${formatCount(target, unit)}`,
  upgradeDetail: (days: number) => `Anything you built or researched in the last ${formatExact(days)} days counts too.`,
  fraction: (progress: number, target: number) => `${formatShort(progress)}/${formatShort(target)}`,
  fractionFull: (progress: number, target: number) => `${formatExact(progress)}/${formatExact(target)}`,
  boonFigures: {
    Traveller: "stamina recovery",
    Hunter: `${layerName(0)} pay`,
    Worker: "production",
    Warrior: "foe troops",
  } satisfies Record<BoonKind, string>,
  boonOnItsDay,
  boonLine: (name: string, figure: string, percent: number, end: string) =>
    `${boonOnItsDay(name, figure, percent)} until ${end}`,
  rewardAmount: (amount: number, resource: ResourcesIds) =>
    `${formatAmount(amount)} ${resourceName(resource, false, amount)}`,
  fragmentReward: ({ min, max }: { min: number; max: number }) =>
    min === max
      ? `+${formatCount(max, sharedWords.fragments)}`
      : min > 0
        ? `+${formatExact(min)}–${formatCount(max, sharedWords.fragments)}`
        : `Up to +${formatCount(max, sharedWords.fragments)}`,
  questBoost: (percent: number) => `+${formatExact(percent)}%`,
  questBoostFrom: (percent: number, source: keyof typeof QUEST_BONUS_HOLDERS) =>
    `+${formatExact(percent)}% from your ${QUEST_BONUS_HOLDERS[source]}`,
  fragmentRewardShort: ({ min, max }: { min: number; max: number }) =>
    min === max
      ? `+${formatExact(max)}`
      : min > 0
        ? `+${formatExact(min)}–${formatExact(max)}`
        : `Up to +${formatExact(max)}`,
  questFragmentDrip: (drip: { min: number; max: number }) => `${DAY_BANNER_WORDS.fragmentReward(drip)} / quest`,
  storageOverflow: (lost: QuestRewardOverflow) => `Storage full: lose ${lostReward(lost)}`,
  upgradeBeforeClaim: (level: string, lost: QuestRewardOverflow) =>
    `${CASTLE_UPGRADE_WORDS.upgradeTo(level)} first, or lose ${lostReward(lost)}.`,
} as const;
export interface WheatNeed {
  level: "out" | "low";
  farm:
    | { kind: "payable" }
    | { kind: "standing"; count: number; perSecond: number }
    | { kind: "waiting"; seconds: number };
}

/** What a moment's one line needs from the game's rules; the caller reads them, the line only names them. */
export interface OpeningRules {
  ownAspect: AspectId | undefined;
  knightsPerSecond: number;
  troopsAtHome: number;
  spireDepthFactor: number;
  questRenownPercent: number;
  staminaPerSecond: number;
  staminaRefillFragments: number;
  relicMinutesPerTier: number;
  scoutExploreStamina: number;
  exploreStamina: number;
  day?: number;
  dayLeftSeconds?: number;
  firstFight?: { tile: { col: number; row: number }; army: number; attacks: number | null; isArmyPicked: boolean };
  wheat?: WheatNeed;
  veil?: { boss: { attacks: number } | { attacks: null; needs: "castle" | "army" } | undefined };
}

const firstFightLine = (attacks: number | null | undefined): string => {
  if (attacks === null) return "This army cannot win here. Find a weaker foe or bring more troops.";
  return attacks === undefined ? "" : `Your army wins in ${formatCount(attacks, COUNT_WORDS.attack)}.`;
};

const FIRST_FIGHT_PRESS = { army: "Pick your army.", enemy: "Now press the lit enemy." } as const;

const firstFightNextPress = ({ firstFight }: OpeningRules): string => {
  if (!firstFight) return "";
  if (firstFight.attacks === null) return firstFightLine(null);
  return FIRST_FIGHT_PRESS[firstFight.isArmyPicked ? "enemy" : "army"];
};

const VEIL_NEEDS = {
  castle: "Too strong for now. Upgrade the Castle for bigger armies.",
  army: "This army is too small. Send a bigger one.",
} as const;

const spireSight = ({ veil }: OpeningRules): string => {
  if (!veil?.boss) return "";
  return "needs" in veil.boss ? VEIL_NEEDS[veil.boss.needs] : firstFightLine(veil.boss.attacks);
};

const spireLine = (rules: OpeningRules): string => {
  const guards = `Guards are ${formatExact(rules.spireDepthFactor)}x stronger here.`;
  return typeof rules.veil?.boss?.attacks === "number"
    ? `${guards} Hunt beasts to grow the boss and its power.`
    : guards;
};

const BUILD_A_FARM = "Build a Farm";

const wheatLine = ({ wheat }: OpeningRules): string => {
  if (!wheat) return "";
  const { farm } = wheat;
  if (farm.kind === "payable") return `Armies need ${WHEAT}. ${BUILD_A_FARM}.`;
  if (farm.kind === "waiting") return `You can build a Farm in ${formatDuration(farm.seconds)}.`;
  const makes = farm.count === 1 ? "Your Farm makes" : "Your Farms make";
  return `${makes} ${WHEAT}: ${formatRate(farm.perSecond)}.`;
};

const ownAspectLabel = (aspect: AspectId | undefined): string => (aspect !== undefined ? aspectName(aspect) : "");

const dayName = (day: number | string | undefined): string => `${DAY} ${day ?? sharedWords.unknown}`;

export type LessonDoor = (day: number | undefined) => string;

const LESSON_DOORS = {
  day: dayName,
  quest: () => DAY_BANNER_WORDS.quest,
  realm: () => REALM,
  surface: () => layerName(0),
  research: () => RESEARCH,
  season: () => SEASON,
  shop: () => SHOP_WORDS.title,
  menu: () => MENU,
  deploy: () => DEPLOY,
} as const satisfies Record<string, LessonDoor>;

export interface LessonPath {
  readonly path: readonly LessonDoor[];
  readonly says: (...names: string[]) => string;
}

export type LessonLine = string | LessonPath;

export interface LessonLines {
  readonly phone: LessonLine;
  readonly desktop: LessonLine;
}

const throughDoors = (path: readonly LessonDoor[], says: LessonPath["says"]): LessonPath => ({ path, says });

const PRESS_DEPLOY = throughDoors([LESSON_DOORS.deploy], (deploy) => `Press ${deploy} to send an army.`);
const SELECT_AN_ARMY_FOR_RELICS = "Select an army to inspect its relics.";

const OPENING_WORDS = {
  titles: {
    "season0-welcome": () => "Welcome Back",
    oath: () => "Swear an Oath",
    "day-end": (rules: OpeningRules) =>
      rules.dayLeftSeconds !== undefined ? `Day ends in ${dayLength(rules.dayLeftSeconds)}` : "Day Ending",
    spire: () => VEIL_BOSS,
    quest: () => "Today's Quest",
    "daily-quest": () => "Quest Ready",
    essence: () => "Realm Research",
    shop: () => `Stamina and ${sharedWords.ancientSeal.one}`,
    relic: () => "Army Relics",
    "well-lore": () => "Well Lore",
    "shrine-lore": () => "Shrine Lore",
    city: () => "Scouts Unlocked",
    barracks: () => "Build a Barracks",
    deploy: () => "Deploy Your Army",
    explore: () => "Find an Enemy",
    attack: () => "Win Your First Fight",
    wheat: ({ wheat }: OpeningRules) => (wheat?.level === "out" ? `Out of ${WHEAT}` : `Low on ${WHEAT}`),
  },
  lines: {
    "season0-welcome": (rules: OpeningRules) =>
      `Welcome back. Four ${FACTION.other} race in the ${DEEP}. The ${sharedWords.aspectOf(ownAspectLabel(rules.ownAspect))} leads you.`,
    oath: () => `Swear an Oath found at shrines or ${sharedWords.beastNames.wraith}. It lasts until the day ends.`,
    "day-end": () => "Today's map, armies, and cart go when the day ends.",
    spire: spireLine,
    quest: (rules: OpeningRules) =>
      `Each day brings one quest. Finish it for Labor, Essence, and +${formatExact(rules.questRenownPercent)}% Renown.`,
    "daily-quest": () => "Today's quest is done. Claim its Labor and Essence reward.",
    essence: () => "Essence buys permanent upgrades and lore for your Realm.",
    shop: (rules: OpeningRules) =>
      `Stamina returns ${formatRate(rules.staminaPerSecond)}. A refill takes ${formatCount(rules.staminaRefillFragments, sharedWords.fragments)}, or save for a ${sharedWords.ancientSeal.one}.`,
    relic: (rules: OpeningRules) =>
      `Relics last ${formatAmount(rules.relicMinutesPerTier)} minutes per tier. Each army carries ${ARMY_RELIC_SLOTS}.`,
    "well-lore": () => "Well lore is learned. Uncovered wells appear on the map.",
    "shrine-lore": () => "Shrine lore is learned. Uncovered shrines appear on the map.",
    city: (rules: OpeningRules) =>
      `Scouts reveal mist for ${formatAmount(rules.scoutExploreStamina)} stamina instead of ${formatAmount(rules.exploreStamina)}.`,
    barracks: (rules: OpeningRules) => `It raises ${formatRate(rules.knightsPerSecond)} Knights.`,
    deploy: (rules: OpeningRules) =>
      `${formatExact(rules.troopsAtHome)} Knights wait at home. Send an army onto the ${layerName(0)}.`,
    explore: () => "Explore the lit tiles near home to find an enemy. Foes there are weaker.",
    attack: firstFightNextPress,
    wheat: wheatLine,
  },
  actions: {
    "season0-welcome": {
      phone: throughDoors(
        [LESSON_DOORS.menu, LESSON_DOORS.season],
        (menu, season) => `Tap ${menu}, then ${season}, to check the race.`,
      ),
      desktop: throughDoors([LESSON_DOORS.season], (season) => `Open ${season} to check the race.`),
    },
    oath: `Pick one Oath or ${OATH_PICK.discard.toLowerCase()}.`,
    "day-end": "Your Realm, research, and Glory stay.",
    spire: "Beat the boss for its power.",
    quest: {
      phone: throughDoors([LESSON_DOORS.day], (day) => `Tap ${day} at the top to see today's quest.`),
      desktop: throughDoors([LESSON_DOORS.quest], (quest) => `Press ${quest} at the top to see today's quest.`),
    },
    "daily-quest": {
      phone: throughDoors([LESSON_DOORS.day], (day) => `Tap ${day} at the top, then claim it.`),
      desktop: throughDoors([LESSON_DOORS.quest], (quest) => `Press ${quest} at the top to claim it.`),
    },
    essence: {
      phone: throughDoors(
        [LESSON_DOORS.menu, LESSON_DOORS.research],
        (menu, research) => `Tap ${menu}, then ${research}, to pick one.`,
      ),
      desktop: throughDoors([LESSON_DOORS.research], (research) => `Open ${research} and pick what to learn.`),
    },
    shop: {
      phone: throughDoors(
        [LESSON_DOORS.menu, LESSON_DOORS.shop],
        (menu, shop) => `Tap ${menu}, then ${shop}, or wait for stamina.`,
      ),
      desktop: throughDoors([LESSON_DOORS.shop], (shop) => `Open ${shop} or wait for stamina.`),
    },
    relic: {
      phone: "Pick an army, then tap it again to see its relics.",
      desktop: SELECT_AN_ARMY_FOR_RELICS,
    },
    "well-lore": "Find a well, move beside it, press Use.",
    "shrine-lore": "Find a shrine, move beside it, press Use.",
    city: "Train scouts for cheaper mist reveals.",
    barracks: "Pick the lit plot to build.",
    deploy: PRESS_DEPLOY,
    explore: { phone: "Pick an army, tap a lit tile.", desktop: "Pick an army, right-click a lit tile." },
    attack: {
      phone: "Move beside the enemy, tap it, press Attack.",
      desktop: "Move beside the enemy, right-click it, press Attack.",
    },
  },
  goTo: {
    realm: throughDoors([LESSON_DOORS.realm], (realm) => `Press ${realm} first.`),
    map: throughDoors([LESSON_DOORS.surface], (surface) => `Press ${surface} first.`),
  },
  doors: LESSON_DOORS,
  sights: {
    attack: firstFightNextPress,
    spire: spireSight,
    wheat: wheatLine,
  },
  folded: { "day-end": ["Your armies go.", "Your Realm stays."] },
  show: "Show",
  showEnemy: "Show the enemy",
  buildAFarm: BUILD_A_FARM,
  winsIn: firstFightLine,
  nextPress: FIRST_FIGHT_PRESS,
  veilNeeds: VEIL_NEEDS,
  completed: {
    "season0-welcome": { title: "Standings opened", line: `Welcome to ${sharedWords.seasonName(FRONTIER_SEASON)}.` },
    barracks: { title: "Barracks built", line: "Knights are training now." },
    deploy: { title: "Army deployed", line: `It stands on the ${layerName(0)}.` },
    explore: {
      title: "Enemy found",
      line: ({ firstFight }: OpeningRules) =>
        firstFight?.attacks === null ? firstFightLine(null) : "Ready for your first fight.",
    },
    oath: { title: "Oath chosen", line: "Your army's choice is made." },
    "daily-quest": { title: "Reward claimed", line: "Labor and Essence added." },
    quest: { title: "Quest started", line: "Finish it, then claim the reward." },
    essence: { title: "Research opened", line: `Pick a bright card, then press ${UPGRADE}.` },
    "day-end": {
      title: "Day end noted",
      line: {
        phone: throughDoors([LESSON_DOORS.day], (day) => `Tap ${day} at the top for ${TODAY}.`),
        desktop: throughDoors([LESSON_DOORS.day], (day) => `Press ${day} at the top for ${TODAY}.`),
      },
    },
    shop: { title: "Shop opened", line: `Refill stamina or get the ${sharedWords.ancientSeal.one} anytime.` },
    spire: { title: `${VEIL_BOSS} beaten`, line: "Its power is yours until the day ends." },
    relic: { title: "Relics checked", line: "Use relics on your armies here." },
  },
  inSheet: {
    barracks: (rules: OpeningRules) => `Pick Barracks · ${formatRate(rules.knightsPerSecond)} Knights`,
    deploy: () => `Pick the Knights, then press ${DEPLOY}`,
  },
  showLesson: "Show the lesson",
  completedLabel: "Completed",
  skipTutorial: "Skip tutorial",
  skipFinal: "The tutorial will not show again.",
  keepTutorial: "Keep it",
  alertOffer: `Alert me when a ${DEEP} site can be taken`,
  alertOn: "Turn on",
  alertRetry: "Try again",
  alertDecline: NOT_NOW,
  /** Why the alert is not on yet, by what stood in the way. */
  alertProblem: {
    preferences: "Could not save alert setting.",
    device: "Could not turn on alerts here.",
    blocked: "Alerts blocked in browser settings. Allow them and try again.",
    install: "Add the game to your home screen to get alerts on this phone.",
    unavailable: "This browser cannot show alerts.",
  },
  /** The week's quests on the Today page: the day, and the quest each brings. */
  week: "This week's quests",
  weekDay: (day: number, quest: string) => `Day ${formatExact(day)}: ${quest}`,
} as const;
/** The Aspect page (docs/plans/frontier-season-1.md, Aspects and the hyperstructure): the race, and the player's Aspect. */
const ASPECT_PAGE_WORDS = {
  race: "Hyperstructures",
  goToDeep: `Go to ${DEEP}`,
  deepOpensAt: (rule: string) => `${DEEP} opens at ${rule}`,
  height: (height: number, finish: number) => `${formatExact(height)} of ${formatExact(finish)}`,
  won: (aspect: string) => `${aspect} ${WON_THE_SEASON}`,
  noFinisher: `No ${FACTION.one} ${WON_THE_SEASON}`,
  glory: "Glory",
} as const;
const altarCharge = (charge: number, threshold: number) => `${formatExact(charge)} / ${formatExact(threshold)} min`;
const raceProgress = (height: number) => `${formatExact(height)} Progress`;
const SEASON_BOARD_WORDS = {
  title: `${sharedWords.seasonName(FRONTIER_SEASON)} Leaderboard`,
  phoneTitle: sharedWords.seasonName(FRONTIER_SEASON),
  noRace: "No Season race in this world.",
  altar: BOON_BAR,
  altarCharge,
  altarLine: (charge: number, threshold: number) => `${BOON_BAR}: ${altarCharge(charge, threshold)}`,
  effectsLoading: "Loading status…",
  progress: raceProgress,
  begins: "The race has begun",
  leads: (aspect: string) => `${aspect} leads`,
  yourPlaceOf: (place: string, players: string) => `You are ${place} of ${players}`,
  wonSeason: (who: string, season: string) => `${who} won ${season}`,
  wonThe: (who: string, what: string) => `${who} won the ${what}`,
  progressAhead: (ahead: number, of: string) => `${formatExact(ahead)} Progress ahead of ${of}`,
  sitesAhead: (ahead: number) => `${formatExact(ahead)} sites ahead of 2nd place`,
  sites: (count: number) => `${formatExact(count)} sites cleared`,
  best: "Best players",
  byGlory: (players: string) => `Ranked by Glory, ${players}`,
  bySites: (players: string) => `Ranked by sites cleared, ${players}`,
  paid: "LORDS paid",
  paidTo: (players: string) => `To ${players}`,
  firstTo: (finish: number) => `First ${FACTION.one} to ${raceProgress(finish)} wins.`,
  raise: `Guard Archives in the ${DEEP} to earn Progress.`,
  player: PLAYER,
} as const;
const RESEARCHING = "Researching…";
const BUILDING = "Building…";
const UPGRADING = "Upgrading…";

/** A standing building's figures on its panel, each named on its tooltip (the screen shows icons and numbers). */
const BUILDING_FIGURES = {
  deleteFailed: "Could not delete the building.",
  castleMakes: (noun: string) => `${noun} the castle makes`,
  /** How many of a type stand on the realm: "1 building", "6 buildings" (owner, 27 October: not "6 standing"). */
  standing: (count: number) => formatCount(count, COUNT_WORDS.building),
} as const;

/** A slider's two ends, each a button: the least and the most the player can choose. */
const MINIMUM = "Minimum";
const MAXIMUM = "Maximum";

/**
 * The stamina a new army starts on, which its army slot holds (the owner, 20 October 2026: "stamina is slot tied"):
 * full when the slot is fresh today, else the bar the slot's last army left. `bar` is "7/150".
 */
const startsOn = (army: string, bar: string, fresh: boolean) =>
  fresh ? `${army} starts full: ${bar} ${STAMINA}` : `${army} starts on ${bar} ${STAMINA}`;
/**
 * The word over each kind of news on the map's banner. A game's end is its result in every mode (live-qa-night-2 B-6:
 * a Blitz, which has no ages, read "Age Result").
 */
const HEADLINE_EYEBROWS = {
  "realm-fall": "War Report",
  "hyper-capture": "World Event",
  elimination: "War Report",
  "game-start": "Game started",
  "five-min-warning": "Timer Warning",
  "t3-building": "Military Milestone",
} as const;
const HEADLINE_WORDS = {
  aHyperstructure: "a hyperstructure",
  aStructure: "a structure",
  you: "you",
  took: (structure: string) => ` took ${structure} from `,
  hyperstructureSeized: "Hyperstructure seized",
  realmCaptured: "Realm captured",
  realmLost: "Realm lost",
  realmFalls: "Realm falls",
  aRealm: "A realm",
  tierThreeTitle: "Tier 3 building raised",
  tierThreeLine: (realm: string, building: string) => `${realm} has raised a Tier 3 ${building}`,
  gameBegun: "The game has begun",
} as const;
const DEEP_CAPTURE_WORDS = {
  eyebrow: (aspect: string) => `${DEEP} Capture · ${aspect}`,
  siteLost: `${DEEP} Capture · Site Lost`,
  taken: (site: string) => `${site} taken`,
  seized: (site: string) => `${site} seized`,
  lost: (site: string) => `${site} lost`,
  sentence: (line: string) => ` ${line}.`,
};
/** A field army about to be raised, before it has a number (the Military window's Deploy). */
const NEW_ARMY = "The new army";

/** Raise an army from troops at home; with none, the realm's Barracks trains them. */
const DEPLOY = "Deploy";
const NO_TROOPS_AT_HOME = "No troops at home";
/** No troops at home while the realm's Barracks make the next: when it is home ("No troops at home · in 6m"). */
const noTroopsUntil = (wait: string) => `${NO_TROOPS_AT_HOME} · ${inTime(wait)}`;
/** Every tile beside the realm holds something: a deploy has nowhere to step out. */
const NO_OPEN_TILE = "No open tile beside the realm";
/** The wheat that caps a deploy below the troops at home: "Wheat for only 2,991 of 6,200 troops". */
const wheatForOnly = (troops: string, of: string) => `${WHEAT} for only ${troops} of ${of} troops`;
const maxKeepsWheat = (wheat: string, explores: number) =>
  `Max keeps ${wheat} ${WHEAT.toLowerCase()} for ${formatCount(explores, { one: "explore", other: "explores" })}`;
/** Where wheat short for a deploy is made: the realm, where Farms are built. */
const GET_WHEAT = `Get ${WHEAT}`;
const DEPLOYING = "Deploying…";
const DEPLOY_WORDS = {
  troopType: "Troop type",
  slot: "Slot",
  howMany: (troop: string) => `${troop} to deploy`,
  deployCount: (count: number) => `${DEPLOY} ${formatExact(count)}`,
  deployFailed: "The army could not deploy.",
  ofMost: (most: number, fit: boolean) => (fit ? `of ${formatExact(most)} that fit` : `of ${formatExact(most)}`),
  stack: (troops: string, held: string) => `${troops}, ${held} held`,
  noneHeld: "none",
  keptOaths: (count: number) => (count === 1 ? "Starts with this Oath" : "Starts with these Oaths"),
  createAttackArmy: "Create Attack Army",
  createDefenseArmy: "Create Defense Army",
} as const;
const COMBAT_MARK_WORDS = sharedWords.combatClass satisfies Record<CombatMark, string>;
const lessPercent = (cut: number) => formatPercent(cut / 100);
const STRIKE_RULE_WORDS = {
  blade: `${COMBAT_MARK_WORDS.bow} strikes first`,
  bow: `Strikes first vs ${COMBAT_MARK_WORDS.blade}`,
} as const satisfies Record<CombatMark, string>;
export interface TroopFigures {
  archerCut: number;
  scoutCut: number;
  scoutReveal: number;
  baseReveal: number;
  attackStamina: number;
}
export interface TroopTraits {
  mark: CombatMark;
  damageCut: "archer" | "scout" | null;
  scout: boolean;
}
const scoutRevealLine = (figures: TroopFigures) => `${formatExact(figures.scoutReveal)} stamina reveal`;
const damageCutOf = (cut: Exclude<TroopTraits["damageCut"], null>, figures: TroopFigures) =>
  cut === "archer" ? figures.archerCut : figures.scoutCut;
const reducedDamageLine = (cut: Exclude<TroopTraits["damageCut"], null>, figures: TroopFigures) =>
  `${lessPercent(damageCutOf(cut, figures))} less damage`;
const troopLines = ({ mark, damageCut, scout }: TroopTraits, figures: TroopFigures): readonly string[] => {
  const result: string[] = [];
  if (mark === "bow") result.push(STRIKE_RULE_WORDS.bow);
  if (scout) result.push(scoutRevealLine(figures));
  if (damageCut) result.push(reducedDamageLine(damageCut, figures));
  return result;
};
const TROOP_TRAIT_WORDS = {
  lines: troopLines,
  damageValue: reducedDamageLine,
} as const;
const BEAST_MARK_TIPS = {
  blade: `${COMBAT_MARK_WORDS.blade} · ${STRIKE_RULE_WORDS.blade}`,
  bow: `${COMBAT_MARK_WORDS.bow} · ${STRIKE_RULE_WORDS.bow}`,
} as const satisfies Record<CombatMark, string>;
const ARMY_INSPECT_WORDS = {
  relation: {
    ally: "Ally",
    enemy: "Enemy",
  },
  openOathSlot: "Free Oath slot",
} as const;

const UNIT_DETAILS_WORDS = {
  role: {
    player: "Player unit",
    ownGuard: "Your guard",
    allyGuard: "Ally guard",
    beast: "Beast",
    deepBeast: `${DEEP} beast`,
    enemyGuard: "Enemy guard",
    enemyArmy: "Enemy army",
  },
  classUnit: (mark: CombatMark) => `${COMBAT_MARK_WORDS[mark]} unit`,
  classGuard: (mark: CombatMark) => `${COMBAT_MARK_WORDS[mark]} guard`,
  headline: ({ scout }: TroopTraits, figures: TroopFigures): string | undefined =>
    scout ? scoutRevealLine(figures) : undefined,
  strikeRule: STRIKE_RULE_WORDS,
  rows: {
    damage: "Damage",
    revealStamina: "Reveal stamina",
    attackStamina: "Attack stamina",
    trainedAt: "Trained at",
    strength: "Strength",
    matchup: "Matchup",
    share: "Pay share",
    timeLeft: "Time left",
    poison: DEEP_WORDS.poisonTitle,
  },
  oaths: "Oaths",
  noOaths: "No Oaths",
  relics: "Relics",
  noRelics: "No active relics",
  staminaPerTile: (cost: number) => `${formatExact(cost)} stamina per tile`,
  staminaCost: (cost: number) => `${formatExact(cost)} stamina`,
  matchup: {
    attacker: "You strike first",
    defender: "Enemy strikes first",
    simultaneous: "Simultaneous strike",
  },
  inspectLabel: (name: string) => `${name}: unit details`,
} as const;
const SIZE_ROW = { fewer: "One fewer", more: "One more", max: MAX } as const;
const STEPPER_WORDS = {
  fewer: (label: string) => `Fewer: ${label}`,
  more: (label: string) => `More: ${label}`,
} as const;
const TRANSFER_ROW_WORDS = {
  held: (amount: string) => `${amount} held`,
  share: (name: string) => `${name}: share to send`,
  total: (name: string) => `${name}: total to send`,
} as const;
const BUILD = "Build";
const buildCount = (count: number) => (count > 1 ? `${BUILD} ${formatExact(count)}` : BUILD);
const UNLOCKED = "Unlocked";
const BUILD_GROUPS = {
  economy: "Economy",
  army: "Army",
  places: "Support",
} as const;
const requiresRank = (rank: string) => `Unlocks at ${rank}`;
const plotsUsed = (used: number, total: number) => `${used} / ${total} plots`;
const armiesHere = (count: number) => (count === 1 ? "1 army" : `${count} armies`);
const FREE = "Free";

/** Default army names: "Army" and its place. */
const ARMY = "Army";

const TRANSFER_TROOPS = {
  title: "Send troops",
  waiting: "Loading army details…",
  merge: "Send all",
  mergeQuestion: (count: number, army: string) => `Send all ${formatExact(count)} to ${army}?`,
  ends: "Not passed on",
  oaths: (names: string) => `Oaths: ${names}`,
  stamina: (level: number) => `Stamina level ${formatExact(level)}`,
  oathReady: "Oath ready on this army: swear it before troops join.",
  sourceNowEnds: (count: number) => `Not sent: the army now holds ${formatExact(count)}, so this would send them all.`,
  slotNowEmpty: "Not sent: your slot is empty now.",
  slotNowHeld: "Not sent: your slot holds troops now.",
  changed: "Not sent: an army or guard changed. Check it again.",
  noAnswer: "No answer yet. Check the army before sending again.",
  deepSite: "Use the site’s Guard or Withdraw order.",
  army: "this army",
  slot: "your slot",
  noTroops: (body: string, refused: boolean) =>
    refused ? `Not sent: ${body} has no troops left.` : `${body[0]?.toUpperCase()}${body.slice(1)} has no troops left.`,
  amount: (from: string, to: string) => `Troops ${from} sends to ${to}`,
  pick: "Pick how many to send",
  move: (count: number) => `Send ${formatAmount(count)}`,
  sending: "Sending…",
  cap: (cap: number) => `An army holds at most ${formatAmount(cap)}.`,
  unalike: (picked: string, tapped: string) => `${picked} and ${tapped} hold different troops`,
  failed: "Could not send troops.",
} as const;
/** Troops raised from the realm's stock into its army beside it (the realm selected, the army right-clicked). */
const REINFORCE = {
  verb: "Reinforce",
  verbAmount: (amount: string) => `Reinforce +${amount}`,
  title: (army: string) => `Reinforce ${army}`,
  stockReady: (amount: string) => `From Realm stock · ${amount} ready`,
  sending: "Reinforcing…",
  failed: "Could not reinforce army.",
} as const;
/** A realm's armies, as a list's name. */
const ARMIES = "Armies";
const ARMY_SLOT_WORDS = {
  title: "All army slots",
  count: (active: number, allowed: number) => `${active}/${allowed}`,
  open: (slot: number) => `Slot ${slot} · Open`,
} as const;
/** The sources of a store's production, each with its combined rate. */
const STORE_MAKERS = {
  buildings: (count: string, total: string) => `${count} · ${total}`,
  castle: (rate: string) => `${CASTLE} · ${rate}`,
};

const ORDER_REFUSAL_WORDS = {
  "off-limits": ATTACK_REFUSAL_WORDS["target-must-be-unowned"],
  "no-attack": ATTACK_REFUSAL_WORDS["no-attack"],
  allied: ATTACK_REFUSAL_WORDS.allied,
  "no-transfer": "Cannot transfer here",
  occupied: "Tile occupied",
  "too-far": "Too far · move closer",
} as const;

/** A day's count of tiles explored, on its total. */
const REVEALS = "Reveals";
/** How deep a realm went beyond the spire, I to III. */

/** The player on any list. */
const YOU = "You";

/** A finished game's Results: its panels and how its points were made, each kind on its row. */
const RESULT_WORDS = {
  points: "points",
  counting: "Counting the points. The results show here in a few minutes.",
  sitesCleared: "Sites cleared",
  chests: "Chests",
  deepest: "Deepest",
} as const;
const RECAP_WORDS = {
  ofRealms: (field: string) => `of ${field} realms`,
  ofAspectRealms: (field: string, aspect: string) => `of ${field} in ${aspect}`,
  prize: "Prize",
  season: "Your season",
  heightAdded: "Progress added",
  battles: "Battles",
  tiles: "Tiles explored",
  quests: "Quests done",
  realm: "Your Realm",
  atLeast: (count: string) => `${count}+`,
  tookTheSeason: WON_THE_SEASON,
} as const;

/**
 * Sharing a card is a post on X with its image (owner, 4 November 2026): copy the image (save it, where the clipboard
 * takes none), then post, and paste it in. The two steps are numbered, and the hint says the order. The season's recap
 * and the Frontier day's card share the same steps.
 */
const SHARE_WORDS = {
  copy: "Copy image",
  copied: "Image copied",
  save: "Save image",
  saved: "Image saved",
  post: "Post on X",
  copyHint: "Copy the image, then paste it in your post on X.",
  saveHint: "Save the image, then add it to your post on X.",
  /** While the card is made into an image. */
  making: "Creating image…",
  failed: "Could not create image.",
  /** A phone's share sheet, to any app the player picks: the card, its line and its link in one press. */
  share: "Share",
  shareFailed: "Could not open share menu. Copy the image instead.",
} as const;

/** A Frontier day's card, shared from the day-done card: the day, its fights in order, its totals and its rank. */
const DAY_SHARE_WORDS = {
  share: "Share your day",
  rank: "Season rank",
  /** The image's file, where it is saved rather than copied. */
  fileName: (day: number) => `frontier-day-${day}.png`,
  /** Under the card, for a friend: where it is played, and that it costs nothing. */
  playFree: "Free to play",
  /** The day's best moment, its card's headline: a chest, a clear by its site's name, or the land revealed. */
  best: {
    clear: (site: string) => `${site} cleared`,
    reveals: (count: string) => `${count} tiles revealed`,
  },
  /** Under a clear's headline: the guard the fight that won it beat. */
  guardBeaten: (troops: string) => `Defeated ${troops} troops`,
  /** What the player's shared days brought so far, once they brought anyone: "Your days brought 12 visits · 3 players". */
  brought: (visits: string, joined: string) => `Your days brought ${visits} visits · ${joined} new players`,
} as const;

const YOUR_FRIENDS = "Your friends";

const REFERRALS_WORDS = {
  invite: "Invite friends",
  yourCode: "Your code",
  reward: `You both get ${FRIEND_REWARD} when your friend beats their first ${VEIL_BOSS}.`,
  startsIn: (aspect: string) => `Friends who open your link start in ${aspect}.`,
  picksAspect: `Friends who open your link pick their own ${FACTION.one}.`,
  friends: YOUR_FRIENDS,
  earned: (fragments: number, friends: number) =>
    `${formatCount(fragments, sharedWords.fragments)} from ${formatCount(friends, { one: "friend", other: "friends" })}`,
  noFriends: "Friends who join with your link show up here.",
  unnamed: "A friend",
  states: {
    joined: "Joined",
    reached: `Beat a ${VEIL_BOSS}`,
    paid: "Paid",
  } satisfies Record<InvitedFriendState, string>,
  leaderReward: `${formatExact(FRIEND_FRAGMENTS + LEADER_EXTRA_FRAGMENTS)} ${sharedWords.fragments.other} per friend who beats their first ${VEIL_BOSS} (no limit).`,
} as const;

/** A shared link's landing: who shared which day, and the way into Frontier. */
const SHARED_LINK_WORDS = {
  /** Its title and pitch are the link's unfurl's too (@realms-world/identity's SHARED_MOMENT_WORDS), so both say one thing. */
  title: SHARED_MOMENT_WORDS.title,
  pitch: SHARED_MOMENT_WORDS.pitch,
  unknown: "This link is not valid.",
  invites: (name: string | null) => `${sharerName(name)} invites you`,
  pickAspect: `Pick your ${FACTION.one} when you create your Realm.`,
  invitedTo: (name: string | null, aspect: string) => `${sharerName(name)} invited you to ${aspect}`,
  allies: `Members of one ${FACTION.one} never fight each other.`,
  friend: sharerName,
  gift: FRIEND_REWARD,
  rewardWhen: `When you beat your first ${VEIL_BOSS}`,
  reward: `Beat your first ${VEIL_BOSS} and you both get ${formatCount(FRIEND_FRAGMENTS, sharedWords.fragments)}.`,
} as const;
/** A season's end, told one of two ways (story): the mist lifted, or it grew too strong. */
const SEASON_ENDINGS = { lifted: "The mist lifted" } as const;

const SEASON_ERROR = "Season unavailable.";
/** A day's totals the player's history cannot give: the read keeps only the newest stories, or did not answer. */
const DAY_TOTALS_UNKNOWN = "Day totals unavailable";

/** Looking at another realm, and stopping. */
const VISIT = "Visit";
const MINIMAP_WORDS = { show: "Show minimap", hide: "Hide minimap" } as const;
const LEAVE = "Leave";

/** Buying stamina points for LORDS. */
const REFILLING = "Refilling…";
const REFILL_FAILED = "Could not use stamina refill.";

const benefitDuration = (days: number | null): string =>
  days === null ? "all season" : formatCount(days, { one: "day", other: "days" });

const opensAt = (level: RealmLevels) => `Opens at ${sharedWords.realmLevelNames[level]}`;
const youHave = (held: number) => `You have ${formatCount(held, sharedWords.fragments)}`;
const SHOP_WORDS = {
  title: "Shop",
  fragments: (held: number) => `${sharedWords.fragments.other} ${formatExact(held)}`,
  packCount: (count: number) => `×${formatExact(count)}`,
  heldCount,
  opened: (name: string) => `${name} opened`,
  sealYours: `The ${sharedWords.ancientSeal.one} is yours`,
  sealHolder: `${sharedWords.ancientSeal.one} holder`,
  fragmentsAdded: "Fragments added",
  collect: "Collect",
  giftOf: (name: string) => `Gift: ${name}`,
  giftNote: "You get a code to share with a friend",
  giftReady: "A gift for a friend",
  giftCodeOf: (name: string) => `${name} code`,
  done: "Done",
  owned: "Owned",
  itemName: (kind: ShopItemKind) => SHOP_ITEM_WORDS[kind].name,
  itemCount: (kind: ShopItemKind, count: number) => `${formatExact(count)} ${SHOP_ITEM_WORDS[kind].name}`,
  questBonus: (days: number | null) => `daily quest rewards · ${benefitDuration(days)}`,
  questFragments: (days: number | null) => `${sharedWords.fragments.other}/quest · ${benefitDuration(days)}`,
  benefit: (figure: string, label: string) => `${figure} ${label}`,
  tabs: { packs: "Packs", fragments: sharedWords.fragments.other, items: "Items" },
  giftsHeading: "Gifts",
  opensOn: (startsAt: number) => `The Shop opens on ${formatDate(startsAt)}.`,
  saveBadge: (percent: number) => `-${formatExact(percent)}%`,
  items: SHOP_ITEM_WORDS,
  packs: SHOP_PACK_WORDS,
  closesWithBoon: "Closes when the Boon ends.",
  milestonePacks: "Milestone packs",
  itemDoes: {
    StaminaRefill: "Gives one army stamina back",
    OathReroll: SHOP_ITEM_WORDS.OathReroll.detail,
    FillRelics: "Fills an army's empty relic slots",
    Sword: SHOP_ITEM_WORDS.Sword.detail,
    Shield: SHOP_ITEM_WORDS.Shield.detail,
  } satisfies Record<ShopItemKind, string>,
  bonusOf: (days: number | null) => (days === null ? "quest bonus all season" : `${days}-day quest bonus`),
  itemTimes: (kind: ShopItemKind, count: number) =>
    count === 1 ? SHOP_ITEM_WORDS[kind].name : `${SHOP_ITEM_WORDS[kind].name} ×${count}`,
  listed: (parts: readonly string[]) => parts.join(", "),
  packOpensWhen: {
    City: opensAt(RealmLevels.City),
    Kingdom: opensAt(RealmLevels.Kingdom),
    Empire: opensAt(RealmLevels.Empire),
    Boss: `Beat a ${VEIL_BOSS}`,
    Boon: "Opens with a Boon",
  } satisfies Record<Exclude<PackForSale, ShopPackId>, string>,
  firstPurchase: {
    title: `Gift ${WITH_FIRST_PAYMENT}`,
    free: "Free",
    onItsWay: "Your gift is on its way.",
    line: `${GIFT_ARCHER_NAME} ${frontierTroopName(GIFT_ARCHER_SKIN.troop, 1)} skin + ${formatCount(FIRST_PURCHASE_FRAGMENTS, sharedWords.fragments)}`,
  },
  itemFailed: "Could not buy item.",
  itemBought: (kind: ShopItemKind) => `${SHOP_ITEM_WORDS[kind].name} bought`,
  giftPass: `Gift ${sharedWords.ancientSeal.one}`,
  forMe: "For me",
  asGift: "As a gift",
  payFragments: (fragments: number) => `Pay ${formatCount(fragments, sharedWords.fragments)}`,
  gifting: "Creating…",
  giftFailed: `Could not buy a ${sharedWords.ancientSeal.one} gift.`,
  giftedCodesTitle: `Your ${sharedWords.ancientSeal.one} gifts`,
  giftCodeUsed: "Used",
  copyCode: "Copy code",
  copyLink: "Share link",
  copied: "Copied",
  refillGives: (gain: number) => `+${formatExact(gain)}`,
  itemShort: (kind: ShopItemKind, held: number) =>
    held > 0 ? `${SHOP_ITEM_WORDS[kind].short} ×${formatExact(held)}` : `Get ${wantedItem(kind)}`,
  pass: sharedWords.ancientSeal.one,
  passOptional: "Optional. Frontier is free to play.",
  sealPaysNext: (days: number) => `${formatExact(days)} daily quests pay back the ${sharedWords.ancientSeal.one}`,
  bonusHeld: "You already have this quest bonus",
  getting: "Getting…",
  passFailed: `Could not buy the ${sharedWords.ancientSeal.one}.`,
  youHave,
  short: (held: number, more: number, cents: number) =>
    `${youHave(held)}. Get ${formatExact(more)} more for ${formatDollars(cents)}.`,
  getFragments: (fragments: number, dollars: string) =>
    `+${formatCount(fragments, sharedWords.fragments)} · ${dollars}`,
  refused: {
    seal_already_held: `You already hold the ${sharedWords.ancientSeal.one} for this season.`,
    pack_already_claimed: "You already bought this once-only pack.",
    already_credited: "This purchase was already delivered.",
    game_ended: "This season has already ended.",
    game_not_found: "This season could not be found.",
    item_count_overflow: "Your bag cannot hold more of this item.",
  } satisfies Record<ShopRelayRefusal, string>,
} as const;

const PAY_RAIL_NAMES = {
  stripe: "Card",
  starknet: "Starknet wallet",
  evm: "Ethereum",
  solana: "Solana",
  layerswap: "Another wallet",
} as const satisfies Record<PurchaseRail, string>;

const WALLET_FAMILY_NAMES = { evm: "EVM", solana: "Solana" } as const satisfies Record<LayerswapWalletFamily, string>;

const WALLET_PAY_CHAIN_NAMES = {
  BASE_MAINNET: "Base",
  ARBITRUM_MAINNET: "Arbitrum",
  OPTIMISM_MAINNET: "Optimism",
  POLYGON_MAINNET: "Polygon",
  ETHEREUM_MAINNET: "Ethereum",
  BSC_MAINNET: "BNB Chain",
  SOLANA_MAINNET: "Solana",
  ETHEREUM_SEPOLIA: "Ethereum Sepolia",
} as const satisfies Record<WalletPayNetwork, string>;

const WALLET_PAY_WORDS = {
  switchWallet: "Switch wallet",
  pick: "Choose a token",
  chains: WALLET_PAY_CHAIN_NAMES,
  token: (token: string, chain: string) => `${token} on ${chain}`,
  balance: (held: string) => `Holds ${held}`,
  noFee: "No network fee",
  back: "Back to Shop",
  nothingPayable: (cents: number) =>
    `This wallet does not have ${formatDollars(cents)} in a supported token. Add funds or switch wallet.`,
  priceFailed: "Could not prepare this payment. Try again in a minute, or choose another token.",
  declined: "Payment canceled in your wallet. Nothing was charged.",
  switchChain: (chain: string) => `Switch your wallet to ${chain}, then press Pay again.`,
  readFailed: "Could not check your wallet balance. Try again.",
} as const;

const FRAGMENTS_PAGE_WORDS = {
  walletPending: "Checking your wallet…",
  walletPay: WALLET_PAY_WORDS,
  webCheckoutOnly: `${sharedWords.fragments.other} purchases are available on the web.`,
  rails: PAY_RAIL_NAMES,
  methods: {
    stripe: PAY_RAIL_NAMES.stripe,
    starknet: PAY_RAIL_NAMES.starknet,
    wallet: PAY_RAIL_NAMES.layerswap,
  },
  methodNotes: {
    wallet: LAYERSWAP_WALLET_FAMILIES.map((family) => WALLET_FAMILY_NAMES[family]).join(" & "),
  },
  connectWalletHeading: "Connect a wallet",
  chooseWallet: "Choose wallet",
  stripeHeading: "Pay with card, Apple Pay, or Google Pay",
  stripeLoading: "Loading card checkout…",
  stripeUnavailable: "Card checkout could not load right now.",
  stripeProcessing: "Processing payment…",
  evmPaymentShort: (symbol: string, needed: string, held: string) =>
    `Not enough ${symbol} in this wallet: ${needed} needed, ${held} held.`,
  evmFeeShort: (symbol: string, needed: string, held: string) =>
    `Not enough ${symbol} for the network fee: up to ${needed} ${symbol} needed, ${held} held.`,
  checkoutFailed: {
    price: "Could not get a price.",
    form: "The card form did not load.",
    wallet: "Your wallet did not send the payment.",
    check: "Could not check the payment.",
  },
  payIn: (cents: number, symbol: string) => `Pay ${formatDollars(cents)} in ${symbol}`,
  confirmingBlocks: (confirmations: number, needed: number) =>
    `Confirming your payment: block ${formatExact(confirmations)} of ${formatExact(needed)}`,
  cancelCheckout: "Choose another amount",
  goBack: "Go back",
  sealCardTitle: `The ${sharedWords.ancientSeal.one}`,
  closedLine: `${sharedWords.fragments.other} purchases and spends are closed right now. You can still use a ${sharedWords.ancientSeal.one} code below.`,
  noLiveSeason: "No live Frontier season right now. Check back when the season opens.",
  pack: (fragments: number) => formatCount(fragments, sharedWords.fragments),
  price: (cents: number) => formatDollars(cents),
  pay: (cents: number) => `Pay ${formatDollars(cents)}`,
  pricing: "Getting your price…",
  noPrice: "Price unavailable. Try again in a minute.",
  dailyCap: `That is more ${sharedWords.fragments.other} than one day allows.`,
  delivering: `Sending your ${sharedWords.fragments.other}…`,
  deliveringItem: "Delivering your purchase…",
  safeToClose: "Safe to close: your purchase still arrives.",
  linkWallet: "Link a wallet to pay",
  tokenCost: (amount: number, symbol: string) => `≈ ${formatFigure(amount)} ${symbol}`,
  lordsCost: (lords: string) => `${lords} LORDS`,
  holds: (amount: number) => `Holds ${formatFigure(amount)}`,
  pricingTokens: "Reading your wallet…",
  tooLittle: (cents: number, symbols: readonly string[]) =>
    `Your wallet holds too little to pay ${formatDollars(cents)}. Add ${symbols.join(", ")} to it.`,
  refused: {
    payment_refused: "The payment was refused.",
    refund_due: "This payment couldn't be delivered as bought, so it will be refunded.",
    quote_expired: "The price expired. Choose again.",
    quote_paid: "This price was already paid.",
    offer_not_open: "Not unlocked yet.",
    transaction_used: `That payment already bought ${sharedWords.fragments.other}.`,
    unknown_quote: "This price expired. Choose again.",
    swap_returned: "This payment did not go through. Anything sent goes back to your wallet.",
    no_shop_outside_a_frontier_game: `You can only buy ${sharedWords.fragments.other} in the current season after you settle a ${REALM} there.`,
    ...SHOP_WORDS.refused,
  },
} as const;

const SENDING = "Sending…";
const LINK_WALLET = "Link wallet";

/** The phone's own time zone: the server words a push's times by this clock. */
export const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
/** The same ask on an iPhone in its browser, which sends push only to the installed app. */
const ADD_TO_HOME_SCREEN = "Add to Home Screen";
const ALERT_SETTINGS = {
  line: "Choose which alerts reach this device.",
  reminder: "Turn on alerts so you never miss an attack.",
  installFirst: "On an iPhone, alerts need Realms on your Home Screen first.",
} as const;
const NOTIFICATION_SAVE_FAILED = "Could not save your alert settings.";
const NOTIFICATION_ATTENTION = "Could not update alerts on this device. Retry to finish.";
const INVITE_POPUP_TITLE = `Earn ${sharedWords.fragments.other} with friends`;
const REALM_NUMBER = "Realm number";
const YOUR_REALMS = "Your Realms";
/** A held Realm as a pick or a row names it: its number, then its name where it has one ("711 · Ket ek Ëtläl"). */
const numberedRealm = (realmId: number, name: string | undefined) => (name ? `${realmId} · ${name}` : String(realmId));
const NO_HELD_REALMS = "Your linked wallet holds no Realm";
const HELD_REALMS_UNREADABLE = "Could not load your Realms right now";
const INVALID_REALM_NUMBER = "Enter a Realm number from 1–8,000.";
/** The Realm step: its one job, the home the player founds, and what it offers to found it with. */
const CREATE_YOUR_REALM = "Create your Realm";
const HOME_STEP_WORDS = {
  gameName: (gameId: number) => `Game ${gameId}`,
  settleAnother: "Settle another realm",
  title: CREATE_YOUR_REALM,
  found: CREATE_YOUR_REALM,
  founding: "Creating your Realm…",
  loading: "Loading…",
  playFreeNote: (percent: number) =>
    `Pick any ${FACTION.one} & Order. No ${REALM} bonus, now or later; a ${sharedWords.ancientSeal.one} gives +${formatExact(percent)}% daily quest rewards.`,
  freeIsFinal: {
    realm: "Final for this game: you lose your Realm's quest bonus, name, and resources.",
    wonder: "Final for this game: you lose your Realm's bonus, name, resources, and Wonder.",
    unread: "Final for this game: if you hold a Realm, you cannot switch to it later.",
  },
  questBonus: (percent: number) => `+${formatExact(percent)}% daily quest rewards`,
  taken: "Taken",
  linkWallet: "Link the wallet that holds your Realms",
  registered: "Registered for this game",
  noMatch: "No Realm matches",
  /** A Realm by its number, under its name. */
  realm: (realmId: number) => `Realm ${realmId}`,
  search: (count: number) => `Search ${count} Realms`,
  yourRealmsCount: (count: number) => `${YOUR_REALMS} (${formatExact(count)})`,
  settlementNotOpen: "This game's settlement has not opened yet.",
} as const;

const POOL_NOT_PUBLISHED = "Pool not published yet";
/** The season's top prizes, as a podium names itself to assistive technology. */
const SEASON_PRIZES = "Season prizes";
/** A prize place no one holds: no player who cleared a site yet, or a winner the ledger fixed and has not paid yet. */
const PRIZE_UNHELD = { open: "Open", awarding: "Pending" } as const;
// The app's words outside a match (the shell's pages).

/**
 * The app's words outside a match, each spelled once (words.html; the Frontier glossary stays the authority for game
 * words). A screen never types one of these itself: it names the constant.
 */
const WORDS = {
  play: "Play",
  season: SEASON,
  shop: "Shop",
  /** What changed in the game and the Scroll's posts: a place of its own. */
  whatsNew: "What's new",
  /** Realms' marketplace, a site of its own: the bar's one place outside the app. */
  market: "Market",
  /** The player's own place: their card, their finished games, Settings. */
  you: "You",
  signIn: SIGN_IN,
  /** Go into a Blitz game the player is on. */
  enter: "Enter",
  /** Look at a Blitz game the player is not on. */
  watch: "Watch",
  results: "Results",
  /** Play's lead when no mode has a game live or scheduled. */
} as const;

const FOOTER_WORDS = {
  realms: BRAND,
  legal: "Legal",
  terms: "Terms of Service",
  privacy: "Privacy Policy",
  credits: "Credits and licences",
  short: { terms: "Terms", privacy: "Privacy", credits: "Credits" },
  learn: "Learn",
  talk: "Talk to us",
  behind: "Behind the game",
  guide: { word: "How to play", line: "Every rule of the game" },
  places: {
    "brand-discord": "Help, players, bug reports",
    "brand-telegram": "The group chat",
    "brand-x": "News and announcements",
    "brand-coingecko": "The prizes' token: today's price",
    "brand-github": "The code our games are made of",
  },
  home: "Our home page",
} as const;

/** Play: what is under way now, and each mode's next and finished games behind its switch. */
const PLAY_WORDS = {
  ended: "Ended",
  /** A season's players, counted by the one plural rule (formatCount): "1 player", "14 players". */
  finalTestnet: "Final testnet",
  rehearsal: "Rehearsal",
} as const;

/** The sign-in providers, as their own brand names them: the sheet's buttons, its handoff step and You's sign-in row. */
const SIGN_IN_PROVIDER_NAMES = {
  google: "Google",
  apple: "Apple",
  discord: "Discord",
  twitter: "X",
} as const satisfies Record<SocialProvider, string>;

/** The sign-in flow's words: its titles, its ways in and the steps on its buttons. */
const otherWaysIn = (providers: readonly SocialProvider[]) =>
  new Intl.ListFormat("en", { type: "disjunction" }).format(
    providers.map((provider) => SIGN_IN_PROVIDER_NAMES[provider]),
  );

const SIGN_IN_WORDS = {
  /** A provider's button, in the wording Google's and Apple's brand rules allow. */
  continueWith: (provider: SocialProvider) => `Continue with ${SIGN_IN_PROVIDER_NAMES[provider]}`,
  /** On a provider's button while its sign-in address is on its way (a phone's Discord app opens only from a tap that has it). */
  preparing: "Preparing…",
  /** On a phone's Discord button once its tap handed the sign-in to the app, while the app comes up. */
  opening: (provider: SocialProvider) => `Opening ${SIGN_IN_PROVIDER_NAMES[provider]}…`,
  or: "or",
  email: "Email",
  emailExample: "you@mail.com",
  sendCode: "Send code",
  sending: "Sending…",
  codeSent: "Code sent",
  codeExpired: "Code expired. Request a new one.",
  code: "Sign-in code",
  checking: "Checking…",
  newCode: "New code",
  yourName: "Your name",
  /** Under an empty name field: an email sign-up is suggested nothing, and the name is what every board shows. */
  pickName: "Pick the name other players see on the leaderboards.",
  claimName: "Save name",
  saving: "Saving…",
  portrait: "Portrait",
  /** Under the ways in: most visitors from a flyer are new, and their first sign-in is their sign-up. */
  firstSignIn: "New here? Your first sign-in creates your Realms account.",
  /**
   * Back from a provider, which may have finished in another browser (a phone's Safari view, the browser the provider's
   * app opens): that page shows a code to bring here.
   */
  handoff: (provider: SocialProvider) =>
    `Finished with ${SIGN_IN_PROVIDER_NAMES[provider]}? Enter the code its page showed you.`,
  handoffCode: (provider: SocialProvider) => `${SIGN_IN_PROVIDER_NAMES[provider]} code`,
  tryAgain: (provider: SocialProvider) => `Try ${SIGN_IN_PROVIDER_NAMES[provider]} again`,
  /** On a phone, whose tap opened the Discord app: the same sign-in on Discord's website instead. */
  continueInBrowser: "Continue in browser",
  networkBusy: "Too many people on your network are signing in right now, so wait a minute and try again.",
  tooManyCodes: "You already asked for a few codes, so wait a minute before asking for a new one.",
  codeNotSent: (providers: readonly SocialProvider[]) =>
    providers.length > 0
      ? `We could not send a code right now, so sign in with ${otherWaysIn(providers)} instead.`
      : "We could not send a code right now, so try again later.",
  noCodesToday: (providers: readonly SocialProvider[]) =>
    providers.length > 0
      ? `Your network reached today's email code limit, so wait until tomorrow (midnight UTC) or sign in with ${otherWaysIn(providers)} now.`
      : "Your network reached today's email code limit, so wait until tomorrow (midnight UTC) and try again.",
} as const;

const GIFT_WORDS = {
  one: "A gift for you",
  several: "Gifts for you",
  friendReached: (friend: string | null) => `${friend ?? REFERRALS_WORDS.unnamed} beat their first ${VEIL_BOSS}`,
  friendsReached: (friends: number) =>
    `${formatCount(friends, { one: "friend", other: "friends" })} beat their first ${VEIL_BOSS}`,
  inviteeReached: `You beat your first ${VEIL_BOSS}`,
  sharedWithInviter: (inviter: string | null) =>
    `You beat your first ${VEIL_BOSS}: +${FRIEND_REWARD} for you and ${inviter ?? "your friend"}.`,
  starknetWallet: "For connecting a Starknet wallet",
} as const;

/** A Blitz lobby's chat: its panel, its field and the lines that stand where a message cannot go. */
const PLAYERS_WORDS = {
  title: "Players",
  details: "Player details",
  unknown: "Unknown player",
  structures: "Structures",
  none: "None.",
  structuresOwned: "Structures owned",
  noneFound: "No players found",
  avatar: (name: string) => `${name} avatar`,
} as const;
const CHAT_WORDS = {
  historyUnavailable: "Chat history is unavailable. Try again.",
  chat: "Chat",
  message: "Message",
  /** Under the chat of a reader the room does not let write. */
  registeredWrite: "Players registered in this Blitz write here.",
  rateLimited: "Too fast. Wait a moment.",
  writeAgainIn: (duration: string) => `You can write again in ${duration}.`,
  timeoutReason: "Racist or hateful language",
  refused: "That message was not sent.",
  /** Over a chat scrolled up to read, once a newer message arrived: it jumps to the latest. */
  newMessages: "New messages",
  /** The private conversations' tab, beside the rooms. */
  messages: "Messages",
  /** A room, a conversation or Messages with nothing written yet. */
  noMessages: "No messages yet",
  /** What a conversation's count says. */
  unread: "unread",
  /** A message's action: answer it, its quote over the answer. */
  reply: "Reply",
  /** Over the field while a reply is written: put it away. */
  cancelReply: "Cancel reply",
  /** Asked before a link off Realms' own sites opens: its whole address, then Cancel or Open. */
  leavingRealms: "Leaving Realms",
  open: OPEN,
  /** Beside the field: the place selected on the map goes with the message. */
  sharePlace: "Share selected place",
  /** Over the field while a place goes with the message: take it off. */
  removePlace: "Remove place",
  /** In a place shared in another game, after its name: that game ("in Frontier 3"); it opens nothing here. */
  inGame: "in",
  /** In a place the map has no more (gone, or from a closed Frontier day), after its name: why it opens nothing. */
  placeGone: "gone",
  /** On a player's card: hide everything they write, here and in private (the server drops their messages to you). */
  mute: "Mute",
  unmute: "Unmute",
  /** When the server did not take a Mute or an Unmute: nothing changed. */
  muteFailed: "Could not mute. Try again.",
  unmuteFailed: "Could not unmute. Try again.",
  /** Where a muted player's messages stood in a room, under their name: pressed, their card offers Unmute. */
  muted: "Muted",
  /** When the muted players could not be read: rooms wait for them, and chat reads them again by itself. */
  mutesUnavailable: "Could not load muted list. Retrying…",
  /** A room while who is muted is not known yet. */
  loading: "Loading…",
  /** Beside the chat's tabs: how many players are in it now ("4 online"). */
  online: "online",
  /** Where chat stands for a player not signed in: the chat strip's line, the app's Chat page and pane. */
  signInToChat: "Sign in to chat",
  unavailable: "Chat unavailable",
  unavailableLine: "Chat unavailable.",
  loadingChat: "Loading chat…",
  loadingOlder: "Loading older messages…",
  typing: (count: number) => (count === 1 ? "Someone is typing" : `${count} people are typing`),
  send: "Send",
  mention: "Mention a player",
  globalRoom: "Global",
  gameRoom: "Game",
} as const;

/** The doorway into a match: its four steps and what holds it until the player acts. */
const DOORWAY_WORDS = {
  /** What each step of the track does while it runs, over the bar. */
  account: "Signing in",
  realm: "Preparing your realm",
  loadingRealm: "Loading your Realm",
  map: "Loading the map",
  play: "Entering the world",
  tooLong: (doing: string) => `${doing} is taking too long.`,
  /** The bar, named for assistive technology. */
  entering: "Entering the game",
  signInToPlay: "Sign in to play.",
  notStarted: "This game has not started yet.",
  noSeat: "You have no seat in this game.",
  ended: "This game has ended.",
  gameRefused: "This game uses another version and cannot open here.",
  gameOnOlderNumbers: "This game uses older balance rules and cannot open here.",
  graphicsBlocked: "Your browser blocks 3D. Turn off Lockdown Mode or turn on hardware acceleration.",
  deviceLimit: "You are signed in on 8 devices, the most allowed. Remove one to play here.",
  removeDevice: "Remove a device",
  /** A scene that could not be set up, named for what the player does not see; the cause is in the console. */
  mapNotDrawn: "Could not load the map.",
  realmNotDrawn: "Could not load the Realm.",
  placeNotDrawn: "Could not load this place.",
  /** The way on when the map cannot be drawn: the realm view opens without it. */
  openRealm: "Open Realm",
} as const;

const SEASON_WORDS = {
  aspectRosterEmpty: (aspect: string) => `No Realms in ${aspect} yet.`,
  boardEmpty: "No Realm yet. Create your Realm to join.",
  notOnBoard: "Not on the board yet",
  pastSeasons: "Past seasons",
  playtest: "Playtest",
  allPlayers: "All",
  gloryLeaderboard: "Glory leaderboard",
  noRealmYet: `Create a Realm to join a ${FACTION.one}.`,
  join: `Join a ${FACTION.one}`,
  backTo: (season: string) => `Back to ${season}`,
} as const;

const PURCHASES_WORDS = {
  bought: "What you bought",
  nothingBought: "Nothing bought yet.",
  refunded: "Refunded",
  codeRedeemed: "Code redeemed",
} as const;

const sendTitle = (symbol: string) => `Send ${symbol}`;

const HALL_WORDS = {
  title: "Great Hall",
  tabs: { achievements: "Achievements", you: YOU, wins: "Wins", wallet: "Wallet", friends: "Friends" },
  tabsLabel: "Great Hall sections",
  inTheRace: "in the race",
  thisSeason: `Your ${REALM} this season`,
  theirSeason: `${REALM} this season`,
  online: "Online",
  sendLords: sendTitle(sharedWords.lords),
  noRealm: `No ${REALM} this season`,
  signIn: "Sign in to see your Great Hall.",
  seasons: {
    title: "Seasons",
    played: (season: number) => `Played ${sharedWords.seasonName(season)}`,
    rank: "Highest rank",
    glory: "Highest Glory",
    allTime: "All-time Glory",
    since: (season: number) => `Since Season ${season}`,
    none: "None yet",
  },
} as const;

const PROFILE_WORDS = {
  settings: "Settings",
  walletTab: "Wallet",
  guide: "Guide",
  notifications: "Alerts",
  devices: "Devices",
  recentGames: "Recent games",
  /** Recent games with none finished yet: the player's own, and another player's. */
  noGamesOwn: "Your finished games show here.",
  noGames: "No finished games yet.",
  name: "Name",
  signInMethods: "Sign-in",
  noWallet: "No wallet set",
  signOut: "Sign out",
  signOutAsk: "Sign out?",
  signOutCost: "Signs out on this device",
  remove: "Remove",
  removing: "Removing…",
  removeAsk: (device: string) => `Remove ${device}?`,
  removeCost: "Signs out device",
  thisDevice: "This device",
  /** A device the account knows but that has no name yet. */
  device: (lastFour: string) => `Device ${lastFour}`,
  deviceRemoved: "This device was removed",
  deviceRemovedLine: "This device was removed.",
  signingOut: "Signing out…",
  signInAgain: "Sign in again",
  save: "Save",
  blocked: "Blocked",
  blockedLine: "Alerts are off in your device settings. Allow notifications there to get them.",
  bravePushOff:
    'Brave blocks alerts by default. Turn on "Use Google services for push messaging" in Brave Privacy settings, then try again.',
  install: "Install",
} as const;

const WALLET_SEND_NEEDS = "Every send needs your passkey and Realms";
const WALLET_AFTER_DELETION = `Your Realms wallet stays on Starknet, but you can no longer send from it. ${WALLET_SEND_NEEDS}. Email recovery ends too. Send everything out before you delete.`;
const WALLET_RECORD_KEPT =
  "We keep the wallet's address and public passkey data under an anonymous id, without your name or email.";

const WALLET_WITH_BACKUP_AFTER_DELETION =
  "Your Realms wallet stays on Starknet, and this app can no longer send from it. Email recovery and alerts from Realms end too. Your backup wallet can still take control in 7 days on the backup page, so keep that link or send everything out before you delete.";
const STAYS_AFTER_DELETION = [
  WALLET_RECORD_KEPT,
  "Your game accounts stay on chain with their progress. No one can sign in to them or add a device to them again; a device already added keeps its key on chain.",
  "Ratings stay on chain under the wallets that played.",
  "Messages you sent stay with the players who got them and in chat rooms until they are 30 days old, then they are deleted.",
  "Past wallet links and payout records stay under an anonymous id, so past games and payouts still add up.",
] as const;

/**
 * Deleting a Realms account (apps/realms/server/account-deletion.ts): what goes and what stays, read by Settings'
 * Delete account and by the public page that explains it, so both say the same.
 */
const ACCOUNT_DELETION_WORDS = {
  title: "Delete account",
  page: "Delete your account",
  intro: "Deleting your Realms account is permanent and happens at once. It cannot be undone.",
  goesTitle: "What is deleted",
  goes: [
    "Your sign-in: your email, every linked login and every signed-in device",
    "Your name, portrait and wallet link",
    "Your alert settings and the alerts on every device",
    "Your direct messages and block list",
    "Your build plans, referral link and news emails",
  ],
  staysTitle: "What stays",
  stays: [WALLET_AFTER_DELETION, ...STAYS_AFTER_DELETION],
  staysWithBackup: [WALLET_WITH_BACKUP_AFTER_DELETION, ...STAYS_AFTER_DELETION],
  walletStays: [WALLET_AFTER_DELETION, WALLET_RECORD_KEPT],
  walletHolds: "Your Realms wallet still holds",
  confirm: "We email you a code. Enter it to delete your account.",
  sendCode: "Email me a code",
  stepsTitle: "How to delete it",
  steps: [
    `Sign in at ${APP_HOST} and open Settings.`,
    "Choose Delete account, at the end of Settings, and read what is deleted and what stays.",
    "Enter the code we email you. Your account is deleted at once.",
  ],
  openSettings: "Open Settings",
  cannotSignIn: "Cannot sign in to your account? Ask us on Discord to delete it.",
} as const;

const CONFIRM_ONCE = "Confirm once with your passkey. This moves no money.";
export const CONTROLLER_MIGRATION_HOST = "controller.realms.party";

const WALLET_WORDS = {
  holdings: "Holdings",
  convert: "Convert",
  convertInto: "Into",
  convertAbout: (amount: string, symbol: string) => `about ${amount} ${symbol}`,
  convertTo: (symbol: string) => `Convert to ${symbol}`,
  convertLine: (amount: string, symbol: string) => `Convert your tokens into about ${amount} ${symbol}`,
  convertNoRoute: "No route right now",
  convertNothing: (symbol: string) => `Nothing else to convert into ${symbol}`,
  prizesGoHere: "Prizes go here",
  stepCode: "Email code",
  ready: "Ready",
  braavos: "Braavos",
  bramble: "Bramble",
  switchWallet: "Switch from Controller",
  controller: "Controller",
  controllerMove: "Controller is no longer supported. Choose a new wallet, then move your tokens and NFTs.",
  controllerPayout: "Controller is no longer supported. Prizes still go here until you replace it.",
  controllerShop: "Controller is no longer supported. Pay with another wallet.",
  controllerRefused: "Controller is no longer supported. Use another wallet.",
  controllerAssets: "Move from Controller",
  controllerDestination: `Copy your new wallet address, then paste it on ${CONTROLLER_MIGRATION_HOST}.`,
  controllerNFTs: "If you have NFTs, link a Starknet wallet. The Realms wallet cannot send NFTs out.",
  controllerTokens: "Send tokens only. The Realms wallet cannot send NFTs out.",
  migrationSite: CONTROLLER_MIGRATION_HOST,
  migrate: `Open ${CONTROLLER_MIGRATION_HOST}`,
  changePayout: "Change wallet",
  extension: "extension",
  getWallet: (name: string) => `Get ${name}`,
  brambleLine: "A Starknet wallet for Chrome on a computer.",
  realmsWallet: "Realms wallet",
  starknetWallet: "Starknet wallet",
  prizesQuestion: "Where should your prizes go?",
  realmsWalletLine: "Opens with your face or fingerprint. No crypto app needed.",
  createWallet: "Create Realms wallet",
  ownWallet: "My Starknet wallet",
  ownWalletLine: "Connect Ready, Braavos, or Bramble. Prizes go straight there.",
  linkOwnWallet: "Link Starknet wallet",
  confirmPasskey: "Confirm with your passkey",
  send: "Send",
  sendTitle,
  sendNeeds: WALLET_SEND_NEEDS,
  sendTo: "To",
  sendToHint: "An exchange deposit address, or another wallet of yours",
  sendAmount: "Amount",
  inWallet: (amount: string, symbol: string) => `${amount} ${symbol} in your wallet`,
  review: "Review",
  sendLine: (amount: string, symbol: string) => `Send ${amount} ${symbol} to`,
  sent: "Sent",
  notAnAddress: "Not a Starknet address",
  ownAddress: "This is your Realms wallet's own address. Send to another wallet.",
  notAnAmount: "Enter an amount up to what your wallet holds",
  sendMax: MAX,
  /** A default wallet's network fee, paid in LORDS: about what it takes, and the most it may (the rest comes back). */
  networkFee: (about: string, most: string) => `Network fee about ${about} LORDS, at most ${most}`,
  feeSponsored: "No network fee: Realms pays it",
  pricing: "Estimating fee…",
  feeRose: "The network fee went up. Check it and confirm again.",
  /** What a send asks for and its fee's max are more than the wallet holds. */
  leaveForFee: (most: string) => `Leave ${most} LORDS in your wallet for the network fee.`,
  walletUnread: "Could not load your Realms wallet.",
  lostPasskey: "Lost your passkey?",
  recoverTitle: "Recover your wallet",
  recoverLine:
    "Make a new passkey on this device. In 7 days it takes over your Realms wallet; until then, the passkey you have now can cancel. We email you when it starts.",
  makeNewPasskey: "Make a new passkey",
  recoveryUnderWay: (date: string) => `Wallet recovery in progress: a new passkey takes over on ${date}.`,
  cancelRecovery: "Not you? Cancel it",
  backup: {
    title: "Backup wallet",
    add: "Add",
    remove: "Remove",
    addTitle: "Add a backup wallet",
    why: "If Realms closes, or you lose your phone and email, this Ethereum wallet can still move your money out.",
    care: "Choose a wallet that only you use. Anyone who holds it can take control of your Realms wallet in 7 days unless you remove it.",
    choose: "Choose an Ethereum wallet",
    chooseAnother: "Choose another wallet",
    connected: (wallet: string) => `Connected: ${wallet}`,
    use: "Use as backup wallet",
    confirmLine: (wallet: string) => `This adds ${wallet}. ${CONFIRM_ONCE}`,
    added: "Backup wallet added. We emailed you the link to the backup page. Keep that email.",
    removeLine: (wallet: string) => `After this, ${wallet} cannot open your Realms wallet.`,
    removed: (wallet: string) => `${wallet} is no longer your backup wallet.`,
    takingOver: (date: string) =>
      `Your backup wallet takes control of your Realms wallet on ${date}. Not you? Remove it.`,
    removeNow: "Remove backup wallet",
    takenOver: "Your backup wallet can now send from your Realms wallet on its own, without Realms.",
    closed: "Your wallet cannot be changed right now. Try again later.",
    declined: "Not signed. Try again.",
    offer: (wallet: string) =>
      `Use ${wallet} as your backup wallet too? If you lose your passkey or Realms closes, it can open your Realms wallet after 7 days.`,
    offerYes: "Add as backup",
    offerNo: "No thanks",
  },
  update: { title: "Update your wallet", line: CONFIRM_ONCE },
  codeSentTo: "Code sent to",
  sending: "Sending…",
  newCode: "New code",
  checkWallet: "Check your wallet",
  copyAddress: "Copy address",
  copyAddressFailed: "Could not copy address",
  newWalletWaits: (hours: number) =>
    `A wallet is paid once linked for ${hours} hours, your first too. One that replaces another also waits ${hours} hours from its first payout request`,
  newWalletPaidAfter: (hours: number) => `A new wallet is paid after ${hours} hours.`,
  replace: "Replace",
  unlink: "Unlink",
  unlinkTitle: "Unlink wallet",
  nothingPaysOut: "Nothing pays out without a wallet",
  opening: "Opening…",
  nothingOpened: "Nothing opened? Choose again.",
  noneHere: "No wallet found in this browser",
  wrongWallet: (owner: string) => `Only ${owner} can sign this`,
  paymentFailed: "Wallet did not confirm",
  tryAgain: "Try again",
  chooseWallet: "Choose your wallet",
} as const;

/** What every value screen shares: a fee the payout wallet cannot pay yet. */
const VALUE_WORDS = {
  confirming: "Confirming…",
  /** A send whose answer was lost: it may still land, and nothing new is sent until the chain says. */
  onItsWay: "Last transfer pending: waiting for confirmation.",
  checkAgain: "Check again",
  sendAgain: "Send it again",
  lastSendFailed: "Your last transfer failed.",
  refused: "Transfer rejected.",
  noStrk: "No STRK for the fee",
  swapOnAvnu: "Swap on AVNU",
} as const;

const BLITZ_QUEUE_WORDS = {
  openNow: "Open now",
  finding: (found: number, seats: number) => `Finding players, ${formatExact(found)} of ${formatExact(seats)}`,
  leave: "Stop looking",
  matchFound: "Match found",
  startsWhenAllIn: "Starting when everyone is in",
  enterFailed: "Your entry into the match could not be sent.",
  noMatch: "No match found",
  noMatchLine: (seats: number) => `The window closed before ${formatExact(seats)} players were found.`,
  close: "Close",
} as const;

const REWARD_WORDS = {
  /**
   * A chest's rank band (0 best .. 4), the one fact it shows sealed: the ledger's five equal fifths of the game's
   * finishing order (contracts/l2/ledger/src/chests.cairo `rank_band`).
   */
  band: ["Top 20%", "Top 40%", "Top 60%", "Top 80%", "Bottom 20%"],
} as const;

const lordsWaiting = (lords: string) => `${lords} LORDS waiting`;

const SEASON_REWARD_WORDS = {
  ended: (season: string) => `${season} ended`,
  yourPlace: (place: string, field: string) => `You finished ${place} ${field}`,
  youPlayedFor: (aspect: string) => `You played for ${aspect}`,
  seeSeason: "See your season",
  automaticLine: "Link a wallet and your LORDS send automatically.",
  timeLeftToLink: (left: string) => `${left} left to link a wallet`,
  closesAt: (date: string) => `Closes ${date}`,
  urgentSub: "Unpaid LORDS return to the treasury when the window closes.",
  waitingBadge: "LORDS waiting for you",
  waiting: lordsWaiting,
  waitingPanelNote: (lords: string, date: string) =>
    `Link a wallet below and your ${lords} LORDS send automatically. Closes ${date}.`,
  sendingTitle: "Sending payout automatically",
  sendingBody: (address: string) => `Your LORDS send to ${address} once its wait is over. Nothing else to sign.`,
  paidChip: "Paid",
  linkAction: "Link",
  linkWalletNow: "Link wallet now",
} as const;

/** Invite a friend to the player's Aspect (U13): the panel, its two ways to post the link, and what can go wrong. */
const INVITE_WORDS = {
  line: (aspect: string | null) => (aspect ? `Join me in ${aspect} in Frontier.` : "Join me in Frontier."),
  post: "Post on X",
  copy: "Copy link",
  copied: "Link copied",
  failed: "Could not create invite link.",
  copyFailed: "Could not copy link.",
} as const;

/** What's new: its patch notes, and the legal pages' date. */
const NEWS_WORDS = {
  updated: "Updated",
  /** The kinds of change a mode's section groups. */
  kinds: { highlight: "Highlights", new: "New", balance: "Balance", fix: "Fixes" },
  /** The link from the patch notes to the game's full rules, on the docs site. */
  fullRules: "Full rules",
  open: OPEN,
  newest: (title: string, day: string) => `${title} · ${day}`,
} as const;

const INBOX_WORDS = {
  title: "Inbox",
  received: "Received",
  toCollect: "To collect",
  news: "News",
  isNew: "New",
  onTheWay: "On its way",
  prizeWhy: (season: string) => `${season} prize`,
  prizeNeeds: "Needs a wallet",
  prizeSends: "Sends on its own",
  left: (time: string) => `${time} left`,
  bunkerWhy: "Link to get both",
  prizePaid: (season: string) => `${season} prize · ${SEASON_REWARD_WORDS.paidChip}`,
  sentToWallet: "Sent to your wallet",
  seeTransfer: "See transfer",
  several: (count: number, why: string) => `${formatCount(count, { one: "gift", other: "gifts" })} · ${why}`,
  times: (title: string, count: number) => `${title} ×${formatExact(count)}`,
  empty: "Nothing received yet",
  emptyLine: "Season prizes and gifts show up here.",
} as const;

/** The app's own states: install, update, offline, a page that does not exist. */
const APP_STATE_WORDS = {
  updateReady: "Update ready",
  update: "Update",
  updating: "Updating…",
  nothingHere: "Nothing here",
  nothingHereLine: "Page not found. Return to Play to continue.",
  /** The browser's own words, quoted on the install steps. */
  share: "Share",
  addToHomeScreen: "Add to Home Screen",
  add: "Add",
  file: "File",
  addToDock: "Add to Dock",
} as const;

const REOPENED_WORDS = {
  "new-version": "Reloaded to load a new game update",
  "gpu-lost": "Reloaded after graphics device reset",
  "browser-discarded": "Reopened after your browser paused this tab",
  "connection-back": "Reopened after your connection came back",
} as const;

// An army's readiness: what it lacks to move, and its warnings.

const formatArmyFoodRequirement = ({
  missingWheat,
  missingFish,
}: {
  missingWheat: number;
  missingFish: number;
}): string => {
  const missingParts = [
    missingWheat > 0 ? `${formatCharge(missingWheat)} wheat` : null,
    missingFish > 0 ? `${formatCharge(missingFish)} fish` : null,
  ].filter(Boolean);

  if (missingParts.length === 0) return "";
  if (missingParts.length === 1) return missingParts[0] ?? "";

  return `${missingParts.slice(0, -1).join(", ")} and ${missingParts[missingParts.length - 1]}`;
};

interface ArmyFoodRequirement {
  wheatPayAmount: number;
  fishPayAmount: number;
}

interface ArmyFoodBalance {
  wheat: number;
  fish: number;
}

interface ArmyFoodRequirementWarning {
  missingWheat: number;
  missingFish: number;
  hasWarning: boolean;
}

const getArmyFoodRequirementWarning = ({
  costs,
  food,
}: {
  costs: ArmyFoodRequirement;
  food: ArmyFoodBalance;
}): ArmyFoodRequirementWarning => {
  const missingWheat = Math.max(0, costs.wheatPayAmount - food.wheat);
  const missingFish = Math.max(0, costs.fishPayAmount - food.fish);

  return {
    missingWheat,
    missingFish,
    hasWarning: missingWheat > 0 || missingFish > 0,
  };
};

const getArmyMovementFoodRequirementWarnings = ({
  travelFoodCosts,
  exploreFoodCosts,
  food,
}: {
  travelFoodCosts: ArmyFoodRequirement;
  exploreFoodCosts: ArmyFoodRequirement;
  food: ArmyFoodBalance;
}) => {
  const travel = getArmyFoodRequirementWarning({ costs: travelFoodCosts, food });
  const explore = getArmyFoodRequirementWarning({ costs: exploreFoodCosts, food });

  return {
    travel,
    explore,
    combined: {
      missingWheat: Math.max(travel.missingWheat, explore.missingWheat),
      missingFish: Math.max(travel.missingFish, explore.missingFish),
      hasWarning: travel.hasWarning || explore.hasWarning,
    },
  };
};

const getArmyStaminaRequirementWarnings = ({
  currentStamina,
  minTravelStamina,
  minExploreStamina,
}: {
  currentStamina: number;
  minTravelStamina: number;
  minExploreStamina: number;
}): { hasTravelStaminaWarning: boolean; hasExploreStaminaWarning: boolean } => ({
  hasTravelStaminaWarning: currentStamina < minTravelStamina,
  hasExploreStaminaWarning: currentStamina < minExploreStamina,
});

const getArmyReadinessTitle = ({
  hasTravelStaminaWarning,
  hasExploreStaminaWarning,
  hasTravelFoodWarning,
  hasExploreFoodWarning,
}: {
  hasTravelStaminaWarning: boolean;
  hasExploreStaminaWarning: boolean;
  hasTravelFoodWarning: boolean;
  hasExploreFoodWarning: boolean;
}): string => {
  const travelBlocked = hasTravelStaminaWarning || hasTravelFoodWarning;
  const exploreBlocked = hasExploreStaminaWarning || hasExploreFoodWarning;

  if (travelBlocked && exploreBlocked) return "Cannot move or explore";
  if (travelBlocked) return "Cannot move";
  if (exploreBlocked) return "Cannot explore";

  return "Ready to move or explore";
};

/** Tooltip for a movement-blocked stamina bar; null when travel is possible. */
const formatTravelBlockedSummary = ({
  staminaBlocked,
  minTravelStamina,
  missingWheat,
  missingFish,
}: {
  staminaBlocked: boolean;
  minTravelStamina: number;
  missingWheat: number;
  missingFish: number;
}): string | null => {
  const requirements = [
    staminaBlocked ? `${formatCharge(minTravelStamina)}+ stamina` : null,
    formatArmyFoodRequirement({ missingWheat, missingFish }) || null,
  ].filter(Boolean);

  if (requirements.length === 0) return null;

  return `Cannot move: needs ${requirements.join(" and ")}`;
};

/** The visible reason food keeps an army still: what one step costs it (a charge) and what its realm holds. */
const formatFoodBlock = (block: {
  action: "travel" | "explore";
  perStep: ArmyFoodRequirement;
  food: ArmyFoodBalance;
}): string => {
  const part = (amount: number, label: string, write: (amount: number) => string) =>
    amount > 0 ? `${write(amount)} ${label}` : null;
  const cost = [
    part(block.perStep.wheatPayAmount, "wheat", formatCharge),
    part(block.perStep.fishPayAmount, "fish", formatCharge),
  ]
    .filter(Boolean)
    .join(" and ");
  const held = [
    part(Math.max(0, block.food.wheat), "wheat", formatAmount) ??
      (block.perStep.wheatPayAmount > 0 ? "no wheat" : null),
    block.perStep.fishPayAmount > 0 ? (part(Math.max(0, block.food.fish), "fish", formatAmount) ?? "no fish") : null,
  ]
    .filter(Boolean)
    .join(" and ");
  const verb = block.action === "travel" ? "Can't move" : "Can't explore";
  const step = block.action === "travel" ? "each step" : "each explore";
  return `${verb}: ${step} costs ${cost}, has ${held}`;
};

// Relics.

/** "Damage Relic I" reads "Damage I": the word "Relic" is the chip's shape already. */
const relicShortName = (relicId: ResourcesIds): string => {
  return resourceName(relicId, false).replace(" Relic", "");
};

/** A figure's step to the next: "+10% → +25% damage"; with a rank in either, "[I] · +10% → [II] · +25%". */
function figureStep(from: string, to: string): string;
function figureStep(from: RankedWords | string, to: RankedWords | string): RankedWords | string;
function figureStep(from: RankedWords | string, to: RankedWords | string): RankedWords | string {
  if (typeof from === "string" && typeof to === "string") return figureStepPieces(from, to).join(" ");
  return [...asRanked(from), ` ${FIGURE_STEP_MARK} `, ...asRanked(to)];
}

const FIGURE_STEP_MARK = "→";

const figureStepPieces = (from: string, to: string): [string, string] => [from, `${FIGURE_STEP_MARK} ${to}`];

/**
 * The castle's tree, read as a tree (the owner's pick, 20 October: "Branches"): its branches, how each node stands,
 * what each side and node gives, and each thing a node's next tier needs, in the order a player meets them.
 */
const LESS_WORD = "less";
const RESEARCH_TREE = {
  ready: (count: number) => `${formatExact(count)} ready`,
  sendFailed: "The research could not be sent.",
  /** Said while the realm's knowledge, balances, prices or board rules have not all arrived. */
  onItsWay: "Loading research…",
  currentEra: "Current",
  states: { short: "Short", done: "Researched" },
  names: {
    fields: "Fields",
    tools: "Tools",
    conscription: "Conscription",
    oathSlots: "Oath slots",
    stamina: "Stamina",
    rations: "Rations",
    doctrine: sharedWords.trainingFocus,
    homecoming: "Troop recovery",
  },
  lines: {
    fields: "Wheat from every Farm",
    tools: "Labor from every Workshop",
    conscription: "Troops a minute from every Barracks, Range and Scouts' lodge",
    oathSlots: (slots: number) => (slots < 2 ? "A second Oath on every army" : "A third Oath on every army"),
    stamina: (step: string) => `+${step} to the stamina bar of every army`,
    rations: (step: string) => `A troop costs ${step} wheat less each level`,
    doctrine: (step: string) => `${step} troops a minute for one troop kind. Switch kind at any level.`,
    homecoming: (step: string, cap: string) =>
      `${step} of surviving troops return home when the day ends, up to ${cap} (never ${DEEP} guards, never past troop storage)`,
  },
  doctrine: {
    kind: "Troop kind",
    pick: "Pick a troop kind",
    none: "No bonus yet",
    raises: (percent: string, troops: string) => `${percent} ${troops}`,
    moves: (from: string, lost: string, to: string, gained: string) =>
      `${from} lose their ${lost}. ${to} get the full ${gained}.`,
  },
  level: (level: number) => `level ${formatExact(level)}`,
  oathSlots: (count: number) => `${count} Oath ${count === 1 ? "slot" : "slots"}`,
  oathLocked: LOCKED,
  oathEarn: `Clear a site that holds an ${SITE_OATH.label}, or use a ${SHRINE}`,
  effects: {
    stamina: (value: string) => `${value} max stamina`,
    rations: (value: string) => `${value} wheat per troop`,
    troops: (value: string) => `${value} troops a minute`,
    homecoming: (percent: string) => `${percent} of troops return home`,
  },
  shortEffects: {
    homecoming: (percent: string) => `${percent} home`,
    oaths: (slots: string) => `${slots} Oaths`,
    troops: (value: string) => sharedWords.amount.perMinute(value),
    rations: (value: string) => `${value} ${WHEAT.toLowerCase()}`,
    stamina: (value: string) => `${value} ⚡`,
    well: (percent: string) => `+${percent}% ⚡`,
    shrine: "Unlocks Oaths",
    spire: `Opens the ${DEEP}`,
  },
  loreEffects: {
    well: (percent: string) => `+${percent}% max ${STAMINA} at ${WELL}s`,
    shrine: "Unlocks Oaths on map",
    spire: `Opens the ${DEEP} via map ${SPIRE}s`,
  },
  loreDescriptions: {
    well: (percent: string) => `Reveals ${WELL}s on the map. Visit a ${WELL} to refill ${percent}% max ${STAMINA}.`,
    shrine: `Reveals ${SHRINE}s on the map. Use a ${SHRINE} to choose an Oath for one army. It lasts until the day ends.`,
    spire: `Reveals ${SPIRE}s on the map. Descend through a ${SPIRE} to enter the ${DEEP}.`,
  },
  lore: loreOf,
  needsLevel: (level: string) => `Needs ${level} rank`,
  rankMet: (level: string) => `${level} rank`,
  needsFirst: (what: string) => `Needs ${what} first`,
  needsEssence: (amount: string) => `Needs ${amount} ${ESSENCE}`,
  held: (have: string, need: string) => `${ESSENCE} ${have} / ${need}`,
  upgrade: UPGRADE,
  levelUpCastle: "Upgrade the Castle",
  less: `(${LESS_WORD})`,
  step: figureStep,
  reaches: (next: string) => `${FIGURE_STEP_MARK} ${next}`,
  price: (essence: string) => `${essence} ${ESSENCE}`,
} as const;

/** Deleting the picked army, for good. */
const ARMY_MANAGEMENT = {
  remove: "Delete",
  deleteArmy: "Delete army",
  deleting: "Deleting…",
  confirmDelete: "Delete this army?",
  loss: "Its troops, carried resources, and relics are lost, and its slot drops to 0 stamina. Sworn Oaths stay on the slot until day end.",
  deleteFailed: "Could not delete army.",
  noTroopsAvailable: (troop: string) => `No ${troop} available.`,
} as const;

const ORDER_BUSY = "Previous order still pending";
const ORDER_NOT_SENT = "The order was not sent.";
const ORDER_OUT_OF_REACH = "This order is out of reach now";
const ATTACK_NOT_SENT = "The attack could not be sent.";

const GUARD_WORDS = {
  guardStamina: (stamina: string) => `Guard ${stamina}`,
  remove: "Remove guard",
  removing: "Removing…",
  confirmRemove: (slot: number) => `Remove guard in slot ${slot}?`,
  removeFailed: "Could not remove guard",
  rebuilding: "This slot was defeated and is still rebuilding",
  lostForGood: "All its troops are permanently lost.",
  slotTitle: (slot: number) => `Defense Slot ${slot}`,
  slotRebuilding: (slot: number) => `Defense Slot ${slot} is rebuilding`,
  slotEmpty: (slot: number) => `Defense Slot ${slot} is empty`,
} as const;

const QUICK_ATTACK_WORDS = {
  loadingInfo: "Loading enemy info…",
  takeUnopposed: "No defenders: take it",
  guardSurvivors: "Guard with survivors",
  take: "Take",
  attack: "Attack",
  close: "Close attack preview",
  noTarget: "No target detected.",
  yourForces: "Your forces",
  activeGuard: "Active guard",
  defenders: "Defenders",
  postFight: "Post Fight",
  active: "Active",
  certainLoss: "Certain loss",
  details: "Details",
} as const;

const LAND_WORDS = {
  forest: { name: "Forest", fight: "Fight in the forest" },
  open: { name: "Open land", fight: "Fight on open land" },
  snowAndShore: { name: "Snow and shore", fight: "Fight on snow and shore" },
} as const satisfies Record<Land, { name: string; fight: string }>;

const BATTLE_OUTCOME_WORDS = {
  Victory: "Victory: the enemy was defeated",
  Defeat: "Defeat: your force was defeated",
  Draw: "Both armies survive: no decisive result",
} as const;

const VILLAGE_INFO_TITLE = "Village info";

const PROVISION_WORDS = {
  rejected: "transaction rejected",
  paused: (names: string, reason: string) => `Provisioning ${names}: ${reason} · automatic retries paused`,
  failed: (names: string, attempt: number, reason: string, next: string) =>
    `Provisioning ${names} failed (attempt ${attempt}): ${reason} · ${next}`,
  givingUp: "giving up until reload",
  retryIn: (heads: number) => `retry in ${formatCount(heads, { one: "block", other: "blocks" })}`,
} as const;

const AUTOMATION_RUNNER_WORDS = {
  waiting: "No answer yet: automation is waiting.",
} as const;

const ARMY_RELIC_SLOTS = ARMY_RELIC_KINDS.length;
const RELIC_WORDS = {
  useFailed: "Could not use the relic.",
  title: "Relics",
  kinds: sharedWords.armyRelicKindNames,
  empty: "Empty",
  switchOn: "Activate",
  switching: "Activating…",
  timeLeft: (left: string) => `${left} left`,
  unused: "unused",
  mergeHint: "Matching finds merge carried relics or extend active ones.",
  tierLadderTitle: (kind: string) => `${kind} tiers`,
  tierInfoLabel: (kind: string) => `${kind} tier ladder`,
  filling: "Filling…",
  fillFailed: "Could not fill relic slots.",
} as const;

const STAMINA_TITLE = `${STAMINA[0]!.toUpperCase()}${STAMINA.slice(1)}`;
const PICK_EFFECT_WORDS = {
  less: LESS_WORD,
  damageDealt: "Damage dealt",
  damageTaken: "Damage taken",
  damageTakenScope: (scope: string) => `Damage taken ${scope}`,
  staminaRegen: `${STAMINA_TITLE} regen`,
  oathStaminaRegen: `${STAMINA} regen`,
  battleDamageDealt: "battle damage dealt",
  battleDamageTaken: "battle damage taken",
  damageTakenGuarding: "damage taken guarding",
  siteRewardsUnderLoss: (loss: string) => `site rewards if <${loss} lost`,
  siteRewards: "cleared site rewards",
  revealTileStamina: `reveal ${STAMINA}`,
  twinsDamage: "adjacent army's attack",
  furyRefundPercent: `attack ${STAMINA} back on kill`,
  furyRefund: `${STAMINA} back on kill`,
  wellRefill: `${WELL} ${STAMINA} refill`,
  detectionHero: (count: string) => `${count} empty`,
  detectionUnit: "reveals guarantee a find",
  skillDamage: (below: string) => `damage below ${below} ${STAMINA}`,
  revealRewards: "tile reveal rewards",
  titansMax: (from: string, to: string) => `max ${STAMINA} (${figureStep(from, to)})`,
  titansMaxGain: `max ${STAMINA}`,
  deepPoison: `${DEEP} poison drain`,
  deepPoisonTitle: DEEP_WORDS.poisonTitle,
  deepPoisonTroops: (troops: number) => `${DEEP} poison −${formatExact(troops)} troops / tick`,
  troopsLostPerTick: "troops lost per tick",
  attackStaminaCost: `attack ${STAMINA}`,
} as const;
const OATH_RULE_WORDS = {
  giants: (less: string) =>
    `This army takes ${less} less damage, both when it attacks and when it defends. A ${DEEP} garrison that keeps this Oath does too.`,
  perfection: (more: string, loss: string) =>
    `When this army clears a site and loses less than ${loss} of its troops in the last fight, the site pays ${more} more. It counts only for sites that pay out, not for ${DEEP} sites.`,
  rage: (more: string) =>
    `When this army clears a site, the site pays ${more} more. It does not change reveals or ${DEEP} sites.`,
  fox: (less: string) =>
    `Revealing a new tile costs this army ${less} less ${STAMINA}. Moving over tiles already revealed costs the same.`,
  twins: (share: string) =>
    `Only when this army attacks: your largest army on the 6 tiles around it, deployed today, adds ${share} of the damage it would deal alone. Structures and other players' armies, allies too, do not count. That army loses no troops and spends no ${STAMINA}. One helper per attack, and the defender strikes back as if the helper were not there.`,
  fury: (back: string) =>
    `When this army attacks, wipes out its target and survives, it gets back ${back} of the attack's ${STAMINA} cost.`,
  reflection: (oathRefill: string, baseRefill: string) =>
    `A ${WELL} fills this army's ${STAMINA} by ${oathRefill} of its maximum, not ${baseRefill}. It never goes past the maximum.`,
  detection: (count: string) =>
    `After ${count} empty reveals in a row, this army's next reveal always finds something.`,
  skill: (below: string, more: string) =>
    `When this army attacks and has less than ${below} ${STAMINA} left after paying for the attack, it deals ${more} more damage. It does not help when defending.`,
  brilliance: (more: string) =>
    `What this army earns from revealing new tiles is ${more} more. Site rewards and the ${DEEP} do not change.`,
  protection: (less: string) =>
    `This army takes ${less} less damage only while it guards a ${DEEP} site as a garrison. An army in the field gets nothing from it.`,
  power: (more: string, twins: string) =>
    `This army deals ${more} more damage, both when it attacks and when it strikes back. It does not add to the helper's damage from ${twins}.`,
  titans: (gain: string) =>
    `Choosing this Oath gives this army ${gain} ${STAMINA} at once, and its maximum ${STAMINA} is ${gain} higher while it keeps the Oath.`,
  vitriol: (troops: string) =>
    `In the ${DEEP}, this army loses ${troops} fewer troops each tick, in the field or as a garrison.`,
  anger: (cost: string) => `This army's attacks cost at most ${cost} ${STAMINA}.`,
  enlightenment: (perMinute: string) =>
    `This army's ${STAMINA} refills ${perMinute} more each minute, up to its maximum.`,
} as const;

const REALM_SIDE_WORDS = {
  invited: (sender: string | null, invited: string, realms: string) =>
    `${sharerName(sender)} plays ${invited}. Your Realm plays ${realms}.`,
  picked: (picked: string, realms: string) => `You chose ${picked}. Your Realm plays ${realms}.`,
  kept: (kept: string, realms: string) => `You chose ${kept} before the season. Your Realm plays ${realms}.`,
  playRealm: "Play my Realm",
  keeps: "You keep the quest bonus.",
  apart: (sender: string | null) => `${sharerName(sender)} is in another ${FACTION.one}.`,
  loses: "You lose the quest bonus.",
} as const;
const INVITED = "Invited";
const ASPECT_STEP_WORDS = {
  title: `Choose your ${FACTION.one}`,
  filterByAspect: `Filter by ${FACTION.one}`,
  line: "Your team for the season. Members never fight each other. You can't switch later.",
  orderBinds: `You can't change your ${FACTION.one} or Order this season.`,
  members: (count: number) => formatCount(count, { one: "member", other: "members" }),
  join: (aspect: string) => `Join ${aspect}`,
  keptUnread: `Could not load your Season ${FACTION.one}. Try again.`,
  invitedBy: (sender: string | null) => (sender === null ? INVITED : `${sender} invited you`),
  /** The step when the link the account came by could not be read: the Aspects stay open, and it can ask again. */
  inviteUnread: `Could not load your friend's invite. Choose a ${FACTION.one}, or try again.`,
} as const;

const TROOP_TRANSFER_WORDS = {
  title: "Transfer Troops & Relics",
  troops: "Transfer Troops",
  relics: "Transfer Relics",
  failed: "The transfer failed.",
  processing: "Processing…",
  direction: "Transfer direction",
  swap: "Swap",
  explorerToStructure: "Explorer → Structure",
  structureToExplorer: "Structure → Explorer",
  explorerToExplorer: "Explorer → Explorer",
  needs: (wanted: string, held: string) => `Needs ${wanted}, has ${held}`,
  explorerNotOwned: "Explorer is not owned by this structure",
  troopsDiffer: (incoming: string, holder: string) => `Troops differ: ${incoming} ≠ ${holder}`,
  chooseGuardSlot: "Choose a guard slot",
  chooseAmount: "Choose an amount",
  slotRebuilding: (wait: string) => `This slot is rebuilding (${wait} remaining).`,
  noChange: "No change",
  gain: "gain",
  sent: "sent",
  remaining: "remaining",
  arriving: "arriving",
  structureBalance: "Structure balance",
  explorer: "Explorer",
  fromExplorer: "From explorer",
  toExplorer: "To explorer",
  troopCount: "Troop count",
  noTroops: "No troops",
  balance: "Balance",
  notOwnedHere: "Explorer not owned by this structure",
  remove: "Remove",
  select: "Select",
  available: (amount: string) => `${amount} available`,
  unknown: "Unknown",
  selectAll: "Select All Available",
  unselectAll: "Unselect All",
  noRelics: "No relics available to transfer.",
} as const;

const ARMY_CREATION_WORDS = {
  unexplored: "? unexplored",
  limitUnknown: "This structure's army limit is unknown.",
  fieldSlotsInUse: (max: number) =>
    `Your ${formatCount(max, { one: "field army slot is", other: "field army slots are" })} in use`,
  defenseSlotsHold: (max: number) =>
    `Your ${formatCount(max, { one: "defense slot holds", other: "defense slots hold" })} troops`,
  noDefenseSlots: "This structure has no defense slots.",
  attackTab: (count: number, max: number | string) => `Attack ${count}/${max}`,
  attackTitle: (count: number, max: number | string) => `Field armies: ${count} of ${max}`,
  defenseTab: (count: number | string, max: number) => `Defense ${count}/${max}`,
  defenseTitle: (count: number | string, max: number) => `Guard slots filled: ${count} of ${max}`,
  upgradeToUnlock: "Upgrade to unlock slots",
  existingArmies: "Existing armies",
  noneDeployed: "None deployed yet.",
  stamina: STAMINA_TITLE,
  navigateToArmy: "Navigate to army",
  troopsLost: "Its troops are lost.",
  deployTile: "Deploy tile",
  tileName: (place: string, state: string) => `${place}, ${state}`,
  upper: (side: string) => `Upper ${side}`,
  lower: (side: string) => `Lower ${side}`,
  sideLeft: "left",
  sideRight: "right",
  left: "Left",
  right: "Right",
  free: "free",
  slotHolds: (slot: number, troops: string) => `Slot ${slot} holds ${troops}`,
  slotRebuildsIn: (slot: number, wait: string) => `Slot ${slot} rebuilds in ${wait}`,
  allSlotsOccupied: "All defense slots are occupied.",
  reinforcing: (troops: string) => `Reinforcing ${troops}`,
  raiseFailed: "The army could not be raised.",
  trainedAt: (name: string, from: string) => `Build ${name} on the realm board to train them${from}.`,
  fromEach: (inputs: readonly string[]) => `, from ${inputs.join(" and ")} each`,
  noneYet: (name: string, wait: string) => `No ${name} yet: full army in ${wait}`,
} as const;

const BATTLE_LAB_WORDS = {
  title: "Combat",
  defenderEthereal: "Defender in ethereal layer",
  attacker: "Attacker",
  defender: "Defender",
  versus: VERSUS,
  stamina: STAMINA_TITLE,
  type: "Type",
  tier: "Tier",
  resetToLive: "Reset to live",
  environment: "Battle Environment",
  terrain: (ethereal: boolean) => (ethereal ? "Ethereal · neutral terrain" : "Neutral terrain"),
  biome: "Biome",
  parameters: "Combat Parameters",
  resetToDefaults: "Reset to defaults",
  losses: "Losses",
  after: "After",
  troopsAfter: "Troops after the fight",
  slot: (slot: number) => `Slot ${slot}`,
  attackerShare: (name: string, tribe: string | undefined) => `${name} ${tribe ? `from ${tribe} tribe` : ""}`,
  defenderShare: (name: string, tribe: string | undefined) => `${name} ${tribe ? `from ${tribe}` : ""}`,
} as const;

const RESOURCE_TABLE_WORDS = {
  yourStructures: "Your structures",
} as const;

const CONSTRUCTION_WORDS = {
  buildFailed: "Building failed. Please try again.",
} as const;

const BUILDING_LINE_WORDS = {
  raise: (building: string) => `Raise to ${building}`,
  canRaise: "Can be raised",
  raiseFailed: "The building could not be raised.",
  lastOne: (resource: string) => `Last one: ${resource.toLowerCase()} stops`,
  lastTroops: (troops: string) => `Last one: ${troops} stop`,
  mines: (troops: string) => `${troops}' mines`,
  army: (troops: string) => `${troops}' army`,
  opens: (levels: readonly number[]) => `Opens level ${levels.join(" and ")}`,
  opensMines: (levels: readonly number[]) => `Opens level ${levels.join(" and ")} mines`,
  opensArmies: (levels: readonly number[]) => `Opens level ${levels.join(" and ")} armies`,
} as const;

const TROOP_ORDER_WORDS = {
  make: "Make",
  title: (troops: string) => `Make ${troops}`,
  makeCount: (count: number) => `Make ${formatExact(count)}`,
  howMany: (troops: string) => `How many ${troops} to make`,
  left: (count: number) => `${formatExact(count)} left`,
  readyIn: (time: string) => `Ready in ${time}`,
  failed: "The troops could not be ordered.",
} as const;

const PRODUCTION_WORDS = {
  notProducing: (resource: string) => `${resource} · not producing`,
  neverRunsOut: (resource: string) => `${resource} · production never runs out`,
  timeLeft: (resource: string, time: string) => `${resource} · ${time} of production left`,
  producingNow: (resource: string) => `${resource} · producing`,
} as const;

const BUILDING_PANEL_WORDS = {
  noTileSelected: "No Tile Selected",
  destroyFailed: "The building could not be destroyed.",
  noBuildingSelected: "No building selected",
  openPlot: "Open building plot",
  produces: "Produces",
  cost: "Cost",
  confirmDelete: "Confirm delete",
  delete: "Delete",
  refund: (labor: string) => `You get ${labor} ${LABOR} back.`,
  refundStorageFull: "Storage full",
} as const;

const TILE_PANEL_WORDS = {
  loadingStructure: "Loading structure…",
  lookAt: (map: string) => `Look at the ${map}`,
  simulateTip: "Simulate a battle in this biome",
  simulate: "Simulate battle",
  battle: "Battle",
  biome: "Biome",
  armyBonuses: "Army bonuses",
  yourArmy: "Your army",
  actions: "Actions",
} as const;

const ARMY_WARNING_WORDS = {
  travelReady: "Travel ready",
  exploreReady: "Explore ready",
  travelNeeds: (missing: string[]) => `Travel needs ${missing.join(" and ")}`,
  exploreNeeds: (missing: string[]) => `Explore needs ${missing.join(" and ")}`,
  staminaAtLeast: (stamina: number) => `${stamina}+ stamina`,
  missing: (food: string) => `Missing ${food}`,
  foodReady: "food ready",
  statusMissing: (status: string, food: string) => `${status}. Missing ${food}.`,
  statusReady: (status: string) => `${status}. Enough food and stamina.`,
} as const;

const ENTITY_DETAIL_WORDS = {
  fieldDeployment: "Field deployment",
  avatar: (name: string | undefined) => `${name} avatar`,
  unknown: "Unknown",
  other: "Other",
  deleting: "Deleting",
  deleteArmy: "Delete Army",
  restedIn: (time: string) => `Rested in ${time}`,
  ready: "Ready",
  owner: "Owner",
  militia: "Militia",
  militiaTimer: "Militia unlock timer",
  guards: "Guards",
  loadingGuards: "Loading guards…",
  noDefenders: "No defenders stationed.",
  noResources: "No resources stored.",
  gives: "Gives",
  settleAsRealm: "Settle as a realm",
  settleFailed: "The camp could not be settled.",
  showing: (visible: number, total: number) => `Showing ${visible} of ${total}`,
} as const;

const STRUCTURE_EDIT_WORDS = {
  title: "Edit Structure",
  save: "Save Changes",
  nameLabel: "Structure Name",
  nameField: "Structure name",
  namePlaceholder: "Enter new name",
  restore: "Restore",
  originalName: (name: string) => `Original name: ${name}`,
  onlyYou: "Only you see this change.",
} as const;

const STRUCTURE_ROW_WORDS = {
  guards: (count: string) => `Guards: ${count}`,
  operating: "Operating normally.",
  unfavorite: "Remove from favorites",
  favorite: "Favorite structure",
  rename: "Rename structure",
  attention: "Needs attention",
  realmLevel: "Realm level",
  tilesTip: "Used / total building tiles",
  fieldArmiesTip: "Field armies / max",
  guardSlotsTip: "Guard slots occupied / max",
} as const;

const HUD_WORDS = {
  openChat: "Open chat",
  map: "Map",
  log: "Log",
  details: "Details",
  compactHud: "Compact HUD",
  closePanel: "Close panel",
  hudTabs: "HUD tabs",
  structureActions: "Structure actions",
  noTileSelected: "No tile selected",
  gameControls: "Game controls",
  gameStatus: "Game status",
  mapNavigation: "Map navigation",
  guidedRail: "Guided rail",
  tileDetails: "Tile details",
  holdings: "Holdings",
  events: "Events",
  openOrder: (order: string) => `Open ${order}`,
  nextIdleArmy: "Select the next idle army",
  cycleArmies: "Cycle through armies",
  cycleStructures: "Cycle through structures",
  toggleView: "Toggle between world and local view",
  leaveLocalView: "Return to world view from local view",
  backOut: "Back out one step",
  minimap: "Minimap",
  places: "Places",
  armyDetails: "Army details",
} as const;

const STRUCTURE_PANEL_WORDS = {
  noResourcesYet: "No resources yet.",
  noFilterMatch: "No structures match this filter.",
  noMatching: "No matching structures.",
  militaryView: "Military view",
  editStructure: "Edit structure",
  eventLog: "Event log",
  selectStructure: "Select a structure",
} as const;

const TOP_BAR_WORDS = {
  attentionNext: (items: number) => `Attention: ${items}. Go to next item`,
  attentionTitle: (locations: number) =>
    `${formatCount(locations, { one: "location needs", other: "locations need" })} attention`,
  clockUnavailable: "Clock unavailable",
  noTimeLimit: "No time limit",
  timeLeft: (time: string) => `${time} left`,
  gameClock: "Game clock",
  gameSpent: "Game spent",
  gameFinished: "Game finished",
  gameEnded: "This game has ended",
  seeResults: "See the results",
  resultsSoon: "The results open in a few seconds.",
  selectStructureFirst: "Select a structure first",
  account: "Account",
  asName: (name: string) => `as ${name}`,
  chooseName: "Choose a name",
  notSignedIn: "Not signed in",
  viewOnly: "View only",
  connecting: "Connecting",
  viewOnlyLine: "View only.",
  signingIn: "Signing in",
  preparing: "Preparing your gameplay account…",
  spectatingLine: "Spectating.",
  spectatingGame: "Spectating this game.",
  play: "Play",
  noRealmHere: "You hold no realm here.",
  castleMaxed: "Castle fully upgraded.",
  toLevel: (level: string) => `to ${level}`,
  nothingToPay: "Nothing to pay for this level.",
  levelGives: (level: string | null | undefined, gives: string) => `${level ?? "It"} gives ${gives}.`,
  viewUpgradeRequirements: "View upgrade requirements",
} as const;

const OUT_OF_GAME = "You lost your last realm. You are out. Your points still count.";

const BLITZ_STANDINGS_WORDS = {
  race: "Points race",
  points: "Points",
  pays: "Pays",
  nobody: "Nobody",
  toWin: (points: string) => `First to ${points} wins`,
} as const;

const partnerName = (partner: Partner) => PARTNER_NAMES[partner];
const PARTNER_CHECK_WORDS = {
  title: (partner: Partner) => `Confirm ${partnerName(partner)} wallet`,
  line: (partner: Partner) => `Tag your account as a ${partnerName(partner)} player for special events later.`,
  check: "Check wallet",
  connecting: "Choose your wallet to connect…",
  sign: "Check your wallet and sign the message. No cost and no transaction.",
  checking: (partner: Partner) => `Checking ${partnerName(partner)} list…`,
  verifiedTitle: (partner: Partner) => `${partnerName(partner)} verified`,
  verifiedLine: (partner: Partner) => `Your account is now tagged as a ${partnerName(partner)} player.`,
  notListedTitle: "Wallet not found",
  notListedLine: (partner: Partner) =>
    `This wallet is not on the ${partnerName(partner)} list. Try the wallet you play ${partnerName(partner)} with.`,
  takenTitle: "Wallet already used",
  takenLine: "This wallet is already linked to another Realms account. Use another wallet or contact support.",
  unprovenTitle: "Wallet not supported",
  unprovenLine: "Realms cannot check this wallet type. Try a standard wallet like MetaMask, Rabby, or Trust.",
  declined: "Signing was canceled. Nothing was shared.",
  failed: "Could not check your wallet right now. Try again.",
  tryAnother: "Try another wallet",
  tryAgain: TRY_AGAIN,
  close: CLOSE,
  cancel: CANCEL,
  notNow: NOT_NOW,
  ok: OK,
  player: "player",
  verified: (shortWallet: string) => `Verified · ${shortWallet}`,
} as const;

const HOLDINGS_WORDS = {
  findHolding: "Find a holding",
  holdNothing: "You hold nothing.",
  kindCount: (plural: string, count: number) => `${plural} · ${count}`,
  unpin: "Unpin from the top",
  pin: "Pin to the top",
  outOfGame: "Out of the game",
  selectedHolding: "Selected holding",
  holding: "Holding",
  rename: "Rename",
  buildingSlots: (occupied: number | null, total: number | null) => `Building slots ${occupied} of ${total}`,
} as const;

const LAUNCHER_HOME_WORDS = {
  tryAgain: TRY_AGAIN,
  games: "Games",
  skins: "Skins",
  go: "Go",
  newOffer: "New",
  about: "About",
} as const;

const BAR_SIDES = {
  before: ["skins", "shop"],
  after: { phone: ["season", "chat"], desktop: ["season"] },
} as const;
const barInOrder = (size: keyof typeof BAR_SIDES.after) =>
  [...BAR_SIDES.before, "play", ...BAR_SIDES.after[size]] as const;
export const PLACE_BAR = {
  ...BAR_SIDES,
  inOrder: { phone: barInOrder("phone"), desktop: barInOrder("desktop") },
} as const;
export type PlaceDoorName =
  | (typeof BAR_SIDES.before)[number]
  | (typeof BAR_SIDES.after)[keyof typeof BAR_SIDES.after][number];
const PLACE_BAR_WORDS: Record<PlaceDoorName | "play" | "about", string> = {
  play: WORDS.play,
  skins: LAUNCHER_HOME_WORDS.skins,
  season: WORDS.season,
  shop: WORDS.shop,
  chat: CHAT_WORDS.chat,
  about: LAUNCHER_HOME_WORDS.about,
};
const LAUNCHER_GAMES_WORDS = {
  closed: "Closed",
} as const;

const LAUNCHER_FOUNDING_WORDS = {
  create: "Create",
  myRealm: "My Realm",
  freeRealm: "Free Realm",
  change: "Change",
  all: "All",
} as const;
const LAUNCHER_VICTORY_WORDS = {
  playAgain: "Play again",
  home: "Home",
  place: "Place",
} as const;
const en = {
  untrained: "Untrained",
  left: LEFT,
  day: DAY,
  dayName,
  dayOfSeason: dayOfSeason,
  seasonEnds: seasonEnds,
  dayEnds: dayEnds,
  dayLeft: dayLeft,
  dayLeftCompact: dayLeftCompact,
  tomorrowLasts: tomorrowLasts,
  phraseText: phraseText,
  clock: CLOCK_WORDS,
  gameSpeed: gameSpeed,
  formatUtcOpening: formatUtcOpening,
  count: COUNT_WORDS,
  countdown: COUNTDOWN_WORDS,
  preseason: PRESEASON_WORDS,
  dayDoneWord: DAY_DONE,
  dayDone: DAY_DONE_WORDS,
  continue: CONTINUE,
  skip: SKIP,
  fullIn: FULL_IN,
  noEnd: NO_END,
  of: OF,
  retry: RETRY,
  offlineBanner: OFFLINE_BANNER,
  tryAgain: TRY_AGAIN,
  later: LATER,
  close: CLOSE,
  closeNamed: closeNamed,
  max: MAX,
  player: PLAYER,
  notNow: NOT_NOW,
  ok: OK,
  keep: KEEP,
  essence: ESSENCE,
  labor: LABOR,
  wheat: WHEAT,
  fish: FISH,
  wood: WOOD,
  troops: TROOPS,
  stamina: STAMINA,
  staminaReading: staminaReading,
  staminaLabel: staminaLabel,
  empire: EMPIRE,
  realm: REALM,
  cosmetics: COSMETICS_WORDS,
  armySkins: ARMY_SKIN_WORDS,
  mapView: MAP_VIEW,
  world: WORLD,
  realmCard: REALM_CARD_WORDS,
  research: RESEARCH,
  researchAvailable: `${RESEARCH} available to buy`,
  chatWord: CHAT,
  menu: MENU,
  unreadChatMessages: unreadChatMessages,
  unreadFeedEvents: unreadFeedEvents,
  unreadUpdates: unreadUpdates,
  todayWord: TODAY,
  yesterday: YESTERDAY,
  today: TODAY_WORDS,
  military: MILITARY,
  noHoldingMatches: NO_HOLDING_MATCHES,
  findHolding: FIND_HOLDING,
  full: FULL,
  storage: STORAGE,
  restDidNotFit: REST_DID_NOT_FIT,
  maxArmySize: MAX_ARMY_SIZE,
  armySlots: ARMY_SLOTS,
  castleGives: CASTLE_GIVES,
  seasonWord: SEASON,
  standings: "Standings",
  seasonNamed: sharedWords.seasonName,
  rank: RANK,
  sites: SITES,
  sitesCleared: SITES_CLEARED,
  sealCode: SEAL_CODE_WORDS,
  oathWaiting: OATH_WAITING,
  oathPick: OATH_PICK,
  siteOath: SITE_OATH,
  straggler: STRAGGLER_WORDS,
  supplyPost: SUPPLY_POST,
  veilBoss: VEIL_BOSS_WORDS,
  cart: CART,
  achievements: ACHIEVEMENTS,
  prizes: PRIZES,
  seasonClimb: SEASON_CLIMB,
  lordsEarned: LORDS_EARNED,
  settingsWord: SETTINGS,
  castleUpgrade: CASTLE_UPGRADE_WORDS,
  events: EVENTS_WORDS,
  settings: SETTINGS_WORDS,
  signInWord: SIGN_IN,
  explore: EXPLORE,
  guardsLarger: (percent: number) => `guards ${formatPercent(percent / 100, { signed: true })}`,
  ambush: {
    every: "A hidden enemy may attack first",
    ranged: "A hidden ranged enemy may attack first",
  } satisfies Record<AmbushingFoes, string>,
  move: MOVE,
  cancel: CANCEL,
  unexplored: UNEXPLORED,
  nameUnavailable: NAME_UNAVAILABLE,
  nameWaiting: NAME_WAITING,
  accountWaiting: ACCOUNT_WAITING,
  needsHave: needsHave,
  needsOverLimit: needsOverLimit,
  inTime: inTime,
  noProduction: NO_PRODUCTION,
  costLine: costLine,
  heldAgainstNeed: heldAgainstNeed,
  priceRaised: priceRaised,
  makes: makes,
  makesNothingYet: MAKES_NOTHING_YET,
  storeAdds,
  productionBuilding: PRODUCTION_BUILDING,
  raisesBeside: raisesBeside,
  turn: TURN,
  turnBuilding: TURN_BUILDING,
  clearing: {
    name: "Clearing",
    title: "Clearing in the Mist",
    meadow: "Meadow",
    freed: "Freed this season",
    next: (pet: string, day: number) => `Defeat ${pet} in the ${layerName(1)} on Day ${day}.`,
    ended: `No more visits to this ${layerName(1)} this season.`,
    rings: (hollow: boolean, rings: readonly number[]) =>
      `${layerName(hollow ? 2 : 0)} · ${rings.map((r) => (r === 4 ? "Dark" : r)).join(", ")}`,
    family: (name: string) => name.charAt(0).toUpperCase() + name.slice(1),
    complete: (count: number, family: string, gain: string) =>
      `Free all ${count} in ${family} for ${gain} to all buildings.`,
    strength: (pet: string, gain: string) => `${pet}   ·   ${gain} Pasture strength`,
    summary: (count: string, gain: string) => `${count}   ·   ${gain} to all buildings`,
    waiting: (count: number) => `${count} waiting`,
    count: (count: number, total: number) => `${count} / ${total}`,
  },
  fishing: {
    book: (count: number, total: number) => `Catch book · ${count}/${total}`,
    cast: "Hold anywhere to cast",
    wait: "Wait for the splash",
    tap: "Tap!",
    pause: "Let go",
    reel: "Hold to reel",
    missed: "It got away",
    early: "Too soon!",
    hooked: "Hooked!",
    landed: "New!",
    release: "Release",
    choose: "Choose a fish to replace",
    fish: "Fish",
    fishIn: (seconds: number) => `Fish in ${sharedWords.time.seconds(formatExact(seconds))}`,
    busy: "Fishing…",
    caught: (fish: string, share: string) => `${fish} ${share}`,
    size: (drawnFromZero: number) => `Size ${drawnFromZero + 1}`,
    shimmer: "Shimmer",
    replace: "The Pond is full. Choose the fish to replace, or fish again to let this one go",
    room: "Choose a room for the fish, or fish again to let it go",
    empty: SLOT_EMPTY,
    failed: "Couldn’t save the catch",
  },
  places,
  undefended: UNDEFENDED,
  slotAdd: SLOT_ADD,
  slotEmpty: SLOT_EMPTY,
  ownerAspect: ownerAspect,
  siteTitle: siteTitle,
  arriving: ARRIVING,
  chests: CHESTS,
  shrine: SHRINE,
  well: WELL,
  use: USE,
  using: USING,
  wellRefillShare: wellRefillShare,
  siteUse: SITE_USE_WORDS,
  spireWord: SPIRE,
  spireLook: SPIRE_LOOK_WORDS,
  siteCleared: SITE_CLEARED_WORDS,
  attack: ATTACK,
  attacking: ATTACKING,
  onItsWay: ON_ITS_WAY,
  nextOrder: NEXT_ORDER,
  afterThisOne: AFTER_THIS_ONE,
  tooFarFrom: tooFarFrom,
  fight: FIGHT_WORDS,
  fightResult: FIGHT_RESULT,
  fightLost: fightLost,
  noneLost: NONE_LOST,
  upgrade: UPGRADE,
  realmLevel: REALM_LEVEL_WORDS,
  errorScreen: ERROR_SCREEN_WORDS,
  castle: CASTLE,
  layer: LAYER,
  spire: SPIRE_WORDS,
  attackRefusal: ATTACK_REFUSAL_WORDS,
  deep: DEEP_WORDS,
  dayBanner: DAY_BANNER_WORDS,
  opening: OPENING_WORDS,
  aspectPage: ASPECT_PAGE_WORDS,
  seasonBoard: SEASON_BOARD_WORDS,
  researching: RESEARCHING,
  building: BUILDING,
  upgrading: UPGRADING,
  buildingFigures: BUILDING_FIGURES,
  minimum: MINIMUM,
  maximum: MAXIMUM,
  startsOn: startsOn,
  headlineEyebrows: HEADLINE_EYEBROWS,
  headline: HEADLINE_WORDS,
  deepCapture: DEEP_CAPTURE_WORDS,
  newArmy: NEW_ARMY,
  deployWord: DEPLOY,
  noTroopsAtHome: NO_TROOPS_AT_HOME,
  noTroopsUntil: noTroopsUntil,
  noOpenTile: NO_OPEN_TILE,
  wheatForOnly: wheatForOnly,
  maxKeepsWheat: maxKeepsWheat,
  getWheat: GET_WHEAT,
  deploying: DEPLOYING,
  deploy: DEPLOY_WORDS,
  combatMark: COMBAT_MARK_WORDS,
  troopTrait: TROOP_TRAIT_WORDS,
  beastMarkTips: BEAST_MARK_TIPS,
  armyInspect: ARMY_INSPECT_WORDS,
  unitDetails: UNIT_DETAILS_WORDS,
  sizeRow: SIZE_ROW,
  stepper: STEPPER_WORDS,
  transferRow: TRANSFER_ROW_WORDS,
  build: BUILD,
  buildCount,
  unlocked: UNLOCKED,
  buildGroups: BUILD_GROUPS,
  requiresRank: requiresRank,
  plotsUsed: plotsUsed,
  armiesHere: armiesHere,
  free: FREE,
  army: ARMY,
  transferTroops: TRANSFER_TROOPS,
  reinforce: REINFORCE,
  armies: ARMIES,
  armySlot: ARMY_SLOT_WORDS,
  storeMakers: STORE_MAKERS,
  orderRefusal: ORDER_REFUSAL_WORDS,
  reveals: REVEALS,
  you: YOU,
  result: RESULT_WORDS,
  recap: RECAP_WORDS,
  share: SHARE_WORDS,
  dayShare: DAY_SHARE_WORDS,
  referrals: REFERRALS_WORDS,
  gifts: GIFT_WORDS,
  sharedLink: SHARED_LINK_WORDS,
  seasonEndings: SEASON_ENDINGS,
  seasonError: SEASON_ERROR,
  dayTotalsUnknown: DAY_TOTALS_UNKNOWN,
  visit: VISIT,
  minimap: MINIMAP_WORDS,
  leave: LEAVE,
  refilling: REFILLING,
  refillFailed: REFILL_FAILED,
  shop: SHOP_WORDS,
  fragmentsPage: FRAGMENTS_PAGE_WORDS,
  sending: SENDING,
  linkWallet: LINK_WALLET,
  addToHomeScreen: ADD_TO_HOME_SCREEN,
  alertSettings: ALERT_SETTINGS,
  notificationSaveFailed: NOTIFICATION_SAVE_FAILED,
  notificationAttention: NOTIFICATION_ATTENTION,
  changingView: "Changing view",
  invitePopupTitle: INVITE_POPUP_TITLE,
  realmNumber: REALM_NUMBER,
  yourRealms: YOUR_REALMS,
  numberedRealm: numberedRealm,
  noHeldRealms: NO_HELD_REALMS,
  heldRealmsUnreadable: HELD_REALMS_UNREADABLE,
  invalidRealmNumber: INVALID_REALM_NUMBER,
  homeStep: HOME_STEP_WORDS,
  launcherHome: LAUNCHER_HOME_WORDS,
  placeBar: PLACE_BAR_WORDS,
  launcherGames: LAUNCHER_GAMES_WORDS,
  launcherFounding: LAUNCHER_FOUNDING_WORDS,
  launcherVictory: LAUNCHER_VICTORY_WORDS,
  poolNotPublished: POOL_NOT_PUBLISHED,
  seasonPrizes: SEASON_PRIZES,
  prizeUnheld: PRIZE_UNHELD,
  app: WORDS,
  footer: FOOTER_WORDS,
  play: PLAY_WORDS,
  signInProviderNames: SIGN_IN_PROVIDER_NAMES,
  signIn: SIGN_IN_WORDS,
  players: PLAYERS_WORDS,
  chat: CHAT_WORDS,
  doorway: DOORWAY_WORDS,
  season: SEASON_WORDS,
  purchases: PURCHASES_WORDS,
  profile: PROFILE_WORDS,
  hall: HALL_WORDS,
  accountDeletion: ACCOUNT_DELETION_WORDS,
  wallet: WALLET_WORDS,
  value: VALUE_WORDS,
  blitzQueue: BLITZ_QUEUE_WORDS,
  reward: REWARD_WORDS,
  seasonReward: SEASON_REWARD_WORDS,
  invite: INVITE_WORDS,
  news: NEWS_WORDS,
  inbox: INBOX_WORDS,
  appState: APP_STATE_WORDS,
  reopened: REOPENED_WORDS,
  formatArmyFoodRequirement: formatArmyFoodRequirement,
  getArmyMovementFoodRequirementWarnings: getArmyMovementFoodRequirementWarnings,
  getArmyStaminaRequirementWarnings: getArmyStaminaRequirementWarnings,
  getArmyReadinessTitle: getArmyReadinessTitle,
  formatTravelBlockedSummary: formatTravelBlockedSummary,
  formatFoodBlock: formatFoodBlock,
  relicShortName: relicShortName,
  figureStepPieces: figureStepPieces,
  researchTree: RESEARCH_TREE,
  armyManagement: ARMY_MANAGEMENT,
  orderBusy: ORDER_BUSY,
  orderNotSent: ORDER_NOT_SENT,
  orderOutOfReach: ORDER_OUT_OF_REACH,
  attackNotSent: ATTACK_NOT_SENT,
  guard: GUARD_WORDS,
  quickAttack: QUICK_ATTACK_WORDS,
  land: LAND_WORDS,
  battleOutcome: BATTLE_OUTCOME_WORDS,
  villageInfoTitle: VILLAGE_INFO_TITLE,
  provision: PROVISION_WORDS,
  automationRunner: AUTOMATION_RUNNER_WORDS,
  relic: RELIC_WORDS,
  pickEffect: PICK_EFFECT_WORDS,
  oathRule: OATH_RULE_WORDS,
  realmSide: REALM_SIDE_WORDS,
  aspectStep: ASPECT_STEP_WORDS,
  troopTransfer: TROOP_TRANSFER_WORDS,
  armyCreation: ARMY_CREATION_WORDS,
  battleLab: BATTLE_LAB_WORDS,
  resourceTable: RESOURCE_TABLE_WORDS,
  construction: CONSTRUCTION_WORDS,
  buildingLine: BUILDING_LINE_WORDS,
  troopOrder: TROOP_ORDER_WORDS,
  production: PRODUCTION_WORDS,
  buildingPanel: BUILDING_PANEL_WORDS,
  tilePanel: TILE_PANEL_WORDS,
  armyWarning: ARMY_WARNING_WORDS,
  entityDetail: ENTITY_DETAIL_WORDS,
  structureEdit: STRUCTURE_EDIT_WORDS,
  structureRow: STRUCTURE_ROW_WORDS,
  hud: HUD_WORDS,
  structurePanel: STRUCTURE_PANEL_WORDS,
  topBar: TOP_BAR_WORDS,
  outOfGame: OUT_OF_GAME,
  blitzStandings: BLITZ_STANDINGS_WORDS,
  holdings: HOLDINGS_WORDS,
  partnerCheck: PARTNER_CHECK_WORDS,
} as const;

type Words = Translation<typeof en>;
const TABLES: Record<Language, Words> = { en };
export const words: Words = TABLES[LANGUAGE];

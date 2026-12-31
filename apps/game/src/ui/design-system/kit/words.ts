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
  message,
  onLanguageChange,
  otherForms,
  LANGUAGE,
  type Translation,
} from "@bibliothecadao/types";

type Tier = 1 | 2 | 3 | 4 | 5;
export type Rank = 0 | Tier;

export const tierNumeral = (tier: Rank): string => (tier === 0 ? "0" : rankNumeral(tier));

export { type RankedWords, rankedText } from "@bibliothecadao/types";

export type ClockPhrase = { words: string; reading: string; readingFirst?: boolean };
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
export interface WheatNeed {
  level: "out" | "low";
  farm:
    | { kind: "payable" }
    | { kind: "standing"; count: number; perSecond: number }
    | { kind: "waiting"; seconds: number };
}

export interface OpeningRules {
  finishHeight?: number;
  explorer?: { army: number; picked: boolean };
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

export type LessonDoor = (day: number | undefined) => string;

interface LessonPath {
  readonly path: readonly LessonDoor[];
  readonly says: (...names: string[]) => string;
}

export type LessonLine = string | LessonPath;

export interface LessonLines {
  readonly phone: LessonLine;
  readonly desktop: LessonLine;
}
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

export const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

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
const BAR_SIDES = {
  before: ["skins", "shop"],
  after: ["season", "chat"],
} as const;
export const PLACE_BAR = {
  ...BAR_SIDES,
  inOrder: [...BAR_SIDES.before, "home", ...BAR_SIDES.after],
} as const;
export type PlaceDoorName = (typeof BAR_SIDES)[keyof typeof BAR_SIDES][number];
export const CONTROLLER_MIGRATION_HOST = "controller.realms.party";

function makeWords() {
  const COUNT_WORDS = {
    army: { one: message("kit.COUNT.army.one"), ...otherForms("kit.COUNT.army.other") },
    attack: { one: message("kit.COUNT.attack.one"), ...otherForms("kit.COUNT.attack.other") },
    buildablePlot: { one: message("kit.COUNT.buildablePlot.one"), ...otherForms("kit.COUNT.buildablePlot.other") },
    building: { one: message("kit.COUNT.building.one"), ...otherForms("kit.COUNT.building.other") },
    exchange: { one: message("kit.COUNT.exchange.one"), ...otherForms("kit.COUNT.exchange.other") },
    player: { one: message("kit.COUNT.player.one"), ...otherForms("kit.COUNT.player.other") },
    realm: { one: message("kit.COUNT.realm.one"), ...otherForms("kit.COUNT.realm.other") },
    troop: { one: message("kit.COUNT.troop.one"), ...otherForms("kit.COUNT.troop.other") },
  } as const satisfies Record<string, PluralForms>;
  const FACTION = sharedWords.faction;
  const LEFT = message("kit.LEFT");
  const DAY = message("kit.DAY");
  const dayOfSeason = (day: string, lastDay: string) => message("kit.dayOfSeason", { DAY, day, lastDay });
  const seasonEnds = (moment: string) => message("kit.seasonEnds", { moment });
  const dayLength = (seconds: number | undefined) => formatDuration(seconds, { days: false });
  const dayEnds = (endsAt: number | undefined): ClockPhrase => ({
    words: message("kit.dayEnds.words"),
    reading: formatClockTime(endsAt),
  });
  const dayLeft = (secondsLeft: number | undefined): ClockPhrase => ({
    words: LEFT,
    reading: dayLength(secondsLeft),
    readingFirst: true,
  });
  const dayLeftCompact = (secondsLeft: number | undefined): string =>
    formatDuration(secondsLeft, { days: false, compact: true });
  const tomorrowLasts = (seconds: number | undefined): ClockPhrase => ({
    words: message("kit.tomorrowLasts.words"),
    reading: dayLength(seconds),
  });
  const phraseText = ({ words, reading, readingFirst }: ClockPhrase): string =>
    readingFirst ? message("kit.phraseText", { reading, words }) : message("kit.phraseText.2", { words, reading });
  const CLOCK_WORDS = {
    starts: message("kit.CLOCK.starts"),
    opens: message("kit.CLOCK.opens"),
    ends: message("kit.CLOCK.ends"),
    expires: message("kit.CLOCK.expires"),
    closes: message("kit.CLOCK.closes"),
    entryOpens: message("kit.CLOCK.entryOpens"),
    in: message("kit.CLOCK.in"),
  } as const;
  const gameSpeed = (clockScale: number): string | undefined =>
    clockScale > 1 ? message("kit.gameSpeed", { clockScale }) : undefined;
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
    return message("kit.formatUtcOpening", { day, date: UTC_CLOCK.format(date) });
  };
  const COUNTDOWN_WORDS = {
    opens: (date: string) => message("kit.COUNTDOWN.opens", { date }),
    units: {
      days: message("kit.COUNTDOWN.units.days"),
      hours: message("kit.COUNTDOWN.units.hours"),
      minutes: message("kit.COUNTDOWN.units.minutes"),
      seconds: message("kit.COUNTDOWN.units.seconds"),
    } satisfies CountdownParts,
    free: message("kit.COUNTDOWN.free"),
  } as const;
  const untilOpening = (seconds: number): string => {
    const days = Math.floor(seconds / 86_400);
    return days > 0
      ? formatCount(days, { one: message("kit.untilOpening.one"), ...otherForms("kit.untilOpening.other") })
      : formatDuration(seconds);
  };
  const earnedTickets = formatCount(PREREGISTRATION_TICKETS.own, {
    one: message("kit.PRESEASON.ticket.one"),
    ...otherForms("kit.PRESEASON.ticket.other"),
  });
  const PRESEASON_WORDS = {
    earnedTickets,
    opensIn: (seconds: number) => message("kit.PRESEASON.opensIn", { seconds: untilOpening(seconds) }),
    seasonOpensIn: (season: number, seconds: number) =>
      message("kit.PRESEASON.seasonOpensIn", {
        season: sharedWords.seasonName(season),
        seconds: untilOpening(seconds),
      }),
    line: message("kit.PRESEASON.line", { FACTION_one: FACTION.one }),
    changeTower: message("kit.PRESEASON.changeTower", { FACTION_one: FACTION.one }),
    pickShort: message("kit.PRESEASON.pickShort", { FACTION_one: FACTION.one }),
    changeShort: message("kit.PRESEASON.changeShort", { FACTION_one: FACTION.one }),
    changeFaction: message("kit.PRESEASON.changeFaction", { FACTION_one: FACTION.one }),
    seasonOpened: (aspect: string) => message("kit.PRESEASON.seasonOpened", { FACTION_one: FACTION.one, aspect }),
    stayRegistered: message("kit.PRESEASON.stayRegistered"),
    registered: message("kit.PRESEASON.registered"),
    register: message("kit.PRESEASON.register"),
    count: (players: number) => message("kit.PRESEASON.count", { players: formatCount(players, COUNT_WORDS.player) }),
    prizes: message("kit.PRESEASON.prizes"),
    winRealmsNft: message("kit.PRESEASON.winRealmsNft"),
    opensAt: (players: number) =>
      message("kit.PRESEASON.opensAt", { players: formatCount(players, COUNT_WORDS.player) }),
    rules: message("kit.PRESEASON.rules"),
    rulesTitle: (season: number) => message("kit.PRESEASON.rulesTitle", { season: sharedWords.seasonName(season) }),
    ticket: message("kit.PRESEASON.ticket", {
      PREREGISTRATION_TICKETS_questsNeeded: PREREGISTRATION_TICKETS.questsNeeded,
      PREREGISTRATION_TICKETS_questDays: PREREGISTRATION_TICKETS.questDays,
      value: earnedTickets,
    }),
    friendTicket: message("kit.PRESEASON.friendTicket", {
      PREREGISTRATION_TICKETS_mostForFriends: PREREGISTRATION_TICKETS.mostForFriends,
    }),
    level: (players: number) => formatCount(players, COUNT_WORDS.player),
    prize: {
      seal: (count: number) => formatCount(count, sharedWords.ancientSeal),
      "welcome-pack": (count: number) =>
        formatCount(count, {
          one: SHOP_PACK_WORDS.Welcome,
          ...otherForms("kit.PRESEASON.prize.welcome-pack.other"),
        }),
      fragments: (count: number, amount: number) =>
        message("kit.PRESEASON.prize.fragments", {
          count: formatCount(count, {
            one: message("kit.PRESEASON.prize.fragments.one"),
            ...otherForms("kit.PRESEASON.prize.fragments.other"),
          }),
          amount: formatCount(amount, sharedWords.fragments),
        }),
      "realms-nft": (count: number) =>
        formatCount(count, {
          one: message("kit.PRESEASON.prize.realms-nft.one"),
          ...otherForms("kit.PRESEASON.prize.realms-nft.other"),
        }),
    },
    levelsLine: message("kit.PRESEASON.levelsLine"),
    orderTitle: message("kit.PRESEASON.orderTitle"),
    orderLine: (aspect: string) => message("kit.PRESEASON.orderLine", { aspect }),
    playAs: (order: string) => message("kit.PRESEASON.playAs", { order }),
  } as const;
  const DAY_DONE = message("kit.DAY_DONE");
  const DAY_DONE_WORDS = {
    beginDay: (day: number) => message("kit.DAY_DONE.beginDay", { DAY, day: formatExact(day) }),
    upgradedTo: (level: string) => message("kit.DAY_DONE.upgradedTo", { level }),
    finishedQuest: message("kit.DAY_DONE.finishedQuest"),
    armiesGone: (armies: number, troops: number) =>
      armies === 1
        ? message("kit.DAY_DONE.armiesGone", { troops: formatCount(troops, COUNT_WORDS.troop) })
        : message("kit.DAY_DONE.armiesGone.2", { troops: formatCount(troops, COUNT_WORDS.troop) }),
  } as const;
  const CONTINUE = message("kit.CONTINUE");
  const WON_THE_SEASON = message("kit.WON_THE_SEASON");
  const SKIP = message("kit.SKIP");
  const FULL_IN = message("kit.FULL_IN");
  const NO_END = message("kit.NO_END");
  const OF = message("kit.OF");
  const RETRY = message("kit.RETRY");
  const OFFLINE_BANNER = {
    connectionLost: message("kit.OFFLINE_BANNER.connectionLost"),
    newVersion: message("kit.OFFLINE_BANNER.newVersion"),
    reconnecting: message("kit.OFFLINE_BANNER.reconnecting"),
    retry: RETRY,
  } as const;
  const TRY_AGAIN = message("kit.TRY_AGAIN");
  const LATER = message("kit.LATER");
  const LOCKED = message("kit.LOCKED");
  const OPEN = message("kit.OPEN");
  const CLOSE = message("kit.CLOSE");
  const closeNamed = (name: string) => message("kit.closeNamed", { name });
  const MAX = message("kit.MAX");
  const BRAND = sharedWords.brand;
  const PLAYER = message("kit.PLAYER");
  const NOT_NOW = message("kit.NOT_NOW");
  const OK = message("kit.OK");
  const KEEP = message("kit.KEEP");
  const ESSENCE = resourceName(ResourcesIds.Essence, false);
  const LABOR = resourceName(ResourcesIds.Labor, false);
  const WHEAT = resourceName(ResourcesIds.Wheat, false);
  const FISH = resourceName(ResourcesIds.Fish, false);
  const WOOD = resourceName(ResourcesIds.Wood, false);
  const TROOPS = message("kit.TROOPS");
  const STAMINA = message("kit.STAMINA");
  const staminaReading = (current: number | undefined, max: number | undefined) =>
    message("kit.staminaReading", { current: formatExact(current), max: formatExact(max) });
  const staminaWithReading = (current: string) => message("kit.staminaLabel", { STAMINA_TITLE, current });
  const staminaLabel = (current: number, max: number) => staminaWithReading(staminaReading(current, max));
  const EMPIRE = message("kit.EMPIRE");
  const REALM = message("kit.REALM");
  const STARKNET_BUNKER = message("kit.STARKNET_BUNKER");
  const COSMETICS_WORDS = {
    title: message("kit.COSMETICS.title"),
    families: {
      wonder: message("kit.COSMETICS.families.wonder"),
      "season-1": message("kit.COSMETICS.families.season-1"),
      devcon: message("kit.COSMETICS.families.devcon"),
      starknet: message("kit.COSMETICS.families.starknet"),
      base: message("kit.COSMETICS.families.base"),
    },
    devcon: message("kit.COSMETICS.devcon"),
    goldenDevcon: message("kit.COSMETICS.goldenDevcon"),
    starknetBunker: STARKNET_BUNKER,
    bunkerSkin: { figure: formatExact(1), label: message("kit.COSMETICS.bunkerSkin.label") },
    bunkerAsk: {
      title: message("kit.COSMETICS.bunkerAsk.title", { STARKNET_BUNKER }),
      line: (fragments: number) =>
        message("kit.COSMETICS.bunkerAsk.line", { REALM, fragments: formatCount(fragments, sharedWords.fragments) }),
    },
    courtyardKeep: message("kit.COSMETICS.courtyardKeep"),
    matchesYourAspect: message("kit.COSMETICS.matchesYourAspect", { FACTION_one: FACTION.one }),
    anyRealm: message("kit.COSMETICS.anyRealm"),
    classicLook: message("kit.COSMETICS.classicLook"),
    equip: message("kit.COSMETICS.equip"),
    equipping: message("kit.COSMETICS.equipping"),
    equipped: message("kit.COSMETICS.equipped"),
    useBase: message("kit.COSMETICS.useBase"),
    useAuto: message("kit.COSMETICS.useAuto"),
    signInToEquip: message("kit.COSMETICS.signInToEquip"),
    settleToEquip: message("kit.COSMETICS.settleToEquip"),
    needsRealmAspect: message("kit.COSMETICS.needsRealmAspect", { FACTION_one: FACTION.one }),
    equipUnavailable: message("kit.COSMETICS.equipUnavailable"),
    seasonOneHolders: message("kit.COSMETICS.seasonOneHolders", {
      sharedWords_ancientSeal_one: sharedWords.ancientSeal.one,
      value: sharedWords.seasonName(1),
    }),
    eventExclusive: message("kit.COSMETICS.eventExclusive"),
    connectStarknetWallet: message("kit.COSMETICS.connectStarknetWallet"),
    connectWallet: message("kit.COSMETICS.connectWallet"),
    wonderOnly: message("kit.COSMETICS.wonderOnly"),
    locked: LOCKED,
    castle: message("kit.COSMETICS.castle"),
    states: {
      worn: message("kit.COSMETICS.states.worn"),
      owned: message("kit.COSMETICS.states.owned"),
      season: message("kit.COSMETICS.states.season"),
      event: message("kit.COSMETICS.states.event"),
      wallet: message("kit.COSMETICS.states.wallet"),
      wonder: message("kit.COSMETICS.states.wonder"),
      seal: sharedWords.ancientSeal.one,
    },
    open: OPEN,
  } as const;
  const KNIGHTS = sharedWords.frontierTroopNames.Knight;
  const GIFT_ARCHER_NAME = message("kit.GIFT_ARCHER_NAME");
  const WITH_FIRST_PAYMENT = message("kit.WITH_FIRST_PAYMENT");
  const ARMY_SKIN_WORDS = {
    archer: GIFT_ARCHER_NAME,
    knight: message("kit.ARMY_SKIN.knight", { FACTION_one: FACTION.one, KNIGHTS_other: KNIGHTS.other }),
    matches: message("kit.ARMY_SKIN.matches", { FACTION_one: FACTION.one }),
    equipped: message("kit.ARMY_SKIN.equipped", {
      sharedWords_frontierTroopNames_Archer_other: sharedWords.frontierTroopNames.Archer.other,
    }),
    withTheSeal: message("kit.ARMY_SKIN.withTheSeal", { sharedWords_ancientSeal_one: sharedWords.ancientSeal.one }),
    withFirstPurchase: message("kit.ARMY_SKIN.withFirstPurchase", { WITH_FIRST_PAYMENT }),
    army: message("kit.ARMY_SKIN.army"),
    sealShort: (missing: number) =>
      message("kit.ARMY_SKIN.sealShort", {
        missing: formatExact(missing),
        sharedWords_fragments_other: sharedWords.fragments.other,
      }),
    sealFor: (fragments: number) =>
      message("kit.ARMY_SKIN.sealFor", {
        sharedWords_ancientSeal_one: sharedWords.ancientSeal.one,
        fragments: formatExact(fragments),
        sharedWords_fragments_other: sharedWords.fragments.other,
      }),
    openShop: message("kit.ARMY_SKIN.openShop"),
  } as const;
  const MAP_VIEW = message("kit.MAP_VIEW");
  const WORLD = message("kit.WORLD");
  const REALM_CARD_WORDS = {
    nextRank: message("kit.REALM_CARD.nextRank"),
    needs: message("kit.REALM_CARD.needs"),
    stores: message("kit.REALM_CARD.stores"),
    bag: message("kit.REALM_CARD.bag"),
    lordsReading: message("kit.REALM_CARD.lordsReading"),
    lordsUnread: message("kit.REALM_CARD.lordsUnread"),
    noAnswer: message("kit.REALM_CARD.noAnswer"),
  } as const;
  const RESEARCH = message("kit.RESEARCH");
  const CHAT = message("kit.CHAT");
  const MENU = message("kit.MENU");
  const unreadChatMessages = (count: number) => message("kit.unreadChatMessages", { count });
  const unreadFeedEvents = (count: number) => message("kit.unreadFeedEvents", { count });
  const unreadUpdates = (count: number) => message("kit.unreadUpdates", { count });
  const TODAY = message("kit.TODAY");
  const YESTERDAY = message("kit.YESTERDAY");
  const TODAY_WORDS = {
    ends: (endsAt: number | undefined) => message("kit.TODAY.ends", { endsAt: formatClockTime(endsAt) }),
    yesterdaysRecap: message("kit.TODAY.yesterdaysRecap"),
  } as const;
  const MILITARY = message("kit.MILITARY");
  const NO_HOLDING_MATCHES = message("kit.NO_HOLDING_MATCHES");
  const FIND_HOLDING = message("kit.FIND_HOLDING");
  const FULL = message("kit.FULL");
  const STORAGE = message("kit.STORAGE");
  const storeAdds = (amount: number) => message("kit.storeAdds", { amount: formatShort(amount, { signed: true }) });
  const REST_DID_NOT_FIT = message("kit.REST_DID_NOT_FIT");
  const MAX_ARMY_SIZE = message("kit.MAX_ARMY_SIZE");
  const ARMY_SLOTS = message("kit.ARMY_SLOTS");
  const CASTLE_GIVES = {
    plots: message("kit.CASTLE_GIVES.plots"),
    wheatStorage: message("kit.CASTLE_GIVES.wheatStorage", { WHEAT }),
    laborStorage: message("kit.CASTLE_GIVES.laborStorage", { LABOR }),
    slots: ARMY_SLOTS,
    maxArmySize: MAX_ARMY_SIZE,
  } as const;
  const SEASON = message("kit.SEASON");
  const RANK = message("kit.RANK");
  const SITES = message("kit.SITES");
  const SITES_CLEARED = message("kit.SITES_CLEARED");
  const DEEP = layerName(3);
  const heldCount = (count: number) => message("kit.heldCount", { count: formatExact(count) });
  const SHOP_ITEM_WORDS = {
    StaminaRefill: {
      name: message("kit.SHOP_ITEM.StaminaRefill.name"),
      short: message("kit.SHOP_ITEM.StaminaRefill.short"),
      detail: message("kit.SHOP_ITEM.StaminaRefill.detail", {
        value: formatPercent(nativeFragmentConstants.STAMINA_REFILL_DECAY_PERCENT / 100),
        DEEP,
      }),
    },
    OathReroll: {
      name: message("kit.SHOP_ITEM.OathReroll.name"),
      short: message("kit.SHOP_ITEM.OathReroll.short"),
      detail: message("kit.SHOP_ITEM.OathReroll.detail"),
    },
    FillRelics: {
      name: message("kit.SHOP_ITEM.FillRelics.name"),
      short: message("kit.SHOP_ITEM.FillRelics.short"),
      wanted: message("kit.SHOP_ITEM.FillRelics.wanted"),
      detail: message("kit.SHOP_ITEM.FillRelics.detail", { DEEP }),
    },
    Sword: {
      name: message("kit.SHOP_ITEM.Sword.name"),
      short: message("kit.SHOP_ITEM.Sword.short"),
      detail: message("kit.SHOP_ITEM.Sword.detail"),
    },
    Shield: {
      name: message("kit.SHOP_ITEM.Shield.name"),
      short: message("kit.SHOP_ITEM.Shield.short"),
      detail: message("kit.SHOP_ITEM.Shield.detail"),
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
    Welcome: message("kit.SHOP_PACK.Welcome"),
    Expedition: message("kit.SHOP_PACK.Expedition"),
    Refills10: message("kit.SHOP_PACK.Refills10", {
      SHOP_ITEM_WORDS_StaminaRefill_name: SHOP_ITEM_WORDS.StaminaRefill.name,
    }),
    Rerolls10: message("kit.SHOP_PACK.Rerolls10", { SHOP_ITEM_WORDS_OathReroll_name: SHOP_ITEM_WORDS.OathReroll.name }),
    FillRelics10: message("kit.SHOP_PACK.FillRelics10", {
      SHOP_ITEM_WORDS_FillRelics_name: SHOP_ITEM_WORDS.FillRelics.name,
    }),
    SwordsShields5: message("kit.SHOP_PACK.SwordsShields5"),
    City: message("kit.SHOP_PACK.City"),
    Kingdom: message("kit.SHOP_PACK.Kingdom"),
    Empire: message("kit.SHOP_PACK.Empire"),
    Boss: message("kit.SHOP_PACK.Boss"),
    Boon: message("kit.SHOP_PACK.Boon"),
  } as const satisfies Record<PackForSale, string>;
  const VEIL_BOSS = structureName(StructureType.VeilBoss);
  const FRIEND_REWARD = formatCount(FRIEND_FRAGMENTS, sharedWords.fragments);
  const SEAL_CODE_WORDS = {
    haveCode: message("kit.SEAL_CODE.haveCode"),
    line: message("kit.SEAL_CODE.line", {
      sharedWords_ancientSeal_one: sharedWords.ancientSeal.one,
      SHOP_PACK_WORDS_Welcome: SHOP_PACK_WORDS.Welcome,
    }),
    label: message("kit.SEAL_CODE.label"),
    placeholder: message("kit.SEAL_CODE.placeholder", { PRINTED_CODE_LENGTH }),
    redeem: message("kit.SEAL_CODE.redeem"),
    redeeming: message("kit.SEAL_CODE.redeeming"),
    heldLine: message("kit.SEAL_CODE.heldLine"),
    boundLine: message("kit.SEAL_CODE.boundLine"),
    usedFor: (season: string) =>
      message("kit.SEAL_CODE.usedFor", { sharedWords_ancientSeal_one: sharedWords.ancientSeal.one, season }),
    refused: {
      invalid_code: message("kit.SEAL_CODE.refused.invalid_code", { PRINTED_CODE_LENGTH }),
      code_unavailable: message("kit.SEAL_CODE.refused.code_unavailable"),
      welcome_pack_held: message("kit.SEAL_CODE.refused.welcome_pack_held", {
        SHOP_PACK_WORDS_Welcome: SHOP_PACK_WORDS.Welcome,
      }),
      own_invite_code: message("kit.SEAL_CODE.refused.own_invite_code"),
      referrer_held: message("kit.SEAL_CODE.refused.referrer_held"),
      account_too_old: message("kit.SEAL_CODE.refused.account_too_old", { INVITE_CODE_DAYS }),
      already_playing: message("kit.SEAL_CODE.refused.already_playing", { VEIL_BOSS }),
    } satisfies Record<SealCodeRefusal, string>,
    joinedInvite: (friend: string | null) =>
      message("kit.SEAL_CODE.joinedInvite", {
        value: friend === null ? message("kit.SEAL_CODE.joinedInvite.2") : friend,
        VEIL_BOSS,
        FRIEND_REWARD,
      }),
    welcomePackGranted: message("kit.SEAL_CODE.welcomePackGranted", {
      SHOP_PACK_WORDS_Welcome: SHOP_PACK_WORDS.Welcome,
    }),
  } as const;
  const OATH_WAITING = message("kit.OATH_WAITING");
  const OATH_PICK = {
    title: message("kit.OATH_PICK.title"),
    replaceTitle: message("kit.OATH_PICK.replaceTitle"),
    slotOf: (slot: number, slots: number, troops: string, troop: string) =>
      message("kit.OATH_PICK.slotOf", { slot: formatExact(slot), slots: formatExact(slots), troops, troop }),
    swear: message("kit.OATH_PICK.swear"),
    chosen: (oath: string) => message("kit.OATH_PICK.chosen", { oath }),
    replace: (oath: string) => message("kit.OATH_PICK.replace", { oath }),
    another: message("kit.OATH_PICK.another"),
    reroll: message("kit.OATH_PICK.reroll"),
    rerollFor: (oath: string, price: string) => message("kit.OATH_PICK.rerollFor", { oath, price }),
    rerollWithItem: (oath: string, held: number) =>
      message("kit.OATH_PICK.rerollWithItem", {
        oath,
        SHOP_ITEM_WORDS_OathReroll_name: SHOP_ITEM_WORDS.OathReroll.name,
        held: heldCount(held),
      }),
    rerollsHeld: (held: number) => heldCount(held),
    rerollQuestion: (oath: string) => message("kit.OATH_PICK.rerollQuestion", { oath }),
    rerollPays: (price: string) => message("kit.OATH_PICK.rerollPays", { price }),
    rerollPaysItem: message("kit.OATH_PICK.rerollPaysItem", {
      SHOP_ITEM_WORDS_OathReroll_name: SHOP_ITEM_WORDS.OathReroll.name,
    }),
    replaceQuestion: (lost: string, sworn: string) => message("kit.OATH_PICK.replaceQuestion", { lost, sworn }),
    replaceLoses: (lost: string) => message("kit.OATH_PICK.replaceLoses", { lost }),
    fresh: message("kit.OATH_PICK.fresh"),
    swornInRealm: message("kit.OATH_PICK.swornInRealm"),
    discard: message("kit.OATH_PICK.discard"),
    notChosen: message("kit.OATH_PICK.notChosen"),
    notRedrawn: message("kit.OATH_PICK.notRedrawn"),
  } as const;
  const SITE_OATH = { label: message("kit.SITE_OATH.label"), rule: message("kit.SITE_OATH.rule") } as const;
  const STRAGGLER_WORDS = {
    shadowCut: (troops: string) =>
      message("kit.STRAGGLER.shadowCut", { troops, value: structureName(StructureType.DeepShadow) }),
    relicOdds: (sites: number) => message("kit.STRAGGLER.relicOdds", { sites: formatExact(sites) }),
  } as const;
  const SUPPLY_POST = {
    title: message("kit.SUPPLY_POST.title"),
    chip: message("kit.SUPPLY_POST.chip"),
    open: message("kit.SUPPLY_POST.open"),
    rule: message("kit.SUPPLY_POST.rule"),
    drawsFrom: message("kit.SUPPLY_POST.drawsFrom"),
    endsIn: (seconds: number | undefined) => message("kit.SUPPLY_POST.endsIn", { seconds: dayLength(seconds) }),
    inRange: message("kit.SUPPLY_POST.inRange"),
    beside: (count: number) => message("kit.SUPPLY_POST.beside", { count: formatExact(count) }),
  } as const;
  const ofAHundred = (percent: number): string => formatPercent(percent / 100);
  const ACHIEVEMENTS = {
    title: message("kit.ACHIEVEMENTS.title"),
    newSteps: (count: number) => message("kit.ACHIEVEMENTS.newSteps", { count: formatExact(count) }),
    renown: (percent: number) => message("kit.ACHIEVEMENTS.renown", { percent: ofAHundred(percent) }),
    renownRule: (each: number, most: number) =>
      message("kit.ACHIEVEMENTS.renownRule", { each: ofAHundred(each), most: ofAHundred(most) }),
    done: message("kit.ACHIEVEMENTS.done"),
    fresh: message("kit.ACHIEVEMENTS.fresh"),
    steps: (done: number, all: number) =>
      message("kit.ACHIEVEMENTS.steps", { done: formatExact(done), all: formatExact(all) }),
    progress: (count: number, target: number) =>
      message("kit.ACHIEVEMENTS.progress", { count: formatShort(count), target: formatShort(target) }),
    places: {
      realm: message("kit.ACHIEVEMENTS.places.realm"),
      surface: message("kit.ACHIEVEMENTS.places.surface", { value: layerName(0) }),
      dark: message("kit.ACHIEVEMENTS.places.dark"),
      veil: message("kit.ACHIEVEMENTS.places.veil", { value: layerName(1) }),
      hollow: message("kit.ACHIEVEMENTS.places.hollow", { value: layerName(2) }),
      deep: message("kit.ACHIEVEMENTS.places.deep", { value: layerName(3) }),
      rivals: message("kit.ACHIEVEMENTS.places.rivals"),
    } satisfies Record<AchievementPlace, string>,
    names: {
      CROWN: message("kit.ACHIEVEMENTS.names.CROWN"),
      BUILDER: message("kit.ACHIEVEMENTS.names.BUILDER"),
      SCHOLAR: message("kit.ACHIEVEMENTS.names.SCHOLAR"),
      GARDENER: message("kit.ACHIEVEMENTS.names.GARDENER"),
      KEEPER: message("kit.ACHIEVEMENTS.names.KEEPER"),
      SHEPHERD: message("kit.ACHIEVEMENTS.names.SHEPHERD"),
      FIGHTER: message("kit.ACHIEVEMENTS.names.FIGHTER"),
      OATHKEEPER: message("kit.ACHIEVEMENTS.names.OATHKEEPER"),
      WELL_FINDER: message("kit.ACHIEVEMENTS.names.WELL_FINDER"),
      TACTICIAN: message("kit.ACHIEVEMENTS.names.TACTICIAN"),
      EXPLORER: message("kit.ACHIEVEMENTS.names.EXPLORER"),
      CHAMPION: message("kit.ACHIEVEMENTS.names.CHAMPION"),
      SLAYER: message("kit.ACHIEVEMENTS.names.SLAYER"),
      CONQUEROR: message("kit.ACHIEVEMENTS.names.CONQUEROR"),
      SEEKER: message("kit.ACHIEVEMENTS.names.SEEKER"),
      RELIC_MASTER: message("kit.ACHIEVEMENTS.names.RELIC_MASTER"),
      BREAKER: message("kit.ACHIEVEMENTS.names.BREAKER"),
      ARCHIVIST: message("kit.ACHIEVEMENTS.names.ARCHIVIST"),
      ALTAR_GUARD: message("kit.ACHIEVEMENTS.names.ALTAR_GUARD"),
      MINER: message("kit.ACHIEVEMENTS.names.MINER"),
      ALLY: message("kit.ACHIEVEMENTS.names.ALLY"),
      RAIDER: message("kit.ACHIEVEMENTS.names.RAIDER"),
      DUELIST: message("kit.ACHIEVEMENTS.names.DUELIST"),
      WARLORD: message("kit.ACHIEVEMENTS.names.WARLORD"),
    } satisfies Record<AchievementName, string>,
    lines: {
      CROWN: message("kit.ACHIEVEMENTS.lines.CROWN"),
      BUILDER: message("kit.ACHIEVEMENTS.lines.BUILDER"),
      SCHOLAR: message("kit.ACHIEVEMENTS.lines.SCHOLAR"),
      GARDENER: message("kit.ACHIEVEMENTS.lines.GARDENER", {
        nativeAchievementConstants_GARDEN_PLACE_KINDS: nativeAchievementConstants.GARDEN_PLACE_KINDS,
      }),
      KEEPER: message("kit.ACHIEVEMENTS.lines.KEEPER"),
      SHEPHERD: message("kit.ACHIEVEMENTS.lines.SHEPHERD"),
      FIGHTER: message("kit.ACHIEVEMENTS.lines.FIGHTER", { value: layerName(0) }),
      OATHKEEPER: message("kit.ACHIEVEMENTS.lines.OATHKEEPER", {
        sharedWords_beastNames_wraith: sharedWords.beastNames.wraith,
      }),
      WELL_FINDER: message("kit.ACHIEVEMENTS.lines.WELL_FINDER"),
      TACTICIAN: message("kit.ACHIEVEMENTS.lines.TACTICIAN"),
      EXPLORER: message("kit.ACHIEVEMENTS.lines.EXPLORER"),
      CHAMPION: message("kit.ACHIEVEMENTS.lines.CHAMPION"),
      SLAYER: message("kit.ACHIEVEMENTS.lines.SLAYER", {
        sharedWords_structureNames_StructureType_VeilBoss_other:
          sharedWords.structureNames[StructureType.VeilBoss].other,
      }),
      CONQUEROR: message("kit.ACHIEVEMENTS.lines.CONQUEROR", {
        sharedWords_structureNames_StructureType_VeilBoss_other:
          sharedWords.structureNames[StructureType.VeilBoss].other,
        value: formatExact(nativeRingConstants.VEIL_BOSS_POINTS_LIMIT),
      }),
      SEEKER: message("kit.ACHIEVEMENTS.lines.SEEKER", { value: layerName(2) }),
      RELIC_MASTER: message("kit.ACHIEVEMENTS.lines.RELIC_MASTER"),
      BREAKER: message("kit.ACHIEVEMENTS.lines.BREAKER", {
        sharedWords_structureNames_StructureType_DeepShadow_one:
          sharedWords.structureNames[StructureType.DeepShadow].one,
      }),
      ARCHIVIST: message("kit.ACHIEVEMENTS.lines.ARCHIVIST"),
      ALTAR_GUARD: message("kit.ACHIEVEMENTS.lines.ALTAR_GUARD"),
      MINER: message("kit.ACHIEVEMENTS.lines.MINER"),
      ALLY: message("kit.ACHIEVEMENTS.lines.ALLY", { value: layerName(3) }),
      RAIDER: message("kit.ACHIEVEMENTS.lines.RAIDER", { value: layerName(3), FACTION_other: FACTION.other }),
      DUELIST: message("kit.ACHIEVEMENTS.lines.DUELIST"),
      WARLORD: message("kit.ACHIEVEMENTS.lines.WARLORD", { value: layerName(3) }),
    } satisfies Record<AchievementName, string>,
  } as const;
  const PRIZES = {
    title: message("kit.PRIZES.title"),
    pools: {
      glory: message("kit.PRIZES.pools.glory"),
      progress: message("kit.PRIZES.pools.progress"),
      winnersBonus: message("kit.PRIZES.pools.winnersBonus"),
    } satisfies Record<PrizePoolName, string>,
    joins: {
      glory: message("kit.PRIZES.joins.glory", {
        sharedWords_structureNames_StructureType_VeilBoss_one: sharedWords.structureNames[StructureType.VeilBoss].one,
      }),
      progress: message("kit.PRIZES.joins.progress", { value: layerName(3) }),
      winnersBonus: message("kit.PRIZES.joins.winnersBonus", { FACTION_one: FACTION.one }),
    } satisfies Record<PrizePoolName, string>,
    pool: message("kit.PRIZES.pool"),
    ifEndedNow: message("kit.PRIZES.ifEndedNow"),
    paid: message("kit.PRIZES.paid"),
  } as const;
  const CART = {
    title: message("kit.CART.title"),
    moves: message("kit.CART.moves"),
    lost: (left: string) => message("kit.CART.lost", { left }),
  } as const;
  const SECONDS_A_MINUTE = 60;
  const VEIL_BOSS_WORDS = {
    now: message("kit.VEIL_BOSS.now"),
    most: message("kit.VEIL_BOSS.most"),
    power: message("kit.VEIL_BOSS.power"),
    powerOf: {
      Hydra: (n) => message("kit.VEIL_BOSS.powerOf.Hydra", { n: formatExact(n) }),
      Wyvern: (n) => message("kit.VEIL_BOSS.powerOf.Wyvern", { n: ofAHundred(n) }),
      Ammit: (n) => message("kit.VEIL_BOSS.powerOf.Ammit", { n: ofAHundred(n) }),
      Kappa: (n) => message("kit.VEIL_BOSS.powerOf.Kappa", { n: formatExact(n) }),
      Kitsune: (n) => message("kit.VEIL_BOSS.powerOf.Kitsune", { n: ofAHundred(n) }),
      Basilisk: (n) => message("kit.VEIL_BOSS.powerOf.Basilisk", { n: ofAHundred(n) }),
    } satisfies Record<VeilBossKind, (strength: number) => string>,
    wins: {
      Hydra: (n, tickSeconds) =>
        message("kit.VEIL_BOSS.wins.Hydra", { value: formatExact((n * SECONDS_A_MINUTE) / tickSeconds) }),
      Wyvern: (n) =>
        message("kit.VEIL_BOSS.wins.Wyvern", {
          n: ofAHundred(n),
          value: formatExact(nativeRingConstants.INFERNO_STEPS),
        }),
      Ammit: (n) => message("kit.VEIL_BOSS.wins.Ammit", { n: ofAHundred(n) }),
      Kappa: (n) => message("kit.VEIL_BOSS.wins.Kappa", { n: formatExact(n) }),
      Kitsune: (n) => message("kit.VEIL_BOSS.wins.Kitsune", { n: ofAHundred(n) }),
      Basilisk: (n) => message("kit.VEIL_BOSS.wins.Basilisk", { n: ofAHundred(n) }),
    } satisfies Record<VeilBossKind, (strength: number, tickSeconds: number) => string>,
    against: message("kit.VEIL_BOSS.against"),
    grows: (troops: number, inTheFirstRing: number) =>
      message("kit.VEIL_BOSS.grows", {
        value: layerName(1),
        troops: formatExact(troops),
        inTheFirstRing: formatExact(inTheFirstRing),
      }),
    outpost: message("kit.VEIL_BOSS.outpost"),
  } as const;
  const SEASON_CLIMB = {
    rule: message("kit.SEASON_CLIMB.rule"),
    climb: message("kit.SEASON_CLIMB.climb"),
  } as const;
  const LORDS_EARNED = message("kit.LORDS_EARNED");
  const SETTINGS = message("kit.SETTINGS");
  const CASTLE_UPGRADE_WORDS = {
    levelUp: message("kit.CASTLE_UPGRADE.levelUp"),
    create: message("kit.CASTLE_UPGRADE.create"),
    upgradeTo: (level: string) => message("kit.CASTLE_UPGRADE.upgradeTo", { level }),
    upgradeFailed: message("kit.CASTLE_UPGRADE.upgradeFailed"),
  } as const;
  const EVENTS_WORDS = {
    nothingYet: message("kit.EVENTS.nothingYet"),
    feed: message("kit.EVENTS.feed"),
    lens: message("kit.EVENTS.lens"),
    lenses: { important: message("kit.EVENTS.lenses.important"), all: message("kit.EVENTS.lenses.all") },
    lensTips: {
      important: message("kit.EVENTS.lensTips.important"),
      all: message("kit.EVENTS.lensTips.all"),
    },
    feedAll: message("kit.EVENTS.feedAll"),
    feedAllTip: message("kit.EVENTS.feedAllTip"),
    feedAspectTip: (aspect: string) => message("kit.EVENTS.feedAspectTip", { aspect }),
    failed: message("kit.EVENTS.failed"),
    unread: message("kit.EVENTS.unread"),
    locationGone: message("kit.EVENTS.locationGone"),
    vs: message("kit.EVENTS.vs"),
  } as const;
  const SETTINGS_WORDS = {
    language: message("kit.SETTINGS.language"),
    sound: message("kit.SETTINGS.sound"),
    graphics: message("kit.SETTINGS.graphics"),
    shortcuts: message("kit.SETTINGS.shortcuts"),
    master: message("kit.SETTINGS.master"),
    music: message("kit.SETTINGS.music"),
    effects: message("kit.SETTINGS.effects"),
    ambient: message("kit.SETTINGS.ambient"),
    mute: message("kit.SETTINGS.mute"),
    quality: message("kit.SETTINGS.quality"),
    qualities: {
      low: message("kit.SETTINGS.qualities.low"),
      balanced: message("kit.SETTINGS.qualities.balanced"),
      high: message("kit.SETTINGS.qualities.high"),
    },
    shadows: message("kit.SETTINGS.shadows"),
    reducedMotion: message("kit.SETTINGS.reducedMotion"),
    reducedMotionLine: message("kit.SETTINGS.reducedMotionLine"),
    haptics: message("kit.SETTINGS.haptics"),
    appliesAfterReload: message("kit.SETTINGS.appliesAfterReload"),
    reload: message("kit.SETTINGS.reload"),
    leaveGame: message("kit.SETTINGS.leaveGame"),
    account: message("kit.SETTINGS.account"),
    signInLine: message("kit.SETTINGS.signInLine"),
    nameLine: message("kit.SETTINGS.nameLine"),
    alertsLine: message("kit.SETTINGS.alertsLine"),
    devicesLine: message("kit.SETTINGS.devicesLine"),
    noDevice: message("kit.SETTINGS.noDevice"),
    deviceInUse: message("kit.SETTINGS.deviceInUse"),
    deviceAdded: message("kit.SETTINGS.deviceAdded"),
    deviceAddedLater: message("kit.SETTINGS.deviceAddedLater"),
    installLine: message("kit.SETTINGS.installLine"),
    aboutRealms: message("kit.SETTINGS.aboutRealms"),
    aboutLine: message("kit.SETTINGS.aboutLine"),
    version: message("kit.SETTINGS.version"),
  } as const;
  const SIGN_IN = message("kit.SIGN_IN");
  const EXPLORE = message("kit.EXPLORE");
  const MOVE = message("kit.MOVE");
  const CANCEL = message("kit.CANCEL");
  const UNEXPLORED = message("kit.UNEXPLORED");
  const NAME_UNAVAILABLE = message("kit.NAME_UNAVAILABLE");
  const NAME_WAITING = message("kit.NAME_WAITING");
  const ACCOUNT_WAITING = message("kit.ACCOUNT_WAITING");
  const needsHave = (need: string, noun: string, have: string) => message("kit.needsHave", { need, noun, have });
  const needsOverLimit = (need: string, noun: string, limit: string) =>
    message("kit.needsOverLimit", { need, noun, limit });
  const inTime = (duration: string) => message("kit.inTime", { duration });
  const NO_PRODUCTION = message("kit.NO_PRODUCTION");
  const costLine = (amount: number, held: number | undefined, resource?: ResourcesIds): string => {
    const noun = resource === undefined ? "" : ` ${resourceName(resource, false, amount)}`;
    const pair = formatHeldAgainst(held, amount);
    const holding = held === undefined ? "" : message("kit.costLine.holding", { pair_held: pair.held });
    return message("kit.costLine", { pair_need: pair.need, noun, holding });
  };
  const heldAgainstNeed = (held: number | undefined, need: number): string => {
    const pair = formatHeldAgainst(held, need);
    return message("kit.heldAgainstNeed", { pair_held: pair.held, pair_need: pair.need });
  };
  const priceRaised = (standing: string) => message("kit.priceRaised", { standing });
  const makes = (noun: string, rate: string) => message("kit.makes", { noun, rate });
  const MAKES_NOTHING_YET = message("kit.MAKES_NOTHING_YET");
  const listed = (names: readonly string[]) => new Intl.ListFormat(LANGUAGE).format(names);
  const raisesBeside = (percent: string, targets: readonly string[]) =>
    message("kit.raisesBeside", { percent, targets: listed(targets) });
  const TURN = message("kit.TURN");
  const TURN_BUILDING = message("kit.TURN_BUILDING");
  const places = {
    nearby: (percent: string) => message("kit.places.nearby", { percent }),
    givesNone: message("kit.places.givesNone"),
    strength: message("kit.places.strength"),
    fill: (pets: number) =>
      message("kit.places.fill", {
        pets: formatCount(pets, { one: message("kit.places.fill.one"), ...otherForms("kit.places.fill.other") }),
      }),
    housing: message("kit.places.housing"),
    notHoused: message("kit.places.notHoused"),
    freePets: message("kit.places.freePets"),
    pets: ({ taken, rooms }: { taken: number; rooms: number }) => message("kit.places.pets", { taken, rooms }),
    allBuildings: message("kit.places.allBuildings"),
    housed: (gain: string, rooms: number) => message("kit.places.housed", { gain, rooms }),
  };
  const clearingRings = (hollow: boolean, rings: readonly number[]) => {
    const numbered = rings.filter((ring) => ring !== 4);
    const listed = numbered.join(", ");
    const parts = [
      ...(numbered.length === 1
        ? [message("kit.clearingRings.parts.0.0", { listed })]
        : numbered.length > 1
          ? [message("kit.clearingRings.parts.0.0.2", { listed })]
          : []),
      ...(rings.includes(4) ? [message("kit.clearingRings.parts.1.0")] : []),
    ];
    return message("kit.clearingRings", { value: layerName(hollow ? 2 : 0), value2: parts.join(", ") });
  };
  const UNDEFENDED = message("kit.UNDEFENDED");
  const SLOT_ADD = message("kit.SLOT_ADD");
  const SLOT_EMPTY = message("kit.SLOT_EMPTY");
  const ownerAspect = (aspect: string) => message("kit.ownerAspect", { aspect });
  const siteTitle = (place: string | undefined, kind: string, guard: string | undefined): string =>
    [place, kind === guard ? undefined : kind].filter(Boolean).join(" ");
  const ARRIVING = message("kit.ARRIVING");
  const CHESTS = message("kit.CHESTS");
  const SHRINE = message("kit.SHRINE");
  const WELL = message("kit.WELL");
  const USE = message("kit.USE");
  const USING = message("kit.USING");
  const wellRefillShare = (percent: number): string =>
    message("kit.wellRefillShare", { value: formatPercent(percent / 100) });
  const SITE_USE_WORDS = {
    verb: (site: string) => message("kit.SITE_USE.verb", { USE, site }),
    shrineGives: message("kit.SITE_USE.shrineGives"),
    shrineRule: message("kit.SITE_USE.shrineRule"),
    wellRule: (gain: string) => message("kit.SITE_USE.wellRule", { gain, STAMINA }),
    wellShareRule: (share: string) => message("kit.SITE_USE.wellShareRule", { share, STAMINA }),
    wellFull: message("kit.SITE_USE.wellFull"),
    wellWasted: message("kit.SITE_USE.wellWasted"),
    wellToFull: (gain: string) => message("kit.SITE_USE.wellToFull", { gain, STAMINA }),
    moveBeside: message("kit.SITE_USE.moveBeside"),
    alreadyUsed: message("kit.SITE_USE.alreadyUsed"),
    oathPickFirst: message("kit.SITE_USE.oathPickFirst"),
    failed: message("kit.SITE_USE.failed"),
    armyAt: (tiles: number, nearest: boolean) => {
      const distance = formatCount(tiles, {
        one: message("kit.SITE_USE.armyAt.distance.one"),
        ...otherForms("kit.SITE_USE.armyAt.distance.other"),
      });
      return nearest ? message("kit.SITE_USE.armyAt", { distance }) : message("kit.SITE_USE.armyAt.2", { distance });
    },
  };
  const SPIRE = message("kit.SPIRE");
  const SPIRE_LOOK_WORDS = {
    look: message("kit.SPIRE_LOOK.look"),
    lookAt: (layer: string) => message("kit.SPIRE_LOOK.lookAt", { layer }),
    lookBelow: (layer: string) => message("kit.SPIRE_LOOK.lookBelow", { layer }),
  } as const;
  const SITE_CLEARED_WORDS = {
    reward: message("kit.SITE_CLEARED.reward"),
    cleared: (site: string) => message("kit.SITE_CLEARED.cleared", { site }),
  } as const;
  const ATTACK = message("kit.ATTACK");
  const ATTACKING = message("kit.ATTACKING");
  const ON_ITS_WAY = message("kit.ON_ITS_WAY");
  const NEXT_ORDER = message("kit.NEXT_ORDER");
  const AFTER_THIS_ONE = message("kit.AFTER_THIS_ONE");
  const tooFarFrom = (site: string) => message("kit.tooFarFrom", { site });
  const VERSUS = message("kit.VERSUS");
  const FIGHT_WORDS = {
    forecast: message("kit.FIGHT.forecast"),
    willWin: message("kit.FIGHT.willWin"),
    willLoseArmy: message("kit.FIGHT.willLoseArmy"),
    pickArmy: message("kit.FIGHT.pickArmy"),
    slotRestarts: message("kit.FIGHT.slotRestarts"),
    holds: message("kit.FIGHT.holds"),
    armyHolds: message("kit.FIGHT.armyHolds"),
    defeated: message("kit.FIGHT.defeated"),
    withRefill: message("kit.FIGHT.withRefill"),
    attackFailed: message("kit.FIGHT.attackFailed"),
    staminaCost: (spent: bigint) => message("kit.FIGHT.staminaCost", { spent }),
    oneAttackThenCooldown: (cost: string) => message("kit.FIGHT.oneAttackThenCooldown", { cost }),
    outOfStaminaAfter: (exchanges: number) =>
      message("kit.FIGHT.outOfStaminaAfter", { exchanges: formatCount(exchanges, COUNT_WORDS.exchange) }),
    exchangesFor: (exchanges: number, cost: string) =>
      message("kit.FIGHT.exchangesFor", { exchanges: formatCount(exchanges, COUNT_WORDS.exchange), cost }),
    yourArmy: message("kit.FIGHT.yourArmy"),
    versus: (you: string, target: string) => message("kit.FIGHT.versus", { you, target }),
    cooldown: (wait: string) => message("kit.FIGHT.cooldown", { wait }),
  } as const;
  const FIGHT_RESULT = {
    victory: message("kit.FIGHT_RESULT.victory"),
  } as const;
  const fightLost = (lost: string, share: string) => message("kit.fightLost", { lost, share });
  const NONE_LOST = message("kit.NONE_LOST");
  const UPGRADE = message("kit.UPGRADE");
  const REALM_LEVEL_WORDS = {
    names: sharedWords.realmLevelNames,
    laborProduction: message("kit.REALM_LEVEL.laborProduction"),
    settlementLevel: message("kit.REALM_LEVEL.settlementLevel"),
    maxLevel: message("kit.REALM_LEVEL.maxLevel"),
    setupFailed: message("kit.REALM_LEVEL.setupFailed"),
  } as const;
  const ERROR_SCREEN_WORDS = {
    updateTitle: message("kit.ERROR_SCREEN.updateTitle"),
    failedTitle: message("kit.ERROR_SCREEN.failedTitle"),
    reloadAssets: message("kit.ERROR_SCREEN.reloadAssets"),
    reloadGame: message("kit.ERROR_SCREEN.reloadGame"),
  } as const;
  const CASTLE = message("kit.CASTLE");
  const LAYER = message("kit.LAYER");
  const SPIRE_WORDS = {
    title: SPIRE,
    lockedAt: (tier: Tier) => message("kit.SPIRE.lockedAt", { SPIRE, tier: tierNumeral(tier) }),
    order: message("kit.SPIRE.order"),
    enterLayer: (layer: string) => message("kit.SPIRE.enterLayer", { layer }),
    leadsTo: (layer: string) => message("kit.SPIRE.leadsTo", { SPIRE, layer }),
    show: message("kit.SPIRE.show", { SPIRE }),
    cannotComeBack: message("kit.SPIRE.cannotComeBack"),
    foreign: message("kit.SPIRE.foreign"),
    pickArmy: message("kit.SPIRE.pickArmy"),
    away: (army: string) => message("kit.SPIRE.away", { army }),
    inDepth: (army: string, depth: string) => message("kit.SPIRE.inDepth", { army, depth }),
    enterFailed: message("kit.SPIRE.enterFailed"),
  } as const;
  const ATTACK_REFUSAL_WORDS = {
    "answer-oath-first": message("kit.ATTACK_REFUSAL.answer-oath-first"),
    "game-not-started": message("kit.ATTACK_REFUSAL.game-not-started"),
    "game-ended": message("kit.ATTACK_REFUSAL.game-ended"),
    "expired-army": message("kit.ATTACK_REFUSAL.expired-army"),
    "target-must-be-unowned": message("kit.ATTACK_REFUSAL.target-must-be-unowned"),
    "own-target": message("kit.ATTACK_REFUSAL.own-target"),
    "no-attack": message("kit.ATTACK_REFUSAL.no-attack"),
    allied: message("kit.ATTACK_REFUSAL.allied"),
    "season-immunity": message("kit.ATTACK_REFUSAL.season-immunity"),
    "village-immunity": message("kit.ATTACK_REFUSAL.village-immunity"),
    "out-of-range": message("kit.ATTACK_REFUSAL.out-of-range"),
    "unguarded-site": message("kit.ATTACK_REFUSAL.unguarded-site"),
    "no-troops": message("kit.ATTACK_REFUSAL.no-troops"),
    cooldown: message("kit.ATTACK_REFUSAL.cooldown"),
    "insufficient-stamina": message("kit.ATTACK_REFUSAL.insufficient-stamina"),
  } as const satisfies Record<AttackRefusal, string>;
  const BOON_BAR = message("kit.BOON_BAR");
  const DEEP_WORDS = {
    siteAdvice: message("kit.DEEP.siteAdvice", { DEEP }),
    title: DEEP,
    gate: message("kit.DEEP.gate"),
    fromGate: (hexes: number) => message("kit.DEEP.fromGate", { hexes: formatExact(hexes) }),
    landing: (aspect: string) => message("kit.DEEP.landing", { aspect, DEEP }),
    settling: message("kit.DEEP.settling", { DEEP }),
    wayDownClosed: message("kit.DEEP.wayDownClosed", {
      value: structureName(StructureType.DeepShadow),
      DEEP,
      FACTION_one: FACTION.one,
    }),
    wayDownOpen: message("kit.DEEP.wayDownOpen", { FACTION_one: FACTION.one }),
    spireSettling: message("kit.DEEP.spireSettling", { DEEP }),
    siteSettling: message("kit.DEEP.siteSettling"),
    syncing: message("kit.DEEP.syncing", { DEEP }),
    orderFailed: message("kit.DEEP.orderFailed", { DEEP }),
    transfer: {
      sending: message("kit.DEEP.transfer.sending"),
      slot: message("kit.DEEP.transfer.slot"),
      sourceNowEnds: (count: number) => message("kit.DEEP.transfer.sourceNowEnds", { count: formatExact(count) }),
      slotNowEmpty: message("kit.DEEP.transfer.slotNowEmpty"),
      slotNowHeld: message("kit.DEEP.transfer.slotNowHeld"),
      changed: message("kit.DEEP.transfer.changed"),
      noAnswer: message("kit.DEEP.transfer.noAnswer"),
      noTroops: (body: string, refused: boolean) =>
        refused ? message("kit.DEEP.transfer.noTroops", { body }) : message("kit.DEEP.transfer.noTroops.2", { body }),
    },
    purpose: {
      foundation: message("kit.DEEP.purpose.foundation", { FACTION_one: FACTION.one }),
      core: message("kit.DEEP.purpose.core"),
      mine: message("kit.DEEP.purpose.mine"),
      altar: message("kit.DEEP.purpose.altar", { BOON_BAR, FACTION_one: FACTION.one }),
    },
    tag: {
      heart: message("kit.DEEP.tag.heart"),
      ring: (ring: number) => message("kit.DEEP.tag.ring", { ring: formatExact(ring) }),
    },
    side: {
      own: message("kit.DEEP.side.own"),
      ally: message("kit.DEEP.side.ally"),
      rival: message("kit.DEEP.side.rival"),
      held: message("kit.DEEP.side.held"),
    },
    perTick: (cadence: string) => message("kit.DEEP.perTick", { cadence }),
    poisonPanel: (troops: number, cadence: string, time: string) =>
      message("kit.DEEP.poisonPanel", { DEEP, troops: formatExact(troops), cadence, time }),
    poisonCompact: (troops: number, cadence: string, time: string) =>
      message("kit.DEEP.poisonCompact", { troops: formatExact(troops), cadence, time }),
    poisonToken: (troops: number, cadence: string) =>
      message("kit.DEEP.poisonToken", { troops: formatExact(troops), cadence }),
    poisonTokenShort: (troops: number, cadence: string) =>
      message("kit.DEEP.poisonTokenShort", { troops: formatAmount(troops), cadence }),
    poisonTokenBare: (troops: number) => message("kit.DEEP.poisonTokenBare", { troops: formatAmount(troops) }),
    poisonTitle: message("kit.DEEP.poisonTitle", { DEEP }),
    poisonBreakdownLabel: message("kit.DEEP.poisonBreakdownLabel", { DEEP }),
    poisonBase: message("kit.DEEP.poisonBase", { DEEP }),
    poisonVitriol: (troops: number) => message("kit.DEEP.poisonVitriol", { troops: formatExact(troops) }),
    poisonAntidote: (tier: string, troops: number) =>
      message("kit.DEEP.poisonAntidote", { tier, troops: formatExact(troops) }),
    poisonTotal: message("kit.DEEP.poisonTotal"),
    poisonRate: (troops: number, cadence: string) =>
      message("kit.DEEP.poisonRate", { troops: formatExact(troops), cadence }),
    poisonTotalRate: (troops: number, cadence: string) =>
      message("kit.DEEP.poisonTotalRate", { troops: formatExact(troops), cadence }),
    kinds: {
      height: message("kit.DEEP.kinds.height", { FACTION_one: FACTION.one }),
      essence: ESSENCE,
      labor: LABOR,
      bar: BOON_BAR,
    },
    shared: message("kit.DEEP.shared", { FACTION_one: FACTION.one }),
    foundationPlate: (height: number) => message("kit.DEEP.foundationPlate", { height: raceProgress(height) }),
    altarPlate: message("kit.DEEP.altarPlate", { FACTION_one: FACTION.one }),
    glory: (amount: number) => message("kit.DEEP.glory", { amount: formatExact(amount) }),
    bar: (charge: number, threshold: number) =>
      message("kit.DEEP.bar", { charge: formatExact(charge), threshold: formatExact(threshold) }),
    guardCount: (filled: number, total: number) =>
      message("kit.DEEP.guardCount", { filled: formatExact(filled), total: formatExact(total) }),
    slotOrder: {
      cue: message("kit.DEEP.slotOrder.cue"),
      first: message("kit.DEEP.slotOrder.first"),
      seize: message("kit.DEEP.slotOrder.seize"),
    },
    slotShare: (share: number) => formatPercent(share / 100),
    beastTip: (beast: string, mark: string) => message("kit.DEEP.beastTip", { beast, mark }),
    slotDrain: (drain: number, cadence: string) =>
      message("kit.DEEP.slotDrain", { value: drain > 0 ? "−" : "", drain: formatExact(drain), cadence }),
    openSlotTip: (aspect: string) => message("kit.DEEP.openSlotTip", { aspect }),
    openOwnerSlotTip: message("kit.DEEP.openOwnerSlotTip"),
    oneSlotPerPlayer: message("kit.DEEP.oneSlotPerPlayer"),
    guardAmount: (count: number) => message("kit.DEEP.guardAmount", { count: formatExact(count) }),
    reinforceAmount: (count: number) => message("kit.DEEP.reinforceAmount", { count: formatExact(count) }),
    withdrawAmount: (count: number) => message("kit.DEEP.withdrawAmount", { count: formatExact(count) }),
    armyEnds: message("kit.DEEP.armyEnds"),
    transferArmy: (count: number, troop: TroopType) =>
      message("kit.DEEP.transferArmy", { count: formatExact(count), troop: frontierTroopName(troop, count) }),
    slotEmpties: message("kit.DEEP.slotEmpties"),
    lastSlotEmpties: message("kit.DEEP.lastSlotEmpties"),
    onlyTroops: message("kit.DEEP.onlyTroops"),
    enters: message("kit.DEEP.enters"),
    keepsLoadout: (loadout: string) => message("kit.DEEP.keepsLoadout", { loadout }),
    bareSlot: message("kit.DEEP.bareSlot"),
    emptyFirst: message("kit.DEEP.emptyFirst"),
    oathReadyGuard: message("kit.DEEP.oathReadyGuard"),
    slotTaken: message("kit.DEEP.slotTaken"),
    undefendedBetween: message("kit.DEEP.undefendedBetween"),
    gainsNoLoadout: message("kit.DEEP.gainsNoLoadout"),
    activateFirst: (names: string, plural: boolean) =>
      plural ? message("kit.DEEP.activateFirst", { names }) : message("kit.DEEP.activateFirst.2", { names }),
    guardQuestion: (count: number) => message("kit.DEEP.guardQuestion", { count: formatExact(count) }),
    reinforceQuestion: (count: number) => message("kit.DEEP.reinforceQuestion", { count: formatExact(count) }),
    withdrawQuestion: (count: number) => message("kit.DEEP.withdrawQuestion", { count: formatExact(count) }),
    undefendedLine: message("kit.DEEP.undefendedLine"),
    dayEndLost: message("kit.DEEP.dayEndLost"),
    addGuard: message("kit.DEEP.addGuard"),
    guardWith: (troop: string | undefined) =>
      troop ? message("kit.DEEP.guardWith", { troop }) : message("kit.DEEP.guardWith.2"),
    guardShort: message("kit.DEEP.guardShort"),
    reinforceWith: (troop: string | undefined) =>
      troop ? message("kit.DEEP.reinforceWith", { troop }) : message("kit.DEEP.reinforceWith.2"),
    reinforceShort: message("kit.DEEP.reinforceShort"),
    withdraw: message("kit.DEEP.withdraw"),
    noAdjacent: message("kit.DEEP.noAdjacent"),
    alreadyGuarding: message("kit.DEEP.alreadyGuarding"),
    slotsFull: (total: number) => message("kit.DEEP.slotsFull", { total: formatExact(total) }),
    inTheDeep: message("kit.DEEP.inTheDeep", { DEEP }),
    attack: message("kit.DEEP.attack"),
    take: message("kit.DEEP.take"),
    ownerOnly: message("kit.DEEP.ownerOnly"),
    pickArmy: message("kit.DEEP.pickArmy", { DEEP }),
    otherDay: message("kit.DEEP.otherDay"),
    noTroops: message("kit.DEEP.noTroops"),
    readingStamina: message("kit.DEEP.readingStamina"),
    reading: message("kit.DEEP.reading"),
    order: message("kit.DEEP.order"),
  } as const;
  const QUEST_BONUS_HOLDERS = {
    seal: sharedWords.ancientSeal.one,
    wonder: message("kit.QUEST_BONUS_HOLDERS.wonder", { REALM }),
    boost: SHOP_PACK_WORDS.Welcome,
    realm: REALM,
  } as const satisfies Record<QuestBonusSource, string>;
  const boonOnItsDay = (name: string, figure: string, percent: number) =>
    message("kit.boonOnItsDay", { name, figure, percent: formatExact(percent) });
  const lostReward = ({ labor, essence }: QuestRewardOverflow): string =>
    [
      labor > 0
        ? message("kit.lostReward.0", { labor: formatExact(labor), value: resourceName(ResourcesIds.Labor, false) })
        : null,
      essence > 0
        ? message("kit.lostReward.1", {
            essence: formatExact(essence),
            value: resourceName(ResourcesIds.Essence, false),
          })
        : null,
    ]
      .filter((part): part is string => part !== null)
      .join(message("kit.lostReward"));
  const DAY_BANNER_WORDS = {
    today: message("kit.DAY_BANNER.today"),
    quest: message("kit.DAY_BANNER.quest"),
    questFrom: (aspect: AspectId) =>
      message("kit.DAY_BANNER.questFrom", {
        value: aspectName(aspect),
        DAY_BANNER_WORDS_quest: DAY_BANNER_WORDS.quest,
      }),
    reading: message("kit.DAY_BANNER.reading"),
    claim: message("kit.DAY_BANNER.claim"),
    claiming: message("kit.DAY_BANNER.claiming"),
    claimed: message("kit.DAY_BANNER.claimed"),
    count: (progress: number, target: number, unit: QuestUnit) =>
      message("kit.DAY_BANNER.count", { progress: formatExact(progress), target: formatCount(target, unit) }),
    upgradeDetail: (days: number) => message("kit.DAY_BANNER.upgradeDetail", { days: formatExact(days) }),
    fraction: (progress: number, target: number) =>
      message("kit.DAY_BANNER.fraction", { progress: formatShort(progress), target: formatShort(target) }),
    fractionFull: (progress: number, target: number) =>
      message("kit.DAY_BANNER.fractionFull", { progress: formatExact(progress), target: formatExact(target) }),
    boonFigures: {
      Traveller: message("kit.DAY_BANNER.boonFigures.Traveller"),
      Hunter: message("kit.DAY_BANNER.boonFigures.Hunter", { value: layerName(0) }),
      Worker: message("kit.DAY_BANNER.boonFigures.Worker"),
      Warrior: message("kit.DAY_BANNER.boonFigures.Warrior"),
    } satisfies Record<BoonKind, string>,
    boonOnItsDay,
    boonLine: (name: string, figure: string, percent: number, end: string) =>
      message("kit.DAY_BANNER.boonLine", { name: boonOnItsDay(name, figure, percent), end }),
    rewardAmount: (amount: number, resource: ResourcesIds) =>
      message("kit.DAY_BANNER.rewardAmount", {
        amount: formatAmount(amount),
        resource: resourceName(resource, false, amount),
      }),
    fragmentReward: ({ min, max }: { min: number; max: number }) =>
      min === max
        ? message("kit.DAY_BANNER.fragmentReward", { max: formatCount(max, sharedWords.fragments) })
        : min > 0
          ? message("kit.DAY_BANNER.fragmentReward.2", {
              min: formatExact(min),
              max: formatCount(max, sharedWords.fragments),
            })
          : message("kit.DAY_BANNER.fragmentReward.3", { max: formatCount(max, sharedWords.fragments) }),
    questBoost: (percent: number) => message("kit.DAY_BANNER.questBoost", { percent: formatExact(percent) }),
    questBoostFrom: (percent: number, source: keyof typeof QUEST_BONUS_HOLDERS) =>
      message("kit.DAY_BANNER.questBoostFrom", { percent: formatExact(percent), value: QUEST_BONUS_HOLDERS[source] }),
    fragmentRewardShort: ({ min, max }: { min: number; max: number }) =>
      min === max
        ? message("kit.DAY_BANNER.fragmentRewardShort", { max: formatExact(max) })
        : min > 0
          ? message("kit.DAY_BANNER.fragmentRewardShort.2", { min: formatExact(min), max: formatExact(max) })
          : message("kit.DAY_BANNER.fragmentRewardShort.3", { max: formatExact(max) }),
    questFragmentDrip: (drip: { min: number; max: number }) =>
      message("kit.DAY_BANNER.questFragmentDrip", { drip: DAY_BANNER_WORDS.fragmentReward(drip) }),
    storageOverflow: (lost: QuestRewardOverflow) =>
      message("kit.DAY_BANNER.storageOverflow", { lost: lostReward(lost) }),
    upgradeBeforeClaim: (level: string, lost: QuestRewardOverflow) =>
      message("kit.DAY_BANNER.upgradeBeforeClaim", {
        level: CASTLE_UPGRADE_WORDS.upgradeTo(level),
        lost: lostReward(lost),
      }),
  } as const;
  const firstFightLine = (attacks: number | null | undefined): string => {
    if (attacks === null) return message("kit.firstFightLine");
    return attacks === undefined
      ? ""
      : message("kit.firstFightLine.2", { attacks: formatCount(attacks, COUNT_WORDS.attack) });
  };
  const FIRST_FIGHT_PRESS = {
    army: message("kit.FIRST_FIGHT_PRESS.army"),
    enemy: message("kit.FIRST_FIGHT_PRESS.enemy"),
  } as const;
  const firstFightNextPress = ({ firstFight }: OpeningRules): string => {
    if (!firstFight) return "";
    if (firstFight.attacks === null) return firstFightLine(null);
    return FIRST_FIGHT_PRESS[firstFight.isArmyPicked ? "enemy" : "army"];
  };
  const VEIL_NEEDS = {
    castle: message("kit.VEIL_NEEDS.castle"),
    army: message("kit.VEIL_NEEDS.army"),
  } as const;
  const spireSight = ({ veil }: OpeningRules): string => {
    if (!veil?.boss) return "";
    return "needs" in veil.boss ? VEIL_NEEDS[veil.boss.needs] : firstFightLine(veil.boss.attacks);
  };
  const spireLine = (rules: OpeningRules): string => {
    const guards = message("kit.spireLine.guards", { value: formatExact(rules.spireDepthFactor) });
    return typeof rules.veil?.boss?.attacks === "number" ? message("kit.spireLine", { guards }) : guards;
  };
  const BUILD_A_FARM = message("kit.BUILD_A_FARM");
  const wheatLine = ({ wheat }: OpeningRules): string => {
    if (!wheat) return "";
    const { farm } = wheat;
    if (farm.kind === "payable") return message("kit.wheatLine", { WHEAT, BUILD_A_FARM });
    if (farm.kind === "waiting") return message("kit.wheatLine.2", { value: formatDuration(farm.seconds) });
    return farm.count === 1
      ? message("kit.wheatLine.3", { WHEAT, value: formatRate(farm.perSecond) })
      : message("kit.wheatLine.4", { WHEAT, value: formatRate(farm.perSecond) });
  };
  const ownAspectLabel = (aspect: AspectId | undefined): string => (aspect !== undefined ? aspectName(aspect) : "");
  const dayName = (day: number | string | undefined): string =>
    message("kit.dayName", { DAY, value: day ?? sharedWords.unknown });
  const GAME_GUIDE = message("kit.OPENING.overviewLabel");
  const LESSON_DOORS = {
    guide: () => GAME_GUIDE,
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
  const throughDoors = (path: readonly LessonDoor[], says: LessonPath["says"]): LessonPath => ({ path, says });
  const PRESS_DEPLOY = throughDoors([LESSON_DOORS.deploy], (deploy) => message("kit.PRESS_DEPLOY", { deploy }));
  const SELECT_AN_ARMY_FOR_RELICS = message("kit.SELECT_AN_ARMY_FOR_RELICS");
  const OPENING_WORDS = {
    tutorial: message("kit.OPENING.tutorial"),
    overviewLabel: GAME_GUIDE,
    start: message("kit.OPENING.start"),
    collapse: message("kit.OPENING.collapse"),
    resume: message("kit.OPENING.resume"),
    pause: message("kit.OPENING.pause"),
    step: DAY_BANNER_WORDS.fractionFull,
    pickArmy: message("kit.OPENING.pickArmy"),
    explorePicked: {
      phone: message("kit.OPENING.explorePicked.phone"),
      desktop: message("kit.OPENING.explorePicked.desktop"),
    },
    overview: {
      wheat: { title: WHEAT, line: message("kit.OPENING.overview.wheat.line") },
      essence: { title: RESEARCH, line: message("kit.OPENING.overview.essence.line") },
      spire: { title: VEIL_BOSS, line: message("kit.OPENING.overview.spire.line") },
    },
    path: {
      economy: { title: message("kit.OPENING.path.economy.title"), line: message("kit.OPENING.path.economy.line") },
      orders: { title: message("kit.OPENING.path.orders.title"), line: message("kit.OPENING.path.orders.line") },
      fight: { title: message("kit.OPENING.path.fight.title"), line: message("kit.OPENING.path.fight.line") },
      reset: { title: message("kit.OPENING.path.reset.title"), line: message("kit.OPENING.path.reset.line") },
      city: { title: message("kit.OPENING.path.city.title"), line: message("kit.OPENING.path.city.line") },
      range: { title: message("kit.OPENING.path.range.title"), line: message("kit.OPENING.path.range.line") },
      scouts: { title: message("kit.OPENING.path.scouts.title"), line: message("kit.OPENING.path.scouts.line") },
      upgrade: { title: message("kit.OPENING.path.upgrade.title"), line: message("kit.OPENING.path.upgrade.line") },
      oath: {
        title: message("kit.OPENING.path.oath.title"),
        line: message("kit.OPENING.path.oath.line", { wraith: sharedWords.beastNames.wraith }),
      },
      supply: { title: message("kit.OPENING.path.supply.title"), line: message("kit.OPENING.path.supply.line") },
      training: { title: message("kit.OPENING.path.training.title"), line: message("kit.OPENING.path.training.line") },
      well: { title: message("kit.OPENING.path.well.title"), line: message("kit.OPENING.path.well.line") },
      relic: { title: message("kit.OPENING.path.relic.title"), line: message("kit.OPENING.path.relic.line") },
      kingdom: { title: message("kit.OPENING.path.kingdom.title"), line: message("kit.OPENING.path.kingdom.line") },
      lore: { title: message("kit.OPENING.path.lore.title"), line: message("kit.OPENING.path.lore.line") },
    },
    titles: {
      "season0-welcome": () => message("kit.OPENING.titles.season0-welcome"),
      oath: () => message("kit.OPENING.titles.oath"),
      "day-end": (rules: OpeningRules) =>
        rules.dayLeftSeconds !== undefined
          ? message("kit.OPENING.titles.day-end", { value: dayLength(rules.dayLeftSeconds) })
          : message("kit.OPENING.titles.day-end.2"),
      spire: () => VEIL_BOSS,
      quest: () => message("kit.OPENING.titles.quest"),
      "daily-quest": () => message("kit.OPENING.titles.daily-quest"),
      essence: () => message("kit.OPENING.titles.essence"),
      shop: () => message("kit.OPENING.titles.shop", { sharedWords_ancientSeal_one: sharedWords.ancientSeal.one }),
      relic: () => message("kit.OPENING.titles.relic"),
      "well-lore": () => message("kit.OPENING.titles.well-lore"),
      "shrine-lore": () => message("kit.OPENING.titles.shrine-lore"),
      city: () => message("kit.OPENING.titles.city"),
      barracks: () => message("kit.OPENING.titles.barracks"),
      deploy: () => message("kit.OPENING.titles.deploy"),
      explore: () => message("kit.OPENING.titles.explore"),
      attack: () => message("kit.OPENING.titles.attack"),
      wheat: ({ wheat }: OpeningRules) =>
        wheat?.level === "out"
          ? message("kit.OPENING.titles.wheat", { WHEAT })
          : message("kit.OPENING.titles.wheat.2", { WHEAT }),
    },
    lines: {
      "season0-welcome": (rules: OpeningRules) =>
        message("kit.OPENING.lines.season0-welcome", {
          FACTION_other: FACTION.other,
          DEEP,
          value: ownAspectLabel(rules.ownAspect),
        }),
      oath: () => message("kit.OPENING.lines.oath", { sharedWords_beastNames_wraith: sharedWords.beastNames.wraith }),
      "day-end": () => message("kit.OPENING.lines.day-end"),
      spire: spireLine,
      quest: (rules: OpeningRules) =>
        message("kit.OPENING.lines.quest", { value: formatExact(rules.questRenownPercent) }),
      "daily-quest": () => message("kit.OPENING.lines.daily-quest"),
      essence: () => message("kit.OPENING.lines.essence"),
      shop: (rules: OpeningRules) =>
        message("kit.OPENING.lines.shop", {
          value: formatRate(rules.staminaPerSecond),
          value2: formatCount(rules.staminaRefillFragments, sharedWords.fragments),
          sharedWords_ancientSeal_one: sharedWords.ancientSeal.one,
        }),
      relic: (rules: OpeningRules) =>
        message("kit.OPENING.lines.relic", { value: formatAmount(rules.relicMinutesPerTier), ARMY_RELIC_SLOTS }),
      "well-lore": () => message("kit.OPENING.lines.well-lore"),
      "shrine-lore": () => message("kit.OPENING.lines.shrine-lore"),
      city: (rules: OpeningRules) =>
        message("kit.OPENING.lines.city", {
          value: formatAmount(rules.scoutExploreStamina),
          value2: formatAmount(rules.exploreStamina),
        }),
      barracks: (rules: OpeningRules) =>
        message("kit.OPENING.lines.barracks", { value: formatRate(rules.knightsPerSecond) }),
      deploy: (rules: OpeningRules) =>
        message("kit.OPENING.lines.deploy", { value: formatExact(rules.troopsAtHome), value2: layerName(0) }),
      explore: () => message("kit.OPENING.lines.explore"),
      attack: firstFightNextPress,
      wheat: wheatLine,
    },
    actions: {
      "season0-welcome": {
        phone: throughDoors([LESSON_DOORS.menu, LESSON_DOORS.season], (menu, season) =>
          message("kit.OPENING.actions.season0-welcome.phone", { menu, season }),
        ),
        desktop: throughDoors([LESSON_DOORS.season], (season) =>
          message("kit.OPENING.actions.season0-welcome.desktop", { season }),
        ),
      },
      oath: message("kit.OPENING.actions.oath"),
      "day-end": message("kit.OPENING.actions.day-end"),
      spire: message("kit.OPENING.actions.spire"),
      quest: {
        phone: throughDoors([LESSON_DOORS.day], (day) => message("kit.OPENING.actions.quest.phone", { day })),
        desktop: throughDoors([LESSON_DOORS.quest], (quest) => message("kit.OPENING.actions.quest.desktop", { quest })),
      },
      "daily-quest": {
        phone: throughDoors([LESSON_DOORS.day], (day) => message("kit.OPENING.actions.daily-quest.phone", { day })),
        desktop: throughDoors([LESSON_DOORS.quest], (quest) =>
          message("kit.OPENING.actions.daily-quest.desktop", { quest }),
        ),
      },
      essence: {
        phone: throughDoors([LESSON_DOORS.menu, LESSON_DOORS.research], (menu, research) =>
          message("kit.OPENING.actions.essence.phone", { menu, research }),
        ),
        desktop: throughDoors([LESSON_DOORS.research], (research) =>
          message("kit.OPENING.actions.essence.desktop", { research }),
        ),
      },
      shop: {
        phone: throughDoors([LESSON_DOORS.menu, LESSON_DOORS.shop], (menu, shop) =>
          message("kit.OPENING.actions.shop.phone", { menu, shop }),
        ),
        desktop: throughDoors([LESSON_DOORS.shop], (shop) => message("kit.OPENING.actions.shop.desktop", { shop })),
      },
      relic: {
        phone: message("kit.OPENING.actions.relic.phone"),
        desktop: SELECT_AN_ARMY_FOR_RELICS,
      },
      "well-lore": message("kit.OPENING.actions.well-lore"),
      "shrine-lore": message("kit.OPENING.actions.shrine-lore"),
      city: message("kit.OPENING.actions.city"),
      barracks: message("kit.OPENING.actions.barracks"),
      deploy: PRESS_DEPLOY,
      explore: {
        phone: message("kit.OPENING.actions.explore.phone"),
        desktop: message("kit.OPENING.actions.explore.desktop"),
      },
      attack: {
        phone: message("kit.OPENING.actions.attack.phone"),
        desktop: message("kit.OPENING.actions.attack.desktop"),
      },
    },
    goTo: {
      realm: throughDoors([LESSON_DOORS.realm], (realm) => message("kit.OPENING.goTo.realm", { realm })),
      map: throughDoors([LESSON_DOORS.surface], (surface) => message("kit.OPENING.goTo.map", { surface })),
    },
    doors: LESSON_DOORS,
    sights: {
      attack: firstFightNextPress,
      spire: spireSight,
      wheat: wheatLine,
    },
    folded: { "day-end": [message("kit.OPENING.folded.day-end.0"), message("kit.OPENING.folded.day-end.1")] },
    show: message("kit.OPENING.show"),
    showEnemy: message("kit.OPENING.showEnemy"),
    buildAFarm: BUILD_A_FARM,
    winsIn: firstFightLine,
    nextPress: FIRST_FIGHT_PRESS,
    veilNeeds: VEIL_NEEDS,
    completed: {
      "season0-welcome": {
        title: message("kit.OPENING.completed.season0-welcome.title"),
        line: message("kit.OPENING.completed.season0-welcome.line", {
          FRONTIER_SEASON: sharedWords.seasonName(FRONTIER_SEASON),
        }),
      },
      barracks: {
        title: message("kit.OPENING.completed.barracks.title"),
        line: message("kit.OPENING.completed.barracks.line"),
      },
      deploy: {
        title: message("kit.OPENING.completed.deploy.title"),
        line: message("kit.OPENING.completed.deploy.line", { value: layerName(0) }),
      },
      explore: {
        title: message("kit.OPENING.completed.explore.title"),
        line: ({ firstFight }: OpeningRules) =>
          firstFight?.attacks === null ? firstFightLine(null) : message("kit.OPENING.completed.explore.line"),
      },
      attack: {
        title: message("kit.OPENING.completed.attack.title"),
        line: throughDoors([LESSON_DOORS.day, LESSON_DOORS.guide], (day, guide) =>
          message("kit.OPENING.completed.attack.line", { day, guide }),
        ),
      },
      oath: { title: message("kit.OPENING.completed.oath.title"), line: message("kit.OPENING.completed.oath.line") },
      "daily-quest": {
        title: message("kit.OPENING.completed.daily-quest.title"),
        line: message("kit.OPENING.completed.daily-quest.line"),
      },
      quest: { title: message("kit.OPENING.completed.quest.title"), line: message("kit.OPENING.completed.quest.line") },
      essence: {
        title: message("kit.OPENING.completed.essence.title"),
        line: message("kit.OPENING.completed.essence.line", { UPGRADE }),
      },
      "day-end": {
        title: message("kit.OPENING.completed.day-end.title"),
        line: {
          phone: throughDoors([LESSON_DOORS.day], (day) =>
            message("kit.OPENING.completed.day-end.line.phone", { day, TODAY }),
          ),
          desktop: throughDoors([LESSON_DOORS.day], (day) =>
            message("kit.OPENING.completed.day-end.line.desktop", { day, TODAY }),
          ),
        },
      },
      shop: {
        title: message("kit.OPENING.completed.shop.title"),
        line: message("kit.OPENING.completed.shop.line", { sharedWords_ancientSeal_one: sharedWords.ancientSeal.one }),
      },
      spire: {
        title: message("kit.OPENING.completed.spire.title", { VEIL_BOSS }),
        line: message("kit.OPENING.completed.spire.line"),
      },
      relic: { title: message("kit.OPENING.completed.relic.title"), line: message("kit.OPENING.completed.relic.line") },
    },
    inSheet: {
      barracks: (rules: OpeningRules) =>
        message("kit.OPENING.inSheet.barracks", { value: formatRate(rules.knightsPerSecond) }),
      deploy: () => message("kit.OPENING.inSheet.deploy", { DEPLOY }),
    },
    showLesson: message("kit.OPENING.showLesson"),
    completedLabel: message("kit.OPENING.completedLabel"),
    skipTutorial: message("kit.OPENING.skipTutorial"),
    skipFinal: message("kit.OPENING.skipFinal", { guide: GAME_GUIDE, today: TODAY }),
    keepTutorial: message("kit.OPENING.keepTutorial"),
    alertOffer: message("kit.OPENING.alertOffer", { DEEP }),
    alertOn: message("kit.OPENING.alertOn"),
    alertRetry: message("kit.OPENING.alertRetry"),
    alertDecline: NOT_NOW,
    alertProblem: {
      preferences: message("kit.OPENING.alertProblem.preferences"),
      device: message("kit.OPENING.alertProblem.device"),
      blocked: message("kit.OPENING.alertProblem.blocked"),
      install: message("kit.OPENING.alertProblem.install"),
      unavailable: message("kit.OPENING.alertProblem.unavailable"),
    },
    week: message("kit.OPENING.week"),
    weekDay: (day: number, quest: string) => message("kit.OPENING.weekDay", { day: formatExact(day), quest }),
  } as const;
  const ASPECT_PAGE_WORDS = {
    race: message("kit.ASPECT_PAGE.race"),
    goToDeep: message("kit.ASPECT_PAGE.goToDeep", { DEEP }),
    deepOpensAt: (rule: string) => message("kit.ASPECT_PAGE.deepOpensAt", { DEEP, rule }),
    height: (height: number, finish: number) =>
      message("kit.ASPECT_PAGE.height", { height: formatExact(height), finish: formatExact(finish) }),
    won: (aspect: string) => message("kit.ASPECT_PAGE.won", { aspect, WON_THE_SEASON }),
    noFinisher: message("kit.ASPECT_PAGE.noFinisher", { FACTION_one: FACTION.one, WON_THE_SEASON }),
    glory: message("kit.ASPECT_PAGE.glory"),
  } as const;
  const altarCharge = (charge: number, threshold: number) =>
    message("kit.altarCharge", { charge: formatExact(charge), threshold: formatExact(threshold) });
  const raceProgress = (height: number) => message("kit.raceProgress", { height: formatExact(height) });
  const SEASON_BOARD_WORDS = {
    title: message("kit.SEASON_BOARD.title", { FRONTIER_SEASON: sharedWords.seasonName(FRONTIER_SEASON) }),
    phoneTitle: sharedWords.seasonName(FRONTIER_SEASON),
    noRace: message("kit.SEASON_BOARD.noRace"),
    altar: BOON_BAR,
    altarCharge,
    altarLine: (charge: number, threshold: number) =>
      message("kit.SEASON_BOARD.altarLine", { BOON_BAR, charge: altarCharge(charge, threshold) }),
    effectsLoading: message("kit.SEASON_BOARD.effectsLoading"),
    progress: raceProgress,
    begins: message("kit.SEASON_BOARD.begins"),
    leads: (aspect: string) => message("kit.SEASON_BOARD.leads", { aspect }),
    yourPlaceOf: (place: string, players: string) => message("kit.SEASON_BOARD.yourPlaceOf", { place, players }),
    wonSeason: (who: string, season: string) => message("kit.SEASON_BOARD.wonSeason", { who, season }),
    wonThe: (who: string, what: string) => message("kit.SEASON_BOARD.wonThe", { who, what }),
    progressAhead: (ahead: number, of: string) =>
      message("kit.SEASON_BOARD.progressAhead", { ahead: formatExact(ahead), of }),
    sitesAhead: (ahead: number) => message("kit.SEASON_BOARD.sitesAhead", { ahead: formatExact(ahead) }),
    sites: (count: number) => message("kit.SEASON_BOARD.sites", { count: formatExact(count) }),
    best: message("kit.SEASON_BOARD.best"),
    byGlory: (players: string) => message("kit.SEASON_BOARD.byGlory", { players }),
    bySites: (players: string) => message("kit.SEASON_BOARD.bySites", { players }),
    paid: message("kit.SEASON_BOARD.paid"),
    paidTo: (players: string) => message("kit.SEASON_BOARD.paidTo", { players }),
    firstTo: (finish: number) =>
      message("kit.SEASON_BOARD.firstTo", { FACTION_one: FACTION.one, finish: raceProgress(finish) }),
    raise: message("kit.SEASON_BOARD.raise", { DEEP }),
    player: PLAYER,
  } as const;
  const RESEARCHING = message("kit.RESEARCHING");
  const BUILDING = message("kit.BUILDING");
  const UPGRADING = message("kit.UPGRADING");
  const BUILDING_FIGURES = {
    deleteFailed: message("kit.BUILDING_FIGURES.deleteFailed"),
    castleMakes: (noun: string) => message("kit.BUILDING_FIGURES.castleMakes", { noun }),
    standing: (count: number) => formatCount(count, COUNT_WORDS.building),
  } as const;
  const MINIMUM = message("kit.MINIMUM");
  const MAXIMUM = message("kit.MAXIMUM");
  const startsOn = (army: string, bar: string, fresh: boolean) =>
    fresh ? message("kit.startsOn", { army, bar, STAMINA }) : message("kit.startsOn.2", { army, bar, STAMINA });
  const HEADLINE_EYEBROWS = {
    "realm-fall": message("kit.HEADLINE_EYEBROWS.realm-fall"),
    "hyper-capture": message("kit.HEADLINE_EYEBROWS.hyper-capture"),
    elimination: message("kit.HEADLINE_EYEBROWS.elimination"),
    "game-start": message("kit.HEADLINE_EYEBROWS.game-start"),
    "five-min-warning": message("kit.HEADLINE_EYEBROWS.five-min-warning"),
    "t3-building": message("kit.HEADLINE_EYEBROWS.t3-building"),
  } as const;
  const HEADLINE_WORDS = {
    aHyperstructure: message("kit.HEADLINE.aHyperstructure"),
    aStructure: message("kit.HEADLINE.aStructure"),
    you: message("kit.HEADLINE.you"),
    took: (structure: string) => message("kit.HEADLINE.took", { structure }),
    hyperstructureSeized: message("kit.HEADLINE.hyperstructureSeized"),
    realmCaptured: message("kit.HEADLINE.realmCaptured"),
    realmLost: message("kit.HEADLINE.realmLost"),
    realmFalls: message("kit.HEADLINE.realmFalls"),
    aRealm: message("kit.HEADLINE.aRealm"),
    tierThreeTitle: message("kit.HEADLINE.tierThreeTitle"),
    tierThreeLine: (realm: string, building: string) => message("kit.HEADLINE.tierThreeLine", { realm, building }),
    gameBegun: message("kit.HEADLINE.gameBegun"),
  } as const;
  const DEEP_CAPTURE_WORDS = {
    eyebrow: (aspect: string) => message("kit.DEEP_CAPTURE.eyebrow", { DEEP, aspect }),
    siteLost: message("kit.DEEP_CAPTURE.siteLost", { DEEP }),
    taken: (site: string) => message("kit.DEEP_CAPTURE.taken", { site }),
    seized: (site: string) => message("kit.DEEP_CAPTURE.seized", { site }),
    lost: (site: string) => message("kit.DEEP_CAPTURE.lost", { site }),
    sentence: (line: string) => message("kit.DEEP_CAPTURE.sentence", { line }),
  };
  const NEW_ARMY = message("kit.NEW_ARMY");
  const DEPLOY = message("kit.DEPLOY");
  const NO_TROOPS_AT_HOME = message("kit.NO_TROOPS_AT_HOME");
  const noTroopsUntil = (wait: string) => message("kit.noTroopsUntil", { NO_TROOPS_AT_HOME, wait: inTime(wait) });
  const NO_OPEN_TILE = message("kit.NO_OPEN_TILE");
  const wheatForOnly = (troops: string, of: string) => message("kit.wheatForOnly", { WHEAT, troops, of });
  const maxKeepsWheat = (wheat: string, explores: number) =>
    message("kit.maxKeepsWheat", {
      wheat,
      explores: formatCount(explores, {
        one: message("kit.maxKeepsWheat.one"),
        ...otherForms("kit.maxKeepsWheat.other"),
      }),
    });
  const GET_WHEAT = message("kit.GET_WHEAT", { WHEAT });
  const DEPLOYING = message("kit.DEPLOYING");
  const DEPLOY_WORDS = {
    troopType: message("kit.DEPLOY.troopType"),
    slot: message("kit.DEPLOY.slot"),
    howMany: (troop: string) => message("kit.DEPLOY.howMany", { troop }),
    deployCount: (count: number) => message("kit.DEPLOY.deployCount", { DEPLOY, count: formatExact(count) }),
    deployFailed: message("kit.DEPLOY.deployFailed"),
    ofMost: (most: number, fit: boolean) =>
      fit
        ? message("kit.DEPLOY.ofMost", { most: formatExact(most) })
        : message("kit.DEPLOY.ofMost.2", { most: formatExact(most) }),
    stack: (troops: string, held: string) => message("kit.DEPLOY.stack", { troops, held }),
    noneHeld: message("kit.DEPLOY.noneHeld"),
    keptOaths: (count: number) => (count === 1 ? message("kit.DEPLOY.keptOaths") : message("kit.DEPLOY.keptOaths.2")),
    createAttackArmy: message("kit.DEPLOY.createAttackArmy"),
    createDefenseArmy: message("kit.DEPLOY.createDefenseArmy"),
  } as const;
  const COMBAT_MARK_WORDS = sharedWords.combatClass satisfies Record<CombatMark, string>;
  const lessPercent = (cut: number) => formatPercent(cut / 100);
  const STRIKE_RULE_WORDS = {
    blade: message("kit.STRIKE_RULE.blade", { COMBAT_MARK_WORDS_bow: COMBAT_MARK_WORDS.bow }),
    bow: message("kit.STRIKE_RULE.bow", { COMBAT_MARK_WORDS_blade: COMBAT_MARK_WORDS.blade }),
  } as const satisfies Record<CombatMark, string>;
  const scoutRevealLine = (figures: TroopFigures) =>
    message("kit.scoutRevealLine", { value: formatExact(figures.scoutReveal) });
  const damageCutOf = (cut: Exclude<TroopTraits["damageCut"], null>, figures: TroopFigures) =>
    cut === "archer" ? figures.archerCut : figures.scoutCut;
  const reducedDamageLine = (cut: Exclude<TroopTraits["damageCut"], null>, figures: TroopFigures) =>
    message("kit.reducedDamageLine", { value: lessPercent(damageCutOf(cut, figures)) });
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
    blade: message("kit.BEAST_MARK_TIPS.blade", {
      COMBAT_MARK_WORDS_blade: COMBAT_MARK_WORDS.blade,
      STRIKE_RULE_WORDS_blade: STRIKE_RULE_WORDS.blade,
    }),
    bow: message("kit.BEAST_MARK_TIPS.bow", {
      COMBAT_MARK_WORDS_bow: COMBAT_MARK_WORDS.bow,
      STRIKE_RULE_WORDS_bow: STRIKE_RULE_WORDS.bow,
    }),
  } as const satisfies Record<CombatMark, string>;
  const ARMY_INSPECT_WORDS = {
    relation: {
      ally: message("kit.ARMY_INSPECT.relation.ally"),
      enemy: message("kit.ARMY_INSPECT.relation.enemy"),
    },
    openOathSlot: message("kit.ARMY_INSPECT.openOathSlot"),
  } as const;
  const UNIT_DETAILS_WORDS = {
    role: {
      player: message("kit.UNIT_DETAILS.role.player"),
      ownGuard: message("kit.UNIT_DETAILS.role.ownGuard"),
      allyGuard: message("kit.UNIT_DETAILS.role.allyGuard"),
      beast: message("kit.UNIT_DETAILS.role.beast"),
      deepBeast: message("kit.UNIT_DETAILS.role.deepBeast", { DEEP }),
      enemyGuard: message("kit.UNIT_DETAILS.role.enemyGuard"),
      enemyArmy: message("kit.UNIT_DETAILS.role.enemyArmy"),
    },
    classUnit: (mark: CombatMark) => message("kit.UNIT_DETAILS.classUnit", { value: COMBAT_MARK_WORDS[mark] }),
    classGuard: (mark: CombatMark) => message("kit.UNIT_DETAILS.classGuard", { value: COMBAT_MARK_WORDS[mark] }),
    headline: ({ scout }: TroopTraits, figures: TroopFigures): string | undefined =>
      scout ? scoutRevealLine(figures) : undefined,
    strikeRule: STRIKE_RULE_WORDS,
    rows: {
      damage: message("kit.UNIT_DETAILS.rows.damage"),
      revealStamina: message("kit.UNIT_DETAILS.rows.revealStamina"),
      attackStamina: message("kit.UNIT_DETAILS.rows.attackStamina"),
      trainedAt: message("kit.UNIT_DETAILS.rows.trainedAt"),
      strength: message("kit.UNIT_DETAILS.rows.strength"),
      matchup: message("kit.UNIT_DETAILS.rows.matchup"),
      share: message("kit.UNIT_DETAILS.rows.share"),
      timeLeft: message("kit.UNIT_DETAILS.rows.timeLeft"),
      poison: DEEP_WORDS.poisonTitle,
    },
    oaths: message("kit.UNIT_DETAILS.oaths"),
    noOaths: message("kit.UNIT_DETAILS.noOaths"),
    relics: message("kit.UNIT_DETAILS.relics"),
    noRelics: message("kit.UNIT_DETAILS.noRelics"),
    staminaPerTile: (cost: number) => message("kit.UNIT_DETAILS.staminaPerTile", { cost: formatExact(cost) }),
    staminaCost: (cost: number) => message("kit.UNIT_DETAILS.staminaCost", { cost: formatExact(cost) }),
    matchup: {
      attacker: message("kit.UNIT_DETAILS.matchup.attacker"),
      defender: message("kit.UNIT_DETAILS.matchup.defender"),
      simultaneous: message("kit.UNIT_DETAILS.matchup.simultaneous"),
    },
    inspectLabel: (name: string) => message("kit.UNIT_DETAILS.inspectLabel", { name }),
  } as const;
  const SIZE_ROW = { fewer: message("kit.SIZE_ROW.fewer"), more: message("kit.SIZE_ROW.more"), max: MAX } as const;
  const STEPPER_WORDS = {
    fewer: (label: string) => message("kit.STEPPER.fewer", { label }),
    more: (label: string) => message("kit.STEPPER.more", { label }),
  } as const;
  const TRANSFER_ROW_WORDS = {
    held: (amount: string) => message("kit.TRANSFER_ROW.held", { amount }),
    share: (name: string) => message("kit.TRANSFER_ROW.share", { name }),
    total: (name: string) => message("kit.TRANSFER_ROW.total", { name }),
  } as const;
  const BUILD = message("kit.BUILD");
  const buildCount = (count: number) =>
    count > 1 ? message("kit.buildCount", { BUILD, count: formatExact(count) }) : BUILD;
  const UNLOCKED = message("kit.UNLOCKED");
  const BUILD_GROUPS = {
    economy: message("kit.BUILD_GROUPS.economy"),
    army: message("kit.BUILD_GROUPS.army"),
    places: message("kit.BUILD_GROUPS.places"),
  } as const;
  const requiresRank = (rank: string) => message("kit.requiresRank", { rank });
  const plotsUsed = (used: number, total: number) => message("kit.plotsUsed", { used, total });
  const armiesHere = (count: number) => formatCount(count, COUNT_WORDS.army);
  const FREE = message("kit.FREE");
  const ARMY = message("kit.ARMY");
  const MERGE_TROOPS = message("kit.MERGE_TROOPS");
  const TRANSFER_TROOPS = {
    title: MERGE_TROOPS,
    waiting: message("kit.TRANSFER_TROOPS.waiting"),
    merge: MERGE_TROOPS,
    mergeQuestion: (count: number, army: string) =>
      message("kit.TRANSFER_TROOPS.mergeQuestion", { count: formatExact(count), army }),
    ends: message("kit.TRANSFER_TROOPS.ends"),
    oaths: (names: string) => message("kit.TRANSFER_TROOPS.oaths", { names }),
    stamina: (level: number) => message("kit.TRANSFER_TROOPS.stamina", { level: formatExact(level) }),
    oathReady: message("kit.TRANSFER_TROOPS.oathReady"),
    sourceNowEnds: (count: number) => message("kit.TRANSFER_TROOPS.sourceNowEnds", { count: formatExact(count) }),
    changed: message("kit.TRANSFER_TROOPS.changed"),
    noAnswer: message("kit.TRANSFER_TROOPS.noAnswer"),
    deepSite: message("kit.TRANSFER_TROOPS.deepSite"),
    army: message("kit.TRANSFER_TROOPS.army"),
    noTroops: (body: string, refused: boolean) =>
      refused ? message("kit.TRANSFER_TROOPS.noTroops", { body }) : message("kit.TRANSFER_TROOPS.noTroops.2", { body }),
    amount: (from: string, to: string) => message("kit.TRANSFER_TROOPS.amount", { from, to }),
    pick: message("kit.TRANSFER_TROOPS.pick"),
    move: (count: number) => message("kit.TRANSFER_TROOPS.move", { count: formatAmount(count) }),
    sending: message("kit.TRANSFER_TROOPS.sending"),
    cap: (cap: number) => message("kit.TRANSFER_TROOPS.cap", { cap: formatAmount(cap) }),
    unalike: (picked: string, tapped: string) => message("kit.TRANSFER_TROOPS.unalike", { picked, tapped }),
    failed: message("kit.TRANSFER_TROOPS.failed"),
  } as const;
  const REINFORCE = {
    verb: message("kit.REINFORCE.verb"),
    verbAmount: (amount: string) => message("kit.REINFORCE.verbAmount", { amount }),
    title: (army: string) => message("kit.REINFORCE.title", { army }),
    stockReady: (amount: string) => message("kit.REINFORCE.stockReady", { amount }),
    sending: message("kit.REINFORCE.sending"),
    failed: message("kit.REINFORCE.failed"),
  } as const;
  const ARMIES = message("kit.ARMIES");
  const ARMY_SLOT_WORDS = {
    title: message("kit.ARMY_SLOT.title"),
    count: (active: number, allowed: number) => message("kit.ARMY_SLOT.count", { active, allowed }),
    open: (slot: number) => message("kit.ARMY_SLOT.open", { slot }),
  } as const;
  const STORE_MAKERS = {
    buildings: (count: string, total: string) => message("kit.STORE_MAKERS.buildings", { count, total }),
    castle: (rate: string) => message("kit.STORE_MAKERS.castle", { CASTLE, rate }),
  };
  const ORDER_REFUSAL_WORDS = {
    "off-limits": ATTACK_REFUSAL_WORDS["target-must-be-unowned"],
    "no-attack": ATTACK_REFUSAL_WORDS["no-attack"],
    allied: ATTACK_REFUSAL_WORDS.allied,
    "no-transfer": message("kit.ORDER_REFUSAL.no-transfer"),
    occupied: message("kit.ORDER_REFUSAL.occupied"),
    "too-far": message("kit.ORDER_REFUSAL.too-far"),
  } as const;
  const REVEALS = message("kit.REVEALS");
  const YOU = message("kit.YOU");
  const RESULT_WORDS = {
    points: message("kit.RESULT.points"),
    counting: message("kit.RESULT.counting"),
    sitesCleared: message("kit.RESULT.sitesCleared"),
    chests: message("kit.RESULT.chests"),
    deepest: message("kit.RESULT.deepest"),
  } as const;
  const RECAP_WORDS = {
    ofRealms: (field: string) => message("kit.RECAP.ofRealms", { field }),
    ofAspectRealms: (field: string, aspect: string) => message("kit.RECAP.ofAspectRealms", { field, aspect }),
    prize: message("kit.RECAP.prize"),
    season: message("kit.RECAP.season"),
    heightAdded: message("kit.RECAP.heightAdded"),
    battles: message("kit.RECAP.battles"),
    tiles: message("kit.RECAP.tiles"),
    quests: message("kit.RECAP.quests"),
    realm: message("kit.RECAP.realm"),
    atLeast: (count: string) => message("kit.RECAP.atLeast", { count }),
    tookTheSeason: WON_THE_SEASON,
  } as const;
  const SHARE_WORDS = {
    copy: message("kit.SHARE.copy"),
    copied: message("kit.SHARE.copied"),
    save: message("kit.SHARE.save"),
    saved: message("kit.SHARE.saved"),
    post: message("kit.SHARE.post"),
    copyHint: message("kit.SHARE.copyHint"),
    saveHint: message("kit.SHARE.saveHint"),
    making: message("kit.SHARE.making"),
    failed: message("kit.SHARE.failed"),
    share: message("kit.SHARE.share"),
    shareFailed: message("kit.SHARE.shareFailed"),
  } as const;
  const DAY_SHARE_WORDS = {
    share: message("kit.DAY_SHARE.share"),
    rank: message("kit.DAY_SHARE.rank"),
    fileName: (day: number) => message("kit.DAY_SHARE.fileName", { day }),
    playFree: message("kit.DAY_SHARE.playFree"),
    best: {
      clear: (site: string) => message("kit.DAY_SHARE.best.clear", { site }),
      reveals: (count: string) => message("kit.DAY_SHARE.best.reveals", { count }),
    },
    guardBeaten: (troops: string) => message("kit.DAY_SHARE.guardBeaten", { troops }),
    brought: (visits: string, joined: string) => message("kit.DAY_SHARE.brought", { visits, joined }),
  } as const;
  const YOUR_FRIENDS = message("kit.YOUR_FRIENDS");
  const REFERRALS_WORDS = {
    invite: message("kit.REFERRALS.invite"),
    yourCode: message("kit.REFERRALS.yourCode"),
    reward: message("kit.REFERRALS.reward", { FRIEND_REWARD, VEIL_BOSS }),
    startsIn: (aspect: string) => message("kit.REFERRALS.startsIn", { aspect }),
    picksAspect: message("kit.REFERRALS.picksAspect", { FACTION_one: FACTION.one }),
    friends: YOUR_FRIENDS,
    earned: (fragments: number, friends: number) =>
      message("kit.REFERRALS.earned", {
        fragments: formatCount(fragments, sharedWords.fragments),
        friends: formatCount(friends, {
          one: message("kit.REFERRALS.earned.one"),
          ...otherForms("kit.REFERRALS.earned.other"),
        }),
      }),
    noFriends: message("kit.REFERRALS.noFriends"),
    unnamed: message("kit.REFERRALS.unnamed"),
    states: {
      joined: message("kit.REFERRALS.states.joined"),
      reached: message("kit.REFERRALS.states.reached", { VEIL_BOSS }),
      paid: message("kit.REFERRALS.states.paid"),
    } satisfies Record<InvitedFriendState, string>,
    leaderReward: message("kit.REFERRALS.leaderReward", {
      value: formatExact(FRIEND_FRAGMENTS + LEADER_EXTRA_FRAGMENTS),
      sharedWords_fragments_other: sharedWords.fragments.other,
      VEIL_BOSS,
    }),
  } as const;
  const SHARED_LINK_WORDS = {
    title: SHARED_MOMENT_WORDS.title,
    pitch: SHARED_MOMENT_WORDS.pitch,
    unknown: message("kit.SHARED_LINK.unknown"),
    invites: (name: string | null) => message("kit.SHARED_LINK.invites", { name: sharerName(name) }),
    pickAspect: message("kit.SHARED_LINK.pickAspect", { FACTION_one: FACTION.one }),
    invitedTo: (name: string | null, aspect: string) =>
      message("kit.SHARED_LINK.invitedTo", { name: sharerName(name), aspect }),
    allies: message("kit.SHARED_LINK.allies", { FACTION_one: FACTION.one }),
    friend: sharerName,
    gift: FRIEND_REWARD,
    rewardWhen: message("kit.SHARED_LINK.rewardWhen", { VEIL_BOSS }),
    reward: message("kit.SHARED_LINK.reward", {
      VEIL_BOSS,
      FRIEND_FRAGMENTS: formatCount(FRIEND_FRAGMENTS, sharedWords.fragments),
    }),
  } as const;
  const SEASON_ENDINGS = { lifted: message("kit.SEASON_ENDINGS.lifted") } as const;
  const SEASON_ERROR = message("kit.SEASON_ERROR");
  const DAY_TOTALS_UNKNOWN = message("kit.DAY_TOTALS_UNKNOWN");
  const VISIT = message("kit.VISIT");
  const MINIMAP_WORDS = { show: message("kit.MINIMAP.show"), hide: message("kit.MINIMAP.hide") } as const;
  const LEAVE = message("kit.LEAVE");
  const REFILLING = message("kit.REFILLING");
  const REFILL_FAILED = message("kit.REFILL_FAILED");
  const benefitDuration = (days: number | null): string =>
    days === null
      ? message("kit.benefitDuration")
      : formatCount(days, { one: message("kit.benefitDuration.one"), ...otherForms("kit.benefitDuration.other") });
  const opensAt = (level: RealmLevels) => message("kit.opensAt", { value: sharedWords.realmLevelNames[level] });
  const youHave = (held: number) => message("kit.youHave", { held: formatCount(held, sharedWords.fragments) });
  const SHOP_WORDS = {
    title: message("kit.SHOP.title"),
    fragments: (held: number) =>
      message("kit.SHOP.fragments", {
        sharedWords_fragments_other: sharedWords.fragments.other,
        held: formatExact(held),
      }),
    packCount: (count: number) => message("kit.SHOP.packCount", { count: formatExact(count) }),
    heldCount,
    opened: (name: string) => message("kit.SHOP.opened", { name }),
    sealYours: message("kit.SHOP.sealYours", { sharedWords_ancientSeal_one: sharedWords.ancientSeal.one }),
    sealHolder: message("kit.SHOP.sealHolder", { sharedWords_ancientSeal_one: sharedWords.ancientSeal.one }),
    fragmentsAdded: message("kit.SHOP.fragmentsAdded"),
    collect: message("kit.SHOP.collect"),
    giftOf: (name: string) => message("kit.SHOP.giftOf", { name }),
    giftNote: message("kit.SHOP.giftNote"),
    giftReady: message("kit.SHOP.giftReady"),
    giftCodeOf: (name: string) => message("kit.SHOP.giftCodeOf", { name }),
    done: message("kit.SHOP.done"),
    owned: message("kit.SHOP.owned"),
    itemName: (kind: ShopItemKind) => SHOP_ITEM_WORDS[kind].name,
    itemCount: (kind: ShopItemKind, count: number) =>
      message("kit.SHOP.itemCount", {
        count: formatExact(count),
        SHOP_ITEM_WORDS_kind_name: SHOP_ITEM_WORDS[kind].name,
      }),
    questBonus: (days: number | null) => message("kit.SHOP.questBonus", { days: benefitDuration(days) }),
    questFragments: (days: number | null) =>
      message("kit.SHOP.questFragments", {
        sharedWords_fragments_other: sharedWords.fragments.other,
        days: benefitDuration(days),
      }),
    benefit: (figure: string, label: string) => message("kit.SHOP.benefit", { figure, label }),
    tabs: {
      packs: message("kit.SHOP.tabs.packs"),
      fragments: sharedWords.fragments.other,
      items: message("kit.SHOP.tabs.items"),
    },
    giftsHeading: message("kit.SHOP.giftsHeading"),
    untilOpening: message("kit.SHOP.untilOpening"),
    opensOn: (startsAt: number) => message("kit.SHOP.opensOn", { startsAt: formatDate(startsAt) }),
    saveBadge: (percent: number) => message("kit.SHOP.saveBadge", { percent: formatExact(percent) }),
    items: SHOP_ITEM_WORDS,
    packs: SHOP_PACK_WORDS,
    closesWithBoon: message("kit.SHOP.closesWithBoon"),
    milestonePacks: message("kit.SHOP.milestonePacks"),
    itemDoes: {
      StaminaRefill: message("kit.SHOP.itemDoes.StaminaRefill"),
      OathReroll: SHOP_ITEM_WORDS.OathReroll.detail,
      FillRelics: message("kit.SHOP.itemDoes.FillRelics"),
      Sword: SHOP_ITEM_WORDS.Sword.detail,
      Shield: SHOP_ITEM_WORDS.Shield.detail,
    } satisfies Record<ShopItemKind, string>,
    bonusOf: (days: number | null) =>
      days === null ? message("kit.SHOP.bonusOf") : message("kit.SHOP.bonusOf.2", { days }),
    itemTimes: (kind: ShopItemKind, count: number) =>
      count === 1
        ? SHOP_ITEM_WORDS[kind].name
        : message("kit.SHOP.itemTimes", { SHOP_ITEM_WORDS_kind_name: SHOP_ITEM_WORDS[kind].name, count }),
    listed: (parts: readonly string[]) => parts.join(", "),
    packOpensWhen: {
      City: opensAt(RealmLevels.City),
      Kingdom: opensAt(RealmLevels.Kingdom),
      Empire: opensAt(RealmLevels.Empire),
      Boss: message("kit.SHOP.packOpensWhen.Boss", { VEIL_BOSS }),
      Boon: message("kit.SHOP.packOpensWhen.Boon"),
    } satisfies Record<Exclude<PackForSale, ShopPackId>, string>,
    firstPurchase: {
      title: message("kit.SHOP.firstPurchase.title", { WITH_FIRST_PAYMENT }),
      free: message("kit.SHOP.firstPurchase.free"),
      onItsWay: message("kit.SHOP.firstPurchase.onItsWay"),
      line: message("kit.SHOP.firstPurchase.line", {
        GIFT_ARCHER_NAME,
        value: frontierTroopName(GIFT_ARCHER_SKIN.troop, 1),
        FIRST_PURCHASE_FRAGMENTS: formatCount(FIRST_PURCHASE_FRAGMENTS, sharedWords.fragments),
      }),
    },
    itemFailed: message("kit.SHOP.itemFailed"),
    itemBought: (kind: ShopItemKind) =>
      message("kit.SHOP.itemBought", { SHOP_ITEM_WORDS_kind_name: SHOP_ITEM_WORDS[kind].name }),
    giftPass: message("kit.SHOP.giftPass", { sharedWords_ancientSeal_one: sharedWords.ancientSeal.one }),
    forMe: message("kit.SHOP.forMe"),
    asGift: message("kit.SHOP.asGift"),
    payFragments: (fragments: number) =>
      message("kit.SHOP.payFragments", { fragments: formatCount(fragments, sharedWords.fragments) }),
    gifting: message("kit.SHOP.gifting"),
    giftFailed: message("kit.SHOP.giftFailed", { sharedWords_ancientSeal_one: sharedWords.ancientSeal.one }),
    giftedCodesTitle: message("kit.SHOP.giftedCodesTitle", {
      sharedWords_ancientSeal_one: sharedWords.ancientSeal.one,
    }),
    giftCodeUsed: message("kit.SHOP.giftCodeUsed"),
    copyCode: message("kit.SHOP.copyCode"),
    copyLink: message("kit.SHOP.copyLink"),
    copied: message("kit.SHOP.copied"),
    refillGives: (gain: number) => message("kit.SHOP.refillGives", { gain: formatExact(gain) }),
    itemShort: (kind: ShopItemKind, held: number) =>
      held > 0
        ? message("kit.SHOP.itemShort", {
            SHOP_ITEM_WORDS_kind_short: SHOP_ITEM_WORDS[kind].short,
            held: formatExact(held),
          })
        : message("kit.SHOP.itemShort.2", { kind: wantedItem(kind) }),
    pass: sharedWords.ancientSeal.one,
    passOptional: message("kit.SHOP.passOptional"),
    sealPaysNext: (days: number) =>
      message("kit.SHOP.sealPaysNext", {
        days: formatExact(days),
        sharedWords_ancientSeal_one: sharedWords.ancientSeal.one,
      }),
    bonusHeld: message("kit.SHOP.bonusHeld"),
    getting: message("kit.SHOP.getting"),
    passFailed: message("kit.SHOP.passFailed", { sharedWords_ancientSeal_one: sharedWords.ancientSeal.one }),
    youHave,
    short: (held: number, more: number, cents: number) =>
      message("kit.SHOP.short", { held: youHave(held), more: formatExact(more), cents: formatDollars(cents) }),
    getFragments: (fragments: number, dollars: string) =>
      message("kit.SHOP.getFragments", { fragments: formatCount(fragments, sharedWords.fragments), dollars }),
    refused: {
      seal_already_held: message("kit.SHOP.refused.seal_already_held", {
        sharedWords_ancientSeal_one: sharedWords.ancientSeal.one,
      }),
      pack_already_claimed: message("kit.SHOP.refused.pack_already_claimed"),
      already_credited: message("kit.SHOP.refused.already_credited"),
      game_ended: message("kit.SHOP.refused.game_ended"),
      game_not_found: message("kit.SHOP.refused.game_not_found"),
      item_count_overflow: message("kit.SHOP.refused.item_count_overflow"),
    } satisfies Record<ShopRelayRefusal, string>,
  } as const;
  const PAY_RAIL_NAMES = {
    stripe: message("kit.PAY_RAIL_NAMES.stripe"),
    starknet: message("kit.PAY_RAIL_NAMES.starknet"),
    evm: message("kit.PAY_RAIL_NAMES.evm"),
    solana: message("kit.PAY_RAIL_NAMES.solana"),
    layerswap: message("kit.PAY_RAIL_NAMES.layerswap"),
  } as const satisfies Record<PurchaseRail, string>;
  const WALLET_FAMILY_NAMES = {
    evm: message("kit.WALLET_FAMILY_NAMES.evm"),
    solana: message("kit.WALLET_FAMILY_NAMES.solana"),
  } as const satisfies Record<LayerswapWalletFamily, string>;
  const WALLET_PAY_CHAIN_NAMES = {
    BASE_MAINNET: message("kit.WALLET_PAY_CHAIN_NAMES.BASE_MAINNET"),
    ARBITRUM_MAINNET: message("kit.WALLET_PAY_CHAIN_NAMES.ARBITRUM_MAINNET"),
    OPTIMISM_MAINNET: message("kit.WALLET_PAY_CHAIN_NAMES.OPTIMISM_MAINNET"),
    POLYGON_MAINNET: message("kit.WALLET_PAY_CHAIN_NAMES.POLYGON_MAINNET"),
    ETHEREUM_MAINNET: message("kit.WALLET_PAY_CHAIN_NAMES.ETHEREUM_MAINNET"),
    BSC_MAINNET: message("kit.WALLET_PAY_CHAIN_NAMES.BSC_MAINNET"),
    SOLANA_MAINNET: message("kit.WALLET_PAY_CHAIN_NAMES.SOLANA_MAINNET"),
    ETHEREUM_SEPOLIA: message("kit.WALLET_PAY_CHAIN_NAMES.ETHEREUM_SEPOLIA"),
  } as const satisfies Record<WalletPayNetwork, string>;
  const WALLET_PAY_WORDS = {
    switchWallet: message("kit.WALLET_PAY.switchWallet"),
    pick: message("kit.WALLET_PAY.pick"),
    chains: WALLET_PAY_CHAIN_NAMES,
    token: (token: string, chain: string) => message("kit.WALLET_PAY.token", { token, chain }),
    balance: (held: string) => message("kit.WALLET_PAY.balance", { held }),
    noFee: message("kit.WALLET_PAY.noFee"),
    back: message("kit.WALLET_PAY.back"),
    nothingPayable: (cents: number) => message("kit.WALLET_PAY.nothingPayable", { cents: formatDollars(cents) }),
    priceFailed: message("kit.WALLET_PAY.priceFailed"),
    declined: message("kit.WALLET_PAY.declined"),
    switchChain: (chain: string) => message("kit.WALLET_PAY.switchChain", { chain }),
    readFailed: message("kit.WALLET_PAY.readFailed"),
  } as const;
  const FRAGMENTS_PAGE_WORDS = {
    walletPending: message("kit.FRAGMENTS_PAGE.walletPending"),
    walletPay: WALLET_PAY_WORDS,
    webCheckoutOnly: message("kit.FRAGMENTS_PAGE.webCheckoutOnly", {
      sharedWords_fragments_other: sharedWords.fragments.other,
    }),
    rails: PAY_RAIL_NAMES,
    methods: {
      stripe: PAY_RAIL_NAMES.stripe,
      starknet: PAY_RAIL_NAMES.starknet,
      wallet: PAY_RAIL_NAMES.layerswap,
    },
    methodNotes: {
      wallet: LAYERSWAP_WALLET_FAMILIES.map((family) => WALLET_FAMILY_NAMES[family]).join(" & "),
    },
    connectWalletHeading: message("kit.FRAGMENTS_PAGE.connectWalletHeading"),
    payWithHeading: message("kit.FRAGMENTS_PAGE.payWithHeading"),
    chooseWallet: message("kit.FRAGMENTS_PAGE.chooseWallet"),
    stripeHeading: message("kit.FRAGMENTS_PAGE.stripeHeading"),
    stripeLoading: message("kit.FRAGMENTS_PAGE.stripeLoading"),
    stripeUnavailable: message("kit.FRAGMENTS_PAGE.stripeUnavailable"),
    stripeProcessing: message("kit.FRAGMENTS_PAGE.stripeProcessing"),
    evmPaymentShort: (symbol: string, needed: string, held: string) =>
      message("kit.FRAGMENTS_PAGE.evmPaymentShort", { symbol, needed, held }),
    evmFeeShort: (symbol: string, needed: string, held: string) =>
      message("kit.FRAGMENTS_PAGE.evmFeeShort", { symbol, needed, symbol3: symbol, held }),
    checkoutFailed: {
      price: message("kit.FRAGMENTS_PAGE.checkoutFailed.price"),
      form: message("kit.FRAGMENTS_PAGE.checkoutFailed.form"),
      wallet: message("kit.FRAGMENTS_PAGE.checkoutFailed.wallet"),
      check: message("kit.FRAGMENTS_PAGE.checkoutFailed.check"),
    },
    payIn: (cents: number, symbol: string) =>
      message("kit.FRAGMENTS_PAGE.payIn", { cents: formatDollars(cents), symbol }),
    confirmingBlocks: (confirmations: number, needed: number) =>
      message("kit.FRAGMENTS_PAGE.confirmingBlocks", {
        confirmations: formatExact(confirmations),
        needed: formatExact(needed),
      }),
    cancelCheckout: message("kit.FRAGMENTS_PAGE.cancelCheckout"),
    goBack: message("kit.FRAGMENTS_PAGE.goBack"),
    sealCardTitle: sharedWords.ancientSeal.one,
    closedLine: message("kit.FRAGMENTS_PAGE.closedLine", {
      sharedWords_fragments_other: sharedWords.fragments.other,
      sharedWords_ancientSeal_one: sharedWords.ancientSeal.one,
    }),
    noLiveSeason: message("kit.FRAGMENTS_PAGE.noLiveSeason"),
    pack: (fragments: number) => formatCount(fragments, sharedWords.fragments),
    price: (cents: number) => formatDollars(cents),
    pay: (cents: number) => message("kit.FRAGMENTS_PAGE.pay", { cents: formatDollars(cents) }),
    pricing: message("kit.FRAGMENTS_PAGE.pricing"),
    noPrice: message("kit.FRAGMENTS_PAGE.noPrice"),
    dailyCap: message("kit.FRAGMENTS_PAGE.dailyCap", { sharedWords_fragments_other: sharedWords.fragments.other }),
    delivering: message("kit.FRAGMENTS_PAGE.delivering", { sharedWords_fragments_other: sharedWords.fragments.other }),
    deliveringItem: message("kit.FRAGMENTS_PAGE.deliveringItem"),
    safeToClose: message("kit.FRAGMENTS_PAGE.safeToClose"),
    linkWallet: message("kit.FRAGMENTS_PAGE.linkWallet"),
    tokenCost: (amount: number, symbol: string) =>
      message("kit.FRAGMENTS_PAGE.tokenCost", { amount: formatFigure(amount), symbol }),
    lordsCost: (lords: string) => message("kit.FRAGMENTS_PAGE.lordsCost", { lords }),
    holds: (amount: number) => message("kit.FRAGMENTS_PAGE.holds", { amount: formatFigure(amount) }),
    pricingTokens: message("kit.FRAGMENTS_PAGE.pricingTokens"),
    tooLittle: (cents: number, symbols: readonly string[]) =>
      message("kit.FRAGMENTS_PAGE.tooLittle", { cents: formatDollars(cents), value: symbols.join(", ") }),
    refused: {
      payment_refused: message("kit.FRAGMENTS_PAGE.refused.payment_refused"),
      refund_due: message("kit.FRAGMENTS_PAGE.refused.refund_due"),
      quote_expired: message("kit.FRAGMENTS_PAGE.refused.quote_expired"),
      quote_paid: message("kit.FRAGMENTS_PAGE.refused.quote_paid"),
      offer_not_open: message("kit.FRAGMENTS_PAGE.refused.offer_not_open"),
      transaction_used: message("kit.FRAGMENTS_PAGE.refused.transaction_used", {
        sharedWords_fragments_other: sharedWords.fragments.other,
      }),
      unknown_quote: message("kit.FRAGMENTS_PAGE.refused.unknown_quote"),
      swap_returned: message("kit.FRAGMENTS_PAGE.refused.swap_returned"),
      no_shop_outside_a_frontier_game: message("kit.FRAGMENTS_PAGE.refused.no_shop_outside_a_frontier_game", {
        sharedWords_fragments_other: sharedWords.fragments.other,
        REALM,
      }),
      ...SHOP_WORDS.refused,
    },
  } as const;
  const SENDING = message("kit.SENDING");
  const LINK_WALLET = message("kit.LINK_WALLET");
  const ADD_TO_HOME_SCREEN = message("kit.ADD_TO_HOME_SCREEN");
  const ALERT_SETTINGS = {
    line: message("kit.ALERT_SETTINGS.line"),
    reminder: message("kit.ALERT_SETTINGS.reminder"),
    installFirst: message("kit.ALERT_SETTINGS.installFirst"),
  } as const;
  const NOTIFICATION_SAVE_FAILED = message("kit.NOTIFICATION_SAVE_FAILED");
  const NOTIFICATION_ATTENTION = message("kit.NOTIFICATION_ATTENTION");
  const INVITE_POPUP_TITLE = message("kit.INVITE_POPUP_TITLE", {
    sharedWords_fragments_other: sharedWords.fragments.other,
  });
  const REALM_NUMBER = message("kit.REALM_NUMBER");
  const YOUR_REALMS = message("kit.YOUR_REALMS");
  const numberedRealm = (realmId: number, name: string | undefined) =>
    name ? message("kit.numberedRealm", { realmId, name }) : String(realmId);
  const NO_HELD_REALMS = message("kit.NO_HELD_REALMS");
  const HELD_REALMS_UNREADABLE = message("kit.HELD_REALMS_UNREADABLE");
  const INVALID_REALM_NUMBER = message("kit.INVALID_REALM_NUMBER");
  const CREATE_YOUR_REALM = message("kit.CREATE_YOUR_REALM");
  const HOME_STEP_WORDS = {
    wonder: (name: string) => message("kit.HOME_STEP.wonder", { wonder: COSMETICS_WORDS.states.wonder, name }),
    gameName: (gameId: number) => message("kit.HOME_STEP.gameName", { gameId }),
    settleAnother: message("kit.HOME_STEP.settleAnother"),
    title: CREATE_YOUR_REALM,
    found: CREATE_YOUR_REALM,
    founding: message("kit.HOME_STEP.creating"),
    loading: message("kit.HOME_STEP.loading"),
    playFreeNote: (percent: number) =>
      message("kit.HOME_STEP.playFreeNote", {
        FACTION_one: FACTION.one,
        REALM,
        sharedWords_ancientSeal_one: sharedWords.ancientSeal.one,
        percent: formatExact(percent),
      }),
    freeIsFinal: {
      realm: message("kit.HOME_STEP.freeIsFinal.realm"),
      wonder: message("kit.HOME_STEP.freeIsFinal.wonder"),
      unread: message("kit.HOME_STEP.freeIsFinal.unread"),
    },
    questBonus: (percent: number) => message("kit.HOME_STEP.questBonus", { percent: formatExact(percent) }),
    taken: message("kit.HOME_STEP.taken"),
    linkWallet: message("kit.HOME_STEP.linkWallet"),
    registered: message("kit.HOME_STEP.registered"),
    noMatch: message("kit.HOME_STEP.noMatch"),
    realm: (realmId: number) => message("kit.HOME_STEP.realm", { realmId }),
    search: (count: number) => message("kit.HOME_STEP.search", { count }),
    yourRealmsCount: (count: number) =>
      message("kit.HOME_STEP.yourRealmsCount", { YOUR_REALMS, count: formatExact(count) }),
    settlementNotOpen: message("kit.HOME_STEP.settlementNotOpen"),
  } as const;
  const POOL_NOT_PUBLISHED = message("kit.POOL_NOT_PUBLISHED");
  const SEASON_PRIZES = message("kit.SEASON_PRIZES");
  const PRIZE_UNHELD = {
    open: message("kit.PRIZE_UNHELD.open"),
    awarding: message("kit.PRIZE_UNHELD.awarding"),
  } as const;
  const WORDS = {
    play: message("kit.WORDS.play"),
    season: SEASON,
    shop: message("kit.WORDS.shop"),
    whatsNew: message("kit.WORDS.whatsNew"),
    market: message("kit.WORDS.market"),
    you: message("kit.WORDS.you"),
    signIn: SIGN_IN,
    enter: message("kit.WORDS.enter"),
    watch: message("kit.WORDS.watch"),
    results: message("kit.WORDS.results"),
  } as const;
  const FOOTER_WORDS = {
    realms: BRAND,
    legal: message("kit.FOOTER.legal"),
    terms: message("kit.FOOTER.terms"),
    privacy: message("kit.FOOTER.privacy"),
    credits: message("kit.FOOTER.credits"),
    short: {
      terms: message("kit.FOOTER.short.terms"),
      privacy: message("kit.FOOTER.short.privacy"),
      credits: message("kit.FOOTER.short.credits"),
    },
    learn: message("kit.FOOTER.learn"),
    talk: message("kit.FOOTER.talk"),
    behind: message("kit.FOOTER.behind"),
    guide: { word: message("kit.FOOTER.guide.word"), line: message("kit.FOOTER.guide.line") },
    places: {
      "brand-discord": message("kit.FOOTER.places.brand-discord"),
      "brand-telegram": message("kit.FOOTER.places.brand-telegram"),
      "brand-x": message("kit.FOOTER.places.brand-x"),
      "brand-coingecko": message("kit.FOOTER.places.brand-coingecko"),
      "brand-github": message("kit.FOOTER.places.brand-github"),
    },
    home: message("kit.FOOTER.home"),
  } as const;
  const PLAY_WORDS = {
    ended: message("kit.PLAY.ended"),
    finalTestnet: message("kit.PLAY.finalTestnet"),
    rehearsal: message("kit.PLAY.rehearsal"),
  } as const;
  const SIGN_IN_PROVIDER_NAMES = {
    google: message("kit.SIGN_IN_PROVIDER_NAMES.google"),
    apple: message("kit.SIGN_IN_PROVIDER_NAMES.apple"),
    discord: message("kit.SIGN_IN_PROVIDER_NAMES.discord"),
    twitter: message("kit.SIGN_IN_PROVIDER_NAMES.twitter"),
  } as const satisfies Record<SocialProvider, string>;
  const otherWaysIn = (providers: readonly SocialProvider[]) =>
    new Intl.ListFormat(LANGUAGE, { type: "disjunction" }).format(
      providers.map((provider) => SIGN_IN_PROVIDER_NAMES[provider]),
    );
  const SIGN_IN_WORDS = {
    continueWith: (provider: SocialProvider) =>
      message("kit.SIGN_IN.continueWith", { value: SIGN_IN_PROVIDER_NAMES[provider] }),
    preparing: message("kit.SIGN_IN.preparing"),
    opening: (provider: SocialProvider) => message("kit.SIGN_IN.opening", { value: SIGN_IN_PROVIDER_NAMES[provider] }),
    or: message("kit.SIGN_IN.or"),
    email: message("kit.SIGN_IN.email"),
    emailExample: message("kit.SIGN_IN.emailExample"),
    sendCode: message("kit.SIGN_IN.sendCode"),
    sending: message("kit.SIGN_IN.sending"),
    codeSent: message("kit.SIGN_IN.codeSent"),
    codeExpired: message("kit.SIGN_IN.codeExpired"),
    code: message("kit.SIGN_IN.code"),
    checking: message("kit.SIGN_IN.checking"),
    newCode: message("kit.SIGN_IN.newCode"),
    yourName: message("kit.SIGN_IN.yourName"),
    pickName: message("kit.SIGN_IN.pickName"),
    claimName: message("kit.SIGN_IN.claimName"),
    saving: message("kit.SIGN_IN.saving"),
    portrait: message("kit.SIGN_IN.portrait"),
    firstSignIn: message("kit.SIGN_IN.firstSignIn"),
    handoff: (provider: SocialProvider) => message("kit.SIGN_IN.handoff", { value: SIGN_IN_PROVIDER_NAMES[provider] }),
    handoffCode: (provider: SocialProvider) =>
      message("kit.SIGN_IN.handoffCode", { value: SIGN_IN_PROVIDER_NAMES[provider] }),
    tryAgain: (provider: SocialProvider) =>
      message("kit.SIGN_IN.tryAgain", { value: SIGN_IN_PROVIDER_NAMES[provider] }),
    continueInBrowser: message("kit.SIGN_IN.continueInBrowser"),
    networkBusy: message("kit.SIGN_IN.networkBusy"),
    tooManyCodes: message("kit.SIGN_IN.tooManyCodes"),
    codeNotSent: (providers: readonly SocialProvider[]) =>
      providers.length > 0
        ? message("kit.SIGN_IN.codeNotSent", { providers: otherWaysIn(providers) })
        : message("kit.SIGN_IN.codeNotSent.2"),
    noCodesToday: (providers: readonly SocialProvider[]) =>
      providers.length > 0
        ? message("kit.SIGN_IN.noCodesToday", { providers: otherWaysIn(providers) })
        : message("kit.SIGN_IN.noCodesToday.2"),
  } as const;
  const GIFT_WORDS = {
    one: message("kit.GIFT.one"),
    several: message("kit.GIFT.several"),
    friendReached: (friend: string | null) =>
      message("kit.GIFT.friendReached", { value: friend ?? REFERRALS_WORDS.unnamed, VEIL_BOSS }),
    friendsReached: (friends: number) =>
      message("kit.GIFT.friendsReached", {
        friends: formatCount(friends, {
          one: message("kit.GIFT.friendsReached.one"),
          ...otherForms("kit.GIFT.friendsReached.other"),
        }),
        VEIL_BOSS,
      }),
    inviteeReached: message("kit.GIFT.inviteeReached", { VEIL_BOSS }),
    sharedWithInviter: (inviter: string | null) =>
      message("kit.GIFT.sharedWithInviter", {
        VEIL_BOSS,
        FRIEND_REWARD,
        value: inviter ?? message("kit.GIFT.sharedWithInviter.2"),
      }),
    starknetWallet: message("kit.GIFT.starknetWallet"),
  } as const;
  const PLAYERS_WORDS = {
    title: message("kit.PLAYERS.title"),
    details: message("kit.PLAYERS.details"),
    unknown: message("kit.PLAYERS.unknown"),
    structures: message("kit.PLAYERS.structures"),
    none: message("kit.PLAYERS.none"),
    structuresOwned: message("kit.PLAYERS.structuresOwned"),
    noneFound: message("kit.PLAYERS.noneFound"),
    avatar: (name: string) => message("kit.PLAYERS.avatar", { name }),
  } as const;
  const CHAT_WORDS = {
    historyUnavailable: message("kit.CHAT.historyUnavailable"),
    chat: message("kit.CHAT.chat"),
    message: message("kit.CHAT.message"),
    registeredWrite: message("kit.CHAT.registeredWrite"),
    rateLimited: message("kit.CHAT.rateLimited"),
    writeAgainIn: (duration: string) => message("kit.CHAT.writeAgainIn", { duration }),
    timeoutReason: message("kit.CHAT.timeoutReason"),
    refused: message("kit.CHAT.refused"),
    newMessages: message("kit.CHAT.newMessages"),
    messages: message("kit.CHAT.messages"),
    noMessages: message("kit.CHAT.noMessages"),
    reply: message("kit.CHAT.reply"),
    cancelReply: message("kit.CHAT.cancelReply"),
    leavingRealms: message("kit.CHAT.leavingRealms"),
    open: OPEN,
    sharePlace: message("kit.CHAT.sharePlace"),
    removePlace: message("kit.CHAT.removePlace"),
    inGame: message("kit.CHAT.inGame"),
    placeGone: message("kit.CHAT.placeGone"),
    mute: message("kit.CHAT.mute"),
    unmute: message("kit.CHAT.unmute"),
    muteFailed: message("kit.CHAT.muteFailed"),
    unmuteFailed: message("kit.CHAT.unmuteFailed"),
    muted: message("kit.CHAT.muted"),
    mutesUnavailable: message("kit.CHAT.mutesUnavailable"),
    loading: message("kit.CHAT.loading"),
    online: message("kit.CHAT.online"),
    signInToChat: message("kit.CHAT.signInToChat"),
    unavailable: message("kit.CHAT.unavailable"),
    unavailableLine: message("kit.CHAT.unavailableLine"),
    loadingChat: message("kit.CHAT.loadingChat"),
    loadingOlder: message("kit.CHAT.loadingOlder"),
    typing: (count: number) => (count === 1 ? message("kit.CHAT.typing") : message("kit.CHAT.typing.2", { count })),
    send: message("kit.CHAT.send"),
    mention: message("kit.CHAT.mention"),
    globalRoom: message("kit.CHAT.globalRoom"),
    gameRoom: message("kit.CHAT.gameRoom"),
  } as const;
  const DOORWAY_WORDS = {
    account: message("kit.DOORWAY.account"),
    realm: message("kit.DOORWAY.realm"),
    loadingRealm: message("kit.DOORWAY.loadingRealm"),
    map: message("kit.DOORWAY.map"),
    play: message("kit.DOORWAY.play"),
    tooLong: (doing: string) => message("kit.DOORWAY.tooLong", { doing }),
    entering: message("kit.DOORWAY.entering"),
    signInToPlay: message("kit.DOORWAY.signInToPlay"),
    notStarted: message("kit.DOORWAY.notStarted"),
    noSeat: message("kit.DOORWAY.noSeat"),
    ended: message("kit.DOORWAY.ended"),
    gameRefused: message("kit.DOORWAY.gameRefused"),
    gameOnOlderNumbers: message("kit.DOORWAY.gameOnOlderNumbers"),
    graphicsBlocked: message("kit.DOORWAY.graphicsBlocked"),
    deviceLimit: message("kit.DOORWAY.deviceLimit"),
    removeDevice: message("kit.DOORWAY.removeDevice"),
    mapNotDrawn: message("kit.DOORWAY.mapNotDrawn"),
    realmNotDrawn: message("kit.DOORWAY.realmNotDrawn"),
    placeNotDrawn: message("kit.DOORWAY.placeNotDrawn"),
    openRealm: message("kit.DOORWAY.openRealm"),
  } as const;
  const SEASON_WORDS = {
    aspectRosterEmpty: (aspect: string) => message("kit.SEASON.aspectRosterEmpty", { aspect }),
    boardEmpty: message("kit.SEASON.boardEmpty"),
    notOnBoard: message("kit.SEASON.notOnBoard"),
    pastSeasons: message("kit.SEASON.pastSeasons"),
    playtest: message("kit.SEASON.playtest"),
    allPlayers: message("kit.SEASON.allPlayers"),
    gloryLeaderboard: message("kit.SEASON.gloryLeaderboard"),
    noRealmYet: message("kit.SEASON.noRealmYet", { FACTION_one: FACTION.one }),
    join: message("kit.SEASON.join", { FACTION_one: FACTION.one }),
    backTo: (season: string) => message("kit.SEASON.backTo", { season }),
  } as const;
  const PURCHASES_WORDS = {
    bought: message("kit.PURCHASES.bought"),
    nothingBought: message("kit.PURCHASES.nothingBought"),
    refunded: message("kit.PURCHASES.refunded"),
    codeRedeemed: message("kit.PURCHASES.codeRedeemed"),
  } as const;
  const sendTitle = (symbol: string) => message("kit.sendTitle", { symbol });
  const HALL_WORDS = {
    title: message("kit.HALL.title"),
    tabs: {
      achievements: message("kit.HALL.tabs.achievements"),
      you: YOU,
      wins: message("kit.HALL.tabs.wins"),
      wallet: message("kit.HALL.tabs.wallet"),
      friends: message("kit.HALL.tabs.friends"),
    },
    tabsLabel: message("kit.HALL.tabsLabel"),
    inTheRace: message("kit.HALL.inTheRace"),
    thisSeason: message("kit.HALL.thisSeason", { REALM }),
    theirSeason: message("kit.HALL.theirSeason", { REALM }),
    online: message("kit.HALL.online"),
    sendLords: sendTitle(sharedWords.lords),
    noRealm: message("kit.HALL.noRealm", { REALM }),
    signIn: message("kit.HALL.signIn"),
    seasons: {
      title: message("kit.HALL.seasons.title"),
      played: (season: number) => message("kit.HALL.seasons.played", { season: sharedWords.seasonName(season) }),
      rank: message("kit.HALL.seasons.rank"),
      glory: message("kit.HALL.seasons.glory"),
      allTime: message("kit.HALL.seasons.allTime"),
      since: (season: number) => message("kit.HALL.seasons.since", { season }),
      none: message("kit.HALL.seasons.none"),
    },
  } as const;
  const PROFILE_WORDS = {
    settings: message("kit.PROFILE.settings"),
    walletTab: message("kit.PROFILE.walletTab"),
    guide: message("kit.PROFILE.guide"),
    notifications: message("kit.PROFILE.notifications"),
    devices: message("kit.PROFILE.devices"),
    recentGames: message("kit.PROFILE.recentGames"),
    noGamesOwn: message("kit.PROFILE.noGamesOwn"),
    noGames: message("kit.PROFILE.noGames"),
    name: message("kit.PROFILE.name"),
    signInMethods: message("kit.PROFILE.signInMethods"),
    noWallet: message("kit.PROFILE.noWallet"),
    signOut: message("kit.PROFILE.signOut"),
    signOutAsk: message("kit.PROFILE.signOutAsk"),
    signOutCost: message("kit.PROFILE.signOutCost"),
    remove: message("kit.PROFILE.remove"),
    removing: message("kit.PROFILE.removing"),
    removeAsk: (device: string) => message("kit.PROFILE.removeAsk", { device }),
    removeCost: message("kit.PROFILE.removeCost"),
    thisDevice: message("kit.PROFILE.thisDevice"),
    device: (lastFour: string) => message("kit.PROFILE.device", { lastFour }),
    deviceRemoved: message("kit.PROFILE.deviceRemoved"),
    deviceRemovedLine: message("kit.PROFILE.deviceRemovedLine"),
    signingOut: message("kit.PROFILE.signingOut"),
    signInAgain: message("kit.PROFILE.signInAgain"),
    save: message("kit.PROFILE.save"),
    blocked: message("kit.PROFILE.blocked"),
    blockedLine: message("kit.PROFILE.blockedLine"),
    bravePushOff: message("kit.PROFILE.bravePushOff"),
    install: message("kit.PROFILE.install"),
  } as const;
  const WALLET_SEND_NEEDS = message("kit.WALLET_SEND_NEEDS");
  const WALLET_AFTER_DELETION = message("kit.WALLET_AFTER_DELETION", { WALLET_SEND_NEEDS });
  const WALLET_RECORD_KEPT = message("kit.WALLET_RECORD_KEPT");
  const WALLET_WITH_BACKUP_AFTER_DELETION = message("kit.WALLET_WITH_BACKUP_AFTER_DELETION");
  const STAYS_AFTER_DELETION = [
    WALLET_RECORD_KEPT,
    message("kit.STAYS_AFTER_DELETION.1"),
    message("kit.STAYS_AFTER_DELETION.2"),
    message("kit.STAYS_AFTER_DELETION.3"),
    message("kit.STAYS_AFTER_DELETION.4"),
  ] as const;
  const ACCOUNT_DELETION_WORDS = {
    title: message("kit.ACCOUNT_DELETION.title"),
    page: message("kit.ACCOUNT_DELETION.page"),
    intro: message("kit.ACCOUNT_DELETION.intro"),
    goesTitle: message("kit.ACCOUNT_DELETION.goesTitle"),
    goes: [
      message("kit.ACCOUNT_DELETION.goes.0"),
      message("kit.ACCOUNT_DELETION.goes.1"),
      message("kit.ACCOUNT_DELETION.goes.2"),
      message("kit.ACCOUNT_DELETION.goes.3"),
      message("kit.ACCOUNT_DELETION.goes.4"),
    ],
    staysTitle: message("kit.ACCOUNT_DELETION.staysTitle"),
    stays: [WALLET_AFTER_DELETION, ...STAYS_AFTER_DELETION],
    staysWithBackup: [WALLET_WITH_BACKUP_AFTER_DELETION, ...STAYS_AFTER_DELETION],
    walletStays: [WALLET_AFTER_DELETION, WALLET_RECORD_KEPT],
    walletHolds: message("kit.ACCOUNT_DELETION.walletHolds"),
    confirm: message("kit.ACCOUNT_DELETION.confirm"),
    sendCode: message("kit.ACCOUNT_DELETION.sendCode"),
    stepsTitle: message("kit.ACCOUNT_DELETION.stepsTitle"),
    steps: [
      message("kit.ACCOUNT_DELETION.steps.0", { APP_HOST }),
      message("kit.ACCOUNT_DELETION.steps.1"),
      message("kit.ACCOUNT_DELETION.steps.2"),
    ],
    openSettings: message("kit.ACCOUNT_DELETION.openSettings"),
    cannotSignIn: message("kit.ACCOUNT_DELETION.cannotSignIn"),
  } as const;
  const CONFIRM_ONCE = message("kit.CONFIRM_ONCE");
  const WALLET_WORDS = {
    holdings: message("kit.WALLET.holdings"),
    convert: message("kit.WALLET.convert"),
    convertInto: message("kit.WALLET.convertInto"),
    convertAbout: (amount: string, symbol: string) => message("kit.WALLET.convertAbout", { amount, symbol }),
    convertTo: (symbol: string) => message("kit.WALLET.convertTo", { symbol }),
    convertLine: (amount: string, symbol: string) => message("kit.WALLET.convertLine", { amount, symbol }),
    convertNoRoute: message("kit.WALLET.convertNoRoute"),
    convertNothing: (symbol: string) => message("kit.WALLET.convertNothing", { symbol }),
    prizesGoHere: message("kit.WALLET.prizesGoHere"),
    stepCode: message("kit.WALLET.stepCode"),
    ready: message("kit.WALLET.ready"),
    braavos: message("kit.WALLET.braavos"),
    bramble: message("kit.WALLET.bramble"),
    controller: message("kit.WALLET.controller"),
    migrationSite: CONTROLLER_MIGRATION_HOST,
    switchWallet: message("kit.WALLET.switchWallet"),
    controllerMove: message("kit.WALLET.controllerMove"),
    controllerPayout: message("kit.WALLET.controllerPayout"),
    controllerShop: message("kit.WALLET.controllerShop"),
    controllerRefused: message("kit.WALLET.controllerRefused"),
    controllerAssets: message("kit.WALLET.controllerAssets"),
    controllerDestination: message("kit.WALLET.controllerDestination", { host: CONTROLLER_MIGRATION_HOST }),
    controllerNFTs: message("kit.WALLET.controllerNFTs"),
    controllerTokens: message("kit.WALLET.controllerTokens"),
    migrate: message("kit.WALLET.migrate", { host: CONTROLLER_MIGRATION_HOST }),
    changePayout: message("kit.WALLET.changePayout"),
    extension: message("kit.WALLET.extension"),
    getWallet: (name: string) => message("kit.WALLET.getWallet", { name }),
    brambleLine: message("kit.WALLET.brambleLine"),
    realmsWallet: message("kit.WALLET.realmsWallet"),
    starknetWallet: message("kit.WALLET.starknetWallet"),
    prizesQuestion: message("kit.WALLET.prizesQuestion"),
    realmsWalletLine: message("kit.WALLET.realmsWalletLine"),
    createWallet: message("kit.WALLET.createWallet"),
    ownWallet: message("kit.WALLET.ownWallet"),
    ownWalletLine: message("kit.WALLET.ownWalletLine"),
    linkOwnWallet: message("kit.WALLET.linkOwnWallet"),
    confirmPasskey: message("kit.WALLET.confirmPasskey"),
    send: message("kit.WALLET.send"),
    sendTitle,
    sendNeeds: WALLET_SEND_NEEDS,
    sendTo: message("kit.WALLET.sendTo"),
    sendToHint: message("kit.WALLET.sendToHint"),
    sendAmount: message("kit.WALLET.sendAmount"),
    inWallet: (amount: string, symbol: string) => message("kit.WALLET.inWallet", { amount, symbol }),
    review: message("kit.WALLET.review"),
    sendLine: (amount: string, symbol: string) => message("kit.WALLET.sendLine", { amount, symbol }),
    sent: message("kit.WALLET.sent"),
    notAnAddress: message("kit.WALLET.notAnAddress"),
    ownAddress: message("kit.WALLET.ownAddress"),
    notAnAmount: message("kit.WALLET.notAnAmount"),
    sendMax: MAX,
    networkFee: (about: string, most: string) => message("kit.WALLET.networkFee", { about, most }),
    feeSponsored: message("kit.WALLET.feeSponsored"),
    pricing: message("kit.WALLET.pricing"),
    feeRose: message("kit.WALLET.feeRose"),
    leaveForFee: (most: string) => message("kit.WALLET.leaveForFee", { most }),
    walletUnread: message("kit.WALLET.walletUnread"),
    lostPasskey: message("kit.WALLET.lostPasskey"),
    recoverTitle: message("kit.WALLET.recoverTitle"),
    recoverLine: message("kit.WALLET.recoverLine"),
    makeNewPasskey: message("kit.WALLET.makeNewPasskey"),
    recoveryUnderWay: (date: string) => message("kit.WALLET.recoveryUnderWay", { date }),
    cancelRecovery: message("kit.WALLET.cancelRecovery"),
    backup: {
      title: message("kit.WALLET.backup.title"),
      add: message("kit.WALLET.backup.add"),
      remove: message("kit.WALLET.backup.remove"),
      addTitle: message("kit.WALLET.backup.addTitle"),
      why: message("kit.WALLET.backup.why"),
      care: message("kit.WALLET.backup.care"),
      choose: message("kit.WALLET.backup.choose"),
      chooseAnother: message("kit.WALLET.backup.chooseAnother"),
      connected: (wallet: string) => message("kit.WALLET.backup.connected", { wallet }),
      use: message("kit.WALLET.backup.use"),
      confirmLine: (wallet: string) => message("kit.WALLET.backup.confirmLine", { wallet, CONFIRM_ONCE }),
      added: message("kit.WALLET.backup.added"),
      removeLine: (wallet: string) => message("kit.WALLET.backup.removeLine", { wallet }),
      removed: (wallet: string) => message("kit.WALLET.backup.removed", { wallet }),
      takingOver: (date: string) => message("kit.WALLET.backup.takingOver", { date }),
      removeNow: message("kit.WALLET.backup.removeNow"),
      takenOver: message("kit.WALLET.backup.takenOver"),
      closed: message("kit.WALLET.backup.closed"),
      declined: message("kit.WALLET.backup.declined"),
      offer: (wallet: string) => message("kit.WALLET.backup.offer", { wallet }),
      offerYes: message("kit.WALLET.backup.offerYes"),
      offerNo: message("kit.WALLET.backup.offerNo"),
    },
    update: { title: message("kit.WALLET.update.title"), line: CONFIRM_ONCE },
    codeSentTo: message("kit.WALLET.codeSentTo"),
    sending: message("kit.WALLET.sending"),
    newCode: message("kit.WALLET.newCode"),
    checkWallet: message("kit.WALLET.checkWallet"),
    copyAddress: message("kit.WALLET.copyAddress"),
    copyAddressFailed: message("kit.WALLET.copyAddressFailed"),
    newWalletWaits: (hours: number) => message("kit.WALLET.newWalletWaits", { hours, hours2: hours }),
    newWalletPaidAfter: (hours: number) => message("kit.WALLET.newWalletPaidAfter", { hours }),
    replace: message("kit.WALLET.replace"),
    unlink: message("kit.WALLET.unlink"),
    unlinkTitle: message("kit.WALLET.unlinkTitle"),
    nothingPaysOut: message("kit.WALLET.nothingPaysOut"),
    opening: message("kit.WALLET.opening"),
    nothingOpened: message("kit.WALLET.nothingOpened"),
    noneHere: message("kit.WALLET.noneHere"),
    wrongWallet: (owner: string) => message("kit.WALLET.wrongWallet", { owner }),
    paymentFailed: message("kit.WALLET.paymentFailed"),
    tryAgain: message("kit.WALLET.tryAgain"),
    chooseWallet: message("kit.WALLET.chooseWallet"),
  } as const;
  const VALUE_WORDS = {
    confirming: message("kit.VALUE.confirming"),
    onItsWay: message("kit.VALUE.onItsWay"),
    checkAgain: message("kit.VALUE.checkAgain"),
    sendAgain: message("kit.VALUE.sendAgain"),
    lastSendFailed: message("kit.VALUE.lastSendFailed"),
    refused: message("kit.VALUE.refused"),
    noStrk: message("kit.VALUE.noStrk"),
    swapOnAvnu: message("kit.VALUE.swapOnAvnu"),
  } as const;
  const BLITZ_QUEUE_WORDS = {
    openNow: message("kit.BLITZ_QUEUE.openNow"),
    finding: (found: number, seats: number) =>
      message("kit.BLITZ_QUEUE.finding", { found: formatExact(found), seats: formatExact(seats) }),
    leave: message("kit.BLITZ_QUEUE.leave"),
    matchFound: message("kit.BLITZ_QUEUE.matchFound"),
    startsWhenAllIn: message("kit.BLITZ_QUEUE.startsWhenAllIn"),
    enterFailed: message("kit.BLITZ_QUEUE.enterFailed"),
    noMatch: message("kit.BLITZ_QUEUE.noMatch"),
    noMatchLine: (seats: number) => message("kit.BLITZ_QUEUE.noMatchLine", { seats: formatExact(seats) }),
    close: message("kit.BLITZ_QUEUE.close"),
  } as const;
  const REWARD_WORDS = {
    band: [
      message("kit.REWARD.band.0"),
      message("kit.REWARD.band.1"),
      message("kit.REWARD.band.2"),
      message("kit.REWARD.band.3"),
      message("kit.REWARD.band.4"),
    ],
  } as const;
  const lordsWaiting = (lords: string) => message("kit.lordsWaiting", { lords });
  const SEASON_REWARD_WORDS = {
    ended: (season: string) => message("kit.SEASON_REWARD.ended", { season }),
    yourPlace: (place: string, field: string) => message("kit.SEASON_REWARD.yourPlace", { place, field }),
    youPlayedFor: (aspect: string) => message("kit.SEASON_REWARD.youPlayedFor", { aspect }),
    seeSeason: message("kit.SEASON_REWARD.seeSeason"),
    automaticLine: message("kit.SEASON_REWARD.automaticLine"),
    timeLeftToLink: (left: string) => message("kit.SEASON_REWARD.timeLeftToLink", { left }),
    closesAt: (date: string) => message("kit.SEASON_REWARD.closesAt", { date }),
    urgentSub: message("kit.SEASON_REWARD.urgentSub"),
    waitingBadge: message("kit.SEASON_REWARD.waitingBadge"),
    waiting: lordsWaiting,
    waitingPanelNote: (lords: string, date: string) => message("kit.SEASON_REWARD.waitingPanelNote", { lords, date }),
    sendingTitle: message("kit.SEASON_REWARD.sendingTitle"),
    sendingBody: (address: string) => message("kit.SEASON_REWARD.sendingBody", { address }),
    paidChip: message("kit.SEASON_REWARD.paidChip"),
    linkAction: message("kit.SEASON_REWARD.linkAction"),
    linkWalletNow: message("kit.SEASON_REWARD.linkWalletNow"),
  } as const;
  const INVITE_WORDS = {
    line: (aspect: string | null) => (aspect ? message("kit.INVITE.line", { aspect }) : message("kit.INVITE.line.2")),
    post: message("kit.INVITE.post"),
    copy: message("kit.INVITE.copy"),
    copied: message("kit.INVITE.copied"),
    failed: message("kit.INVITE.failed"),
    copyFailed: message("kit.INVITE.copyFailed"),
  } as const;
  const NEWS_WORDS = {
    updated: message("kit.NEWS.updated"),
    kinds: {
      highlight: message("kit.NEWS.kinds.highlight"),
      new: message("kit.NEWS.kinds.new"),
      balance: message("kit.NEWS.kinds.balance"),
      fix: message("kit.NEWS.kinds.fix"),
    },
    fullRules: message("kit.NEWS.fullRules"),
    open: OPEN,
    newest: (title: string, day: string) => message("kit.NEWS.newest", { title, day }),
  } as const;
  const INBOX_WORDS = {
    title: message("kit.INBOX.title"),
    received: message("kit.INBOX.received"),
    toCollect: message("kit.INBOX.toCollect"),
    news: message("kit.INBOX.news"),
    isNew: message("kit.INBOX.isNew"),
    onTheWay: message("kit.INBOX.onTheWay"),
    prizeWhy: (season: string) => message("kit.INBOX.prizeWhy", { season }),
    prizeNeeds: message("kit.INBOX.prizeNeeds"),
    prizeSends: message("kit.INBOX.prizeSends"),
    left: (time: string) => message("kit.INBOX.left", { time }),
    bunkerWhy: message("kit.INBOX.bunkerWhy"),
    prizePaid: (season: string) =>
      message("kit.INBOX.prizePaid", { season, SEASON_REWARD_WORDS_paidChip: SEASON_REWARD_WORDS.paidChip }),
    sentToWallet: message("kit.INBOX.sentToWallet"),
    seeTransfer: message("kit.INBOX.seeTransfer"),
    several: (count: number, why: string) =>
      message("kit.INBOX.several", {
        count: formatCount(count, { one: message("kit.INBOX.several.one"), ...otherForms("kit.INBOX.several.other") }),
        why,
      }),
    times: (title: string, count: number) => message("kit.INBOX.times", { title, count: formatExact(count) }),
    empty: message("kit.INBOX.empty"),
    emptyLine: message("kit.INBOX.emptyLine"),
  } as const;
  const APP_STATE_WORDS = {
    updateReady: message("kit.APP_STATE.updateReady"),
    update: message("kit.APP_STATE.update"),
    updating: message("kit.APP_STATE.updating"),
    nothingHere: message("kit.APP_STATE.nothingHere"),
    nothingHereLine: message("kit.APP_STATE.nothingHereLine"),
    share: message("kit.APP_STATE.share"),
    addToHomeScreen: message("kit.APP_STATE.addToHomeScreen"),
    add: message("kit.APP_STATE.add"),
    file: message("kit.APP_STATE.file"),
    addToDock: message("kit.APP_STATE.addToDock"),
  } as const;
  const REOPENED_WORDS = {
    "new-version": message("kit.REOPENED.new-version"),
    "gpu-lost": message("kit.REOPENED.gpu-lost"),
    "browser-discarded": message("kit.REOPENED.browser-discarded"),
    "connection-back": message("kit.REOPENED.connection-back"),
  } as const;
  const formatArmyFoodRequirement = ({
    missingWheat,
    missingFish,
  }: {
    missingWheat: number;
    missingFish: number;
  }): string => {
    const missingParts = [
      missingWheat > 0
        ? message("kit.formatArmyFoodRequirement.missingParts.0", { missingWheat: formatCharge(missingWheat) })
        : null,
      missingFish > 0
        ? message("kit.formatArmyFoodRequirement.missingParts.1", { missingFish: formatCharge(missingFish) })
        : null,
    ].filter(Boolean);
    if (missingParts.length === 0) return "";
    if (missingParts.length === 1) return missingParts[0] ?? "";
    return message("kit.formatArmyFoodRequirement", {
      value: missingParts.slice(0, -1).join(", "),
      value2: missingParts[missingParts.length - 1],
    });
  };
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
    if (travelBlocked && exploreBlocked) return message("kit.getArmyReadinessTitle");
    if (travelBlocked) return message("kit.getArmyReadinessTitle.2");
    if (exploreBlocked) return message("kit.getArmyReadinessTitle.3");
    return message("kit.getArmyReadinessTitle.4");
  };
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
      staminaBlocked
        ? message("kit.formatTravelBlockedSummary.requirements.0", { minTravelStamina: formatCharge(minTravelStamina) })
        : null,
      formatArmyFoodRequirement({ missingWheat, missingFish }) || null,
    ].filter(Boolean);
    if (requirements.length === 0) return null;
    return message("kit.formatTravelBlockedSummary", {
      value: requirements.join(message("kit.formatTravelBlockedSummary.2")),
    });
  };
  const formatFoodBlock = (block: {
    action: "travel" | "explore";
    perStep: ArmyFoodRequirement;
    food: ArmyFoodBalance;
  }): string => {
    const part = (amount: number, label: string, write: (amount: number) => string) =>
      amount > 0 ? message("kit.formatFoodBlock.part", { amount: write(amount), label }) : null;
    const cost = [
      part(block.perStep.wheatPayAmount, message("kit.formatFoodBlock.cost.0"), formatCharge),
      part(block.perStep.fishPayAmount, message("kit.formatFoodBlock.cost.1"), formatCharge),
    ]
      .filter(Boolean)
      .join(message("kit.formatFoodBlock.cost"));
    const held = [
      part(Math.max(0, block.food.wheat), message("kit.formatFoodBlock.held.0"), formatAmount) ??
        (block.perStep.wheatPayAmount > 0 ? message("kit.formatFoodBlock.held.0.2") : null),
      block.perStep.fishPayAmount > 0
        ? (part(Math.max(0, block.food.fish), message("kit.formatFoodBlock.held.1"), formatAmount) ??
          message("kit.formatFoodBlock.held.1.2"))
        : null,
    ]
      .filter(Boolean)
      .join(message("kit.formatFoodBlock.held"));
    const verb =
      block.action === "travel" ? message("kit.formatFoodBlock.verb") : message("kit.formatFoodBlock.verb.2");
    const step =
      block.action === "travel" ? message("kit.formatFoodBlock.step") : message("kit.formatFoodBlock.step.2");
    return message("kit.formatFoodBlock", { verb, step, cost, held });
  };
  const relicShortName = (relicId: ResourcesIds): string => {
    return resourceName(relicId, false).replace(message("kit.relicShortName"), "");
  };
  function figureStep(from: string, to: string): string;
  function figureStep(from: RankedWords | string, to: RankedWords | string): RankedWords | string;
  function figureStep(from: RankedWords | string, to: RankedWords | string): RankedWords | string {
    if (typeof from === "string" && typeof to === "string") return figureStepPieces(from, to).join(" ");
    return [...asRanked(from), ` ${FIGURE_STEP_MARK} `, ...asRanked(to)];
  }
  const FIGURE_STEP_MARK = "→";
  const figureStepPieces = (from: string, to: string): [string, string] => [
    from,
    message("kit.figureStepPieces.1", { FIGURE_STEP_MARK, to }),
  ];
  const LESS_WORD = message("kit.LESS_WORD");
  const RESEARCH_TREE = {
    ready: (count: number) => message("kit.RESEARCH_TREE.ready", { count: formatExact(count) }),
    sendFailed: message("kit.RESEARCH_TREE.sendFailed"),
    onItsWay: message("kit.RESEARCH_TREE.onItsWay"),
    currentEra: message("kit.RESEARCH_TREE.currentEra"),
    states: { short: message("kit.RESEARCH_TREE.states.short"), done: message("kit.RESEARCH_TREE.states.done") },
    names: {
      fields: message("kit.RESEARCH_TREE.names.fields"),
      tools: message("kit.RESEARCH_TREE.names.tools"),
      conscription: message("kit.RESEARCH_TREE.names.conscription"),
      oathSlots: message("kit.RESEARCH_TREE.names.oathSlots"),
      stamina: message("kit.RESEARCH_TREE.names.stamina"),
      rations: message("kit.RESEARCH_TREE.names.rations"),
      doctrine: sharedWords.trainingFocus,
      packLoad: message("kit.RESEARCH_TREE.names.packLoad"),
      architecture: message("kit.RESEARCH_TREE.names.architecture"),
      troopCapacity: message("kit.RESEARCH_TREE.names.troopCapacity"),
      homecoming: message("kit.RESEARCH_TREE.names.homecoming"),
    },
    lines: {
      fields: message("kit.RESEARCH_TREE.lines.fields"),
      tools: message("kit.RESEARCH_TREE.lines.tools"),
      conscription: message("kit.RESEARCH_TREE.lines.conscription"),
      oathSlots: (slots: number) =>
        slots < 2 ? message("kit.RESEARCH_TREE.lines.oathSlots") : message("kit.RESEARCH_TREE.lines.oathSlots.2"),
      stamina: (step: string) => message("kit.RESEARCH_TREE.lines.stamina", { step }),
      rations: (step: string) => message("kit.RESEARCH_TREE.lines.rations", { step }),
      doctrine: (step: string) => message("kit.RESEARCH_TREE.lines.doctrine", { step }),
      packLoad: message("kit.RESEARCH_TREE.lines.packLoad"),
      architecture: message("kit.RESEARCH_TREE.lines.architecture"),
      troopCapacity: message("kit.RESEARCH_TREE.lines.troopCapacity"),
      homecoming: (step: string, cap: string) => message("kit.RESEARCH_TREE.lines.homecoming", { step, cap, DEEP }),
    },
    doctrine: {
      kind: message("kit.RESEARCH_TREE.doctrine.kind"),
      pick: message("kit.RESEARCH_TREE.doctrine.pick"),
      none: message("kit.RESEARCH_TREE.doctrine.none"),
      raises: (percent: string, troops: string) => message("kit.RESEARCH_TREE.doctrine.raises", { percent, troops }),
      moves: (from: string, lost: string, to: string, gained: string) =>
        message("kit.RESEARCH_TREE.doctrine.moves", { from, lost, to, gained }),
    },
    level: (level: number) => message("kit.RESEARCH_TREE.level", { level: formatExact(level) }),
    oathSlots: (count: number) =>
      formatCount(count, {
        one: message("kit.RESEARCH_TREE.oathSlots.one"),
        ...otherForms("kit.RESEARCH_TREE.oathSlots.other"),
      }),
    oathLocked: LOCKED,
    oathEarn: message("kit.RESEARCH_TREE.oathEarn", { SITE_OATH_label: SITE_OATH.label, SHRINE }),
    effects: {
      stamina: (value: string) => message("kit.RESEARCH_TREE.effects.stamina", { value }),
      rations: (value: string) => message("kit.RESEARCH_TREE.effects.rations", { value }),
      troops: (value: string) => message("kit.RESEARCH_TREE.effects.troops", { value }),
      homecoming: (percent: string) => message("kit.RESEARCH_TREE.effects.homecoming", { percent }),
    },
    caption: {
      homecoming: message("kit.RESEARCH_TREE.caption.homecoming"),
      slots: message("kit.RESEARCH_TREE.caption.slots"),
      rations: message("kit.RESEARCH_TREE.caption.rations", { WHEAT }),
      stamina: message("kit.RESEARCH_TREE.caption.stamina", { STAMINA }),
      atSite: (site: string) => message("kit.RESEARCH_TREE.caption.atSite", { site }),
      well: (percent: string) => message("kit.RESEARCH_TREE.caption.well", { percent }),
      spire: message("kit.RESEARCH_TREE.caption.spire", { DEEP }),
    },
    loreNames: {
      well: message("kit.RESEARCH_TREE.loreNames.well"),
      shrine: message("kit.RESEARCH_TREE.loreNames.shrine"),
      spire: message("kit.RESEARCH_TREE.loreNames.spire"),
    },
    loreEffects: {
      well: (percent: string) => message("kit.RESEARCH_TREE.loreEffects.well", { percent, STAMINA, WELL }),
      shrine: message("kit.RESEARCH_TREE.loreEffects.shrine"),
      spire: message("kit.RESEARCH_TREE.loreEffects.spire", { DEEP, SPIRE }),
    },
    loreDescriptions: {
      well: (percent: string) =>
        message("kit.RESEARCH_TREE.loreDescriptions.well", { WELL, WELL2: WELL, percent, STAMINA }),
      shrine: message("kit.RESEARCH_TREE.loreDescriptions.shrine", { SHRINE, SHRINE2: SHRINE }),
      spire: message("kit.RESEARCH_TREE.loreDescriptions.spire", { SPIRE, SPIRE2: SPIRE, DEEP }),
    },
    needsLevel: (level: string) => message("kit.RESEARCH_TREE.needsLevel", { level }),
    rankMet: (level: string) => message("kit.RESEARCH_TREE.rankMet", { level }),
    needsFirst: (what: string) => message("kit.RESEARCH_TREE.needsFirst", { what }),
    needsEssence: (amount: string) => message("kit.RESEARCH_TREE.needsEssence", { amount, ESSENCE }),
    held: (have: string, need: string) => message("kit.RESEARCH_TREE.held", { ESSENCE, have, need }),
    upgrade: UPGRADE,
    levelUpCastle: message("kit.RESEARCH_TREE.levelUpCastle"),
    less: message("kit.RESEARCH_TREE.less", { LESS_WORD }),
    step: figureStep,
    reaches: (next: string) => message("kit.RESEARCH_TREE.reaches", { FIGURE_STEP_MARK, next }),
    price: (essence: string) => message("kit.RESEARCH_TREE.price", { essence, ESSENCE }),
  } as const;
  const ARMY_MANAGEMENT = {
    remove: message("kit.ARMY_MANAGEMENT.remove"),
    deleteArmy: message("kit.ARMY_MANAGEMENT.deleteArmy"),
    deleting: message("kit.ARMY_MANAGEMENT.deleting"),
    confirmDelete: message("kit.ARMY_MANAGEMENT.confirmDelete"),
    loss: message("kit.ARMY_MANAGEMENT.loss"),
    deleteFailed: message("kit.ARMY_MANAGEMENT.deleteFailed"),
    noTroopsAvailable: (troop: string) => message("kit.ARMY_MANAGEMENT.noTroopsAvailable", { troop }),
  } as const;
  const ORDER_BUSY = message("kit.ORDER_BUSY");
  const ORDER_NOT_SENT = message("kit.ORDER_NOT_SENT");
  const ORDER_OUT_OF_REACH = message("kit.ORDER_OUT_OF_REACH");
  const ATTACK_NOT_SENT = message("kit.ATTACK_NOT_SENT");
  const GUARD_WORDS = {
    guardStamina: (stamina: string) => message("kit.GUARD.guardStamina", { stamina }),
    remove: message("kit.GUARD.remove"),
    removing: message("kit.GUARD.removing"),
    confirmRemove: (slot: number) => message("kit.GUARD.confirmRemove", { slot }),
    removeFailed: message("kit.GUARD.removeFailed"),
    rebuilding: message("kit.GUARD.rebuilding"),
    lostForGood: message("kit.GUARD.lostForGood"),
    slotTitle: (slot: number) => message("kit.GUARD.slotTitle", { slot }),
    slotRebuilding: (slot: number) => message("kit.GUARD.slotRebuilding", { slot }),
    slotEmpty: (slot: number) => message("kit.GUARD.slotEmpty", { slot }),
  } as const;
  const QUICK_ATTACK_WORDS = {
    loadingInfo: message("kit.QUICK_ATTACK.loadingInfo"),
    takeUnopposed: message("kit.QUICK_ATTACK.takeUnopposed"),
    guardSurvivors: message("kit.QUICK_ATTACK.guardSurvivors"),
    take: message("kit.QUICK_ATTACK.take"),
    attack: message("kit.QUICK_ATTACK.attack"),
    close: message("kit.QUICK_ATTACK.close"),
    noTarget: message("kit.QUICK_ATTACK.noTarget"),
    yourForces: message("kit.QUICK_ATTACK.yourForces"),
    activeGuard: message("kit.QUICK_ATTACK.activeGuard"),
    defenders: message("kit.QUICK_ATTACK.defenders"),
    postFight: message("kit.QUICK_ATTACK.postFight"),
    active: message("kit.QUICK_ATTACK.active"),
    certainLoss: message("kit.QUICK_ATTACK.certainLoss"),
    details: message("kit.QUICK_ATTACK.details"),
  } as const;
  const LAND_WORDS = {
    forest: { name: message("kit.LAND.forest.name"), fight: message("kit.LAND.forest.fight") },
    open: { name: message("kit.LAND.open.name"), fight: message("kit.LAND.open.fight") },
    snowAndShore: { name: message("kit.LAND.snowAndShore.name"), fight: message("kit.LAND.snowAndShore.fight") },
  } as const satisfies Record<Land, { name: string; fight: string }>;
  const BATTLE_OUTCOME_WORDS = {
    Victory: message("kit.BATTLE_OUTCOME.Victory"),
    Defeat: message("kit.BATTLE_OUTCOME.Defeat"),
    Draw: message("kit.BATTLE_OUTCOME.Draw"),
  } as const;
  const VILLAGE_INFO_TITLE = message("kit.VILLAGE_INFO_TITLE");
  const PROVISION_WORDS = {
    rejected: message("kit.PROVISION.rejected"),
    paused: (names: string, reason: string) => message("kit.PROVISION.paused", { names, reason }),
    failed: (names: string, attempt: number, reason: string, next: string) =>
      message("kit.PROVISION.failed", { names, attempt, reason, next }),
    givingUp: message("kit.PROVISION.givingUp"),
    retryIn: (heads: number) =>
      message("kit.PROVISION.retryIn", {
        heads: formatCount(heads, {
          one: message("kit.PROVISION.retryIn.one"),
          ...otherForms("kit.PROVISION.retryIn.other"),
        }),
      }),
  } as const;
  const AUTOMATION_RUNNER_WORDS = {
    waiting: message("kit.AUTOMATION_RUNNER.waiting"),
  } as const;
  const ARMY_RELIC_SLOTS = ARMY_RELIC_KINDS.length;
  const RELIC_WORDS = {
    useFailed: message("kit.RELIC.useFailed"),
    title: message("kit.RELIC.title"),
    kinds: sharedWords.armyRelicKindNames,
    empty: message("kit.RELIC.empty"),
    switchOn: message("kit.RELIC.switchOn"),
    switching: message("kit.RELIC.switching"),
    timeLeft: (left: string) => message("kit.RELIC.timeLeft", { left }),
    unused: message("kit.RELIC.unused"),
    mergeHint: message("kit.RELIC.mergeHint"),
    tierLadderTitle: (kind: string) => message("kit.RELIC.tierLadderTitle", { kind }),
    tierInfoLabel: (kind: string) => message("kit.RELIC.tierInfoLabel", { kind }),
    filling: message("kit.RELIC.filling"),
    fillFailed: message("kit.RELIC.fillFailed"),
  } as const;
  const STAMINA_TITLE = message("kit.STAMINA_TITLE");
  const PICK_EFFECT_WORDS = {
    less: LESS_WORD,
    damageDealt: message("kit.PICK_EFFECT.damageDealt"),
    damageTaken: message("kit.PICK_EFFECT.damageTaken"),
    damageTakenScope: (scope: string) => message("kit.PICK_EFFECT.damageTakenScope", { scope }),
    staminaRegen: message("kit.PICK_EFFECT.staminaRegen", { STAMINA_TITLE }),
    oathStaminaRegen: message("kit.PICK_EFFECT.oathStaminaRegen", { STAMINA }),
    battleDamageDealt: message("kit.PICK_EFFECT.battleDamageDealt"),
    battleDamageTaken: message("kit.PICK_EFFECT.battleDamageTaken"),
    damageTakenGuarding: message("kit.PICK_EFFECT.damageTakenGuarding"),
    siteRewardsUnderLoss: (loss: string) => message("kit.PICK_EFFECT.siteRewardsUnderLoss", { loss }),
    siteRewards: message("kit.PICK_EFFECT.siteRewards"),
    revealTileStamina: message("kit.PICK_EFFECT.revealTileStamina", { STAMINA }),
    twinsDamage: message("kit.PICK_EFFECT.twinsDamage"),
    furyRefundPercent: message("kit.PICK_EFFECT.furyRefundPercent", { STAMINA }),
    furyRefund: message("kit.PICK_EFFECT.furyRefund", { STAMINA }),
    wellRefill: message("kit.PICK_EFFECT.wellRefill", { WELL, STAMINA }),
    detectionHero: (count: string) => message("kit.PICK_EFFECT.detectionHero", { count }),
    detectionUnit: message("kit.PICK_EFFECT.detectionUnit"),
    skillDamage: (below: string) => message("kit.PICK_EFFECT.skillDamage", { below, STAMINA }),
    revealRewards: message("kit.PICK_EFFECT.revealRewards"),
    titansMax: (from: string, to: string) =>
      message("kit.PICK_EFFECT.titansMax", { STAMINA, from: figureStep(from, to) }),
    titansMaxGain: message("kit.PICK_EFFECT.titansMaxGain", { STAMINA }),
    deepPoison: message("kit.PICK_EFFECT.deepPoison", { DEEP }),
    deepPoisonTitle: DEEP_WORDS.poisonTitle,
    deepPoisonTroops: (troops: number) =>
      message("kit.PICK_EFFECT.deepPoisonTroops", { DEEP, troops: formatExact(troops) }),
    troopsLostPerTick: message("kit.PICK_EFFECT.troopsLostPerTick"),
    attackStaminaCost: message("kit.PICK_EFFECT.attackStaminaCost", { STAMINA }),
  } as const;
  const OATH_RULE_WORDS = {
    giants: (less: string) => message("kit.OATH_RULE.giants", { less, DEEP }),
    perfection: (more: string, loss: string) => message("kit.OATH_RULE.perfection", { loss, more, DEEP }),
    rage: (more: string) => message("kit.OATH_RULE.rage", { more, DEEP }),
    fox: (less: string) => message("kit.OATH_RULE.fox", { less, STAMINA }),
    twins: (share: string) => message("kit.OATH_RULE.twins", { share, STAMINA }),
    fury: (back: string) => message("kit.OATH_RULE.fury", { back, STAMINA }),
    reflection: (oathRefill: string, baseRefill: string) =>
      message("kit.OATH_RULE.reflection", { WELL, STAMINA, oathRefill, baseRefill }),
    detection: (count: string) => message("kit.OATH_RULE.detection", { count }),
    skill: (below: string, more: string) => message("kit.OATH_RULE.skill", { below, STAMINA, more }),
    brilliance: (more: string) => message("kit.OATH_RULE.brilliance", { more, DEEP }),
    protection: (less: string) => message("kit.OATH_RULE.protection", { less, DEEP }),
    power: (more: string, twins: string) => message("kit.OATH_RULE.power", { more, twins }),
    titans: (gain: string) => message("kit.OATH_RULE.titans", { gain, STAMINA, STAMINA3: STAMINA, gain4: gain }),
    vitriol: (troops: string) => message("kit.OATH_RULE.vitriol", { DEEP, troops }),
    anger: (cost: string) => message("kit.OATH_RULE.anger", { cost, STAMINA }),
    enlightenment: (perMinute: string) => message("kit.OATH_RULE.enlightenment", { STAMINA, perMinute }),
  } as const;
  const REALM_SIDE_WORDS = {
    invited: (sender: string | null, invited: string, realms: string) =>
      message("kit.REALM_SIDE.invited", { sender: sharerName(sender), invited, realms }),
    picked: (picked: string, realms: string) => message("kit.REALM_SIDE.picked", { picked, realms }),
    kept: (kept: string, realms: string) => message("kit.REALM_SIDE.kept", { kept, realms }),
    playRealm: message("kit.REALM_SIDE.playRealm"),
    keeps: message("kit.REALM_SIDE.keeps"),
    apart: (sender: string | null) =>
      message("kit.REALM_SIDE.apart", { sender: sharerName(sender), FACTION_one: FACTION.one }),
    loses: message("kit.REALM_SIDE.loses"),
  } as const;
  const INVITED = message("kit.INVITED");
  const ASPECT_STEP_WORDS = {
    title: message("kit.ASPECT_STEP.title", { FACTION_one: FACTION.one }),
    filterByAspect: message("kit.ASPECT_STEP.filterByAspect", { FACTION_one: FACTION.one }),
    line: message("kit.ASPECT_STEP.line"),
    orderBinds: message("kit.ASPECT_STEP.orderBinds", { FACTION_one: FACTION.one }),
    members: (count: number) =>
      formatCount(count, {
        one: message("kit.ASPECT_STEP.members.one"),
        ...otherForms("kit.ASPECT_STEP.members.other"),
      }),
    join: (aspect: string) => message("kit.ASPECT_STEP.join", { aspect }),
    keptUnread: message("kit.ASPECT_STEP.keptUnread", { FACTION_one: FACTION.one }),
    invitedBy: (sender: string | null) =>
      sender === null ? INVITED : message("kit.ASPECT_STEP.invitedBy", { sender }),
    inviteUnread: message("kit.ASPECT_STEP.inviteUnread", { FACTION_one: FACTION.one }),
  } as const;
  const TROOP_TRANSFER_WORDS = {
    title: message("kit.TROOP_TRANSFER.title"),
    send: message("kit.TROOP_TRANSFER.send"),
    troops: message("kit.TROOP_TRANSFER.troops"),
    relics: message("kit.TROOP_TRANSFER.relics"),
    failed: message("kit.TROOP_TRANSFER.failed"),
    processing: message("kit.TROOP_TRANSFER.processing"),
    direction: message("kit.TROOP_TRANSFER.direction"),
    swap: message("kit.TROOP_TRANSFER.swap"),
    explorerToStructure: message("kit.TROOP_TRANSFER.explorerToStructure"),
    structureToExplorer: message("kit.TROOP_TRANSFER.structureToExplorer"),
    explorerToExplorer: message("kit.TROOP_TRANSFER.explorerToExplorer"),
    needs: (wanted: string, held: string) => message("kit.TROOP_TRANSFER.needs", { wanted, held }),
    explorerNotOwned: message("kit.TROOP_TRANSFER.explorerNotOwned"),
    troopsDiffer: (incoming: string, holder: string) =>
      message("kit.TROOP_TRANSFER.troopsDiffer", { incoming, holder }),
    chooseGuardSlot: message("kit.TROOP_TRANSFER.chooseGuardSlot"),
    chooseAmount: message("kit.TROOP_TRANSFER.chooseAmount"),
    slotRebuilding: (wait: string) => message("kit.TROOP_TRANSFER.slotRebuilding", { wait }),
    noChange: message("kit.TROOP_TRANSFER.noChange"),
    gain: message("kit.TROOP_TRANSFER.gain"),
    sent: message("kit.TROOP_TRANSFER.sent"),
    remaining: message("kit.TROOP_TRANSFER.remaining"),
    arriving: message("kit.TROOP_TRANSFER.arriving"),
    structureBalance: message("kit.TROOP_TRANSFER.structureBalance"),
    explorer: message("kit.TROOP_TRANSFER.explorer"),
    fromExplorer: message("kit.TROOP_TRANSFER.fromExplorer"),
    toExplorer: message("kit.TROOP_TRANSFER.toExplorer"),
    troopCount: message("kit.TROOP_TRANSFER.troopCount"),
    noTroops: message("kit.TROOP_TRANSFER.noTroops"),
    balance: message("kit.TROOP_TRANSFER.balance"),
    notOwnedHere: message("kit.TROOP_TRANSFER.notOwnedHere"),
    remove: message("kit.TROOP_TRANSFER.remove"),
    select: message("kit.TROOP_TRANSFER.select"),
    available: (amount: string) => message("kit.TROOP_TRANSFER.available", { amount }),
    unknown: message("kit.TROOP_TRANSFER.unknown"),
    selectAll: message("kit.TROOP_TRANSFER.selectAll"),
    unselectAll: message("kit.TROOP_TRANSFER.unselectAll"),
    noRelics: message("kit.TROOP_TRANSFER.noRelics"),
  } as const;
  const ARMY_CREATION_WORDS = {
    unexplored: message("kit.ARMY_CREATION.unexplored"),
    limitUnknown: message("kit.ARMY_CREATION.limitUnknown"),
    fieldSlotsInUse: (max: number) =>
      message("kit.ARMY_CREATION.fieldSlotsInUse", {
        max: formatCount(max, {
          one: message("kit.ARMY_CREATION.fieldSlotsInUse.one"),
          ...otherForms("kit.ARMY_CREATION.fieldSlotsInUse.other"),
        }),
      }),
    defenseSlotsHold: (max: number) =>
      message("kit.ARMY_CREATION.defenseSlotsHold", {
        max: formatCount(max, {
          one: message("kit.ARMY_CREATION.defenseSlotsHold.one"),
          ...otherForms("kit.ARMY_CREATION.defenseSlotsHold.other"),
        }),
      }),
    noDefenseSlots: message("kit.ARMY_CREATION.noDefenseSlots"),
    attackTab: (count: number, max: number | string) => message("kit.ARMY_CREATION.attackTab", { count, max }),
    attackTitle: (count: number, max: number | string) => message("kit.ARMY_CREATION.attackTitle", { count, max }),
    defenseTab: (count: number | string, max: number) => message("kit.ARMY_CREATION.defenseTab", { count, max }),
    defenseTitle: (count: number | string, max: number) => message("kit.ARMY_CREATION.defenseTitle", { count, max }),
    upgradeToUnlock: message("kit.ARMY_CREATION.upgradeToUnlock"),
    existingArmies: message("kit.ARMY_CREATION.existingArmies"),
    noneDeployed: message("kit.ARMY_CREATION.noneDeployed"),
    stamina: STAMINA_TITLE,
    navigateToArmy: message("kit.ARMY_CREATION.navigateToArmy"),
    troopsLost: message("kit.ARMY_CREATION.troopsLost"),
    deployTile: message("kit.ARMY_CREATION.deployTile"),
    tileName: (place: string, state: string) => message("kit.ARMY_CREATION.tileName", { place, state }),
    upper: (side: string) => message("kit.ARMY_CREATION.upper", { side }),
    lower: (side: string) => message("kit.ARMY_CREATION.lower", { side }),
    sideLeft: message("kit.ARMY_CREATION.sideLeft"),
    sideRight: message("kit.ARMY_CREATION.sideRight"),
    left: message("kit.ARMY_CREATION.left"),
    right: message("kit.ARMY_CREATION.right"),
    free: message("kit.ARMY_CREATION.free"),
    slotHolds: (slot: number, troops: string) => message("kit.ARMY_CREATION.slotHolds", { slot, troops }),
    slotRebuildsIn: (slot: number, wait: string) => message("kit.ARMY_CREATION.slotRebuildsIn", { slot, wait }),
    allSlotsOccupied: message("kit.ARMY_CREATION.allSlotsOccupied"),
    reinforcing: (troops: string) => message("kit.ARMY_CREATION.reinforcing", { troops }),
    raiseFailed: message("kit.ARMY_CREATION.raiseFailed"),
    trainedAt: (name: string, from: string) => message("kit.ARMY_CREATION.trainedAt", { name, from }),
    fromEach: (inputs: readonly string[]) =>
      message("kit.ARMY_CREATION.fromEach", { value: inputs.join(message("kit.ARMY_CREATION.fromEach.2")) }),
    noneYet: (name: string, wait: string) => message("kit.ARMY_CREATION.noneYet", { name, wait }),
  } as const;
  const BATTLE_LAB_WORDS = {
    title: message("kit.BATTLE_LAB.title"),
    defenderEthereal: message("kit.BATTLE_LAB.defenderEthereal"),
    attacker: message("kit.BATTLE_LAB.attacker"),
    defender: message("kit.BATTLE_LAB.defender"),
    versus: VERSUS,
    stamina: STAMINA_TITLE,
    type: message("kit.BATTLE_LAB.type"),
    tier: message("kit.BATTLE_LAB.tier"),
    resetToLive: message("kit.BATTLE_LAB.resetToLive"),
    environment: message("kit.BATTLE_LAB.environment"),
    terrain: (ethereal: boolean) =>
      ethereal ? message("kit.BATTLE_LAB.terrain") : message("kit.BATTLE_LAB.terrain.2"),
    biome: message("kit.BATTLE_LAB.biome"),
    parameters: message("kit.BATTLE_LAB.parameters"),
    resetToDefaults: message("kit.BATTLE_LAB.resetToDefaults"),
    losses: message("kit.BATTLE_LAB.losses"),
    after: message("kit.BATTLE_LAB.after"),
    troopsAfter: message("kit.BATTLE_LAB.troopsAfter"),
    slot: (slot: number) => message("kit.BATTLE_LAB.slot", { slot }),
    attackerShare: (name: string, tribe: string | undefined) =>
      message("kit.BATTLE_LAB.attackerShare", {
        name,
        value: tribe ? message("kit.BATTLE_LAB.attackerShare.2", { tribe }) : "",
      }),
    defenderShare: (name: string, tribe: string | undefined) =>
      message("kit.BATTLE_LAB.defenderShare", {
        name,
        value: tribe ? message("kit.BATTLE_LAB.defenderShare.2", { tribe }) : "",
      }),
  } as const;
  const RESOURCE_TABLE_WORDS = {
    yourStructures: message("kit.RESOURCE_TABLE.yourStructures"),
  } as const;
  const CONSTRUCTION_WORDS = {
    buildFailed: message("kit.CONSTRUCTION.buildFailed"),
  } as const;
  const BUILDING_LINE_WORDS = {
    raise: (building: string) => message("kit.BUILDING_LINE.raise", { building }),
    canRaise: message("kit.BUILDING_LINE.canRaise"),
    raiseFailed: message("kit.BUILDING_LINE.raiseFailed"),
    lastOne: (resource: string) => message("kit.BUILDING_LINE.lastOne", { resource }),
    lastTroops: (troops: string) => message("kit.BUILDING_LINE.lastTroops", { troops }),
    mines: (troops: string) => message("kit.BUILDING_LINE.mines", { troops }),
    army: (troops: string) => message("kit.BUILDING_LINE.army", { troops }),
    opens: (levels: readonly number[]) =>
      message("kit.BUILDING_LINE.opens", { value: levels.join(message("kit.BUILDING_LINE.opens.2")) }),
    opensMines: (levels: readonly number[]) =>
      message("kit.BUILDING_LINE.opensMines", { value: levels.join(message("kit.BUILDING_LINE.opensMines.2")) }),
    opensArmies: (levels: readonly number[]) =>
      message("kit.BUILDING_LINE.opensArmies", { value: levels.join(message("kit.BUILDING_LINE.opensArmies.2")) }),
  } as const;
  const TROOP_ORDER_WORDS = {
    make: message("kit.TROOP_ORDER.make"),
    title: (troops: string) => message("kit.TROOP_ORDER.title", { troops }),
    makeCount: (count: number) => message("kit.TROOP_ORDER.makeCount", { count: formatExact(count) }),
    howMany: (troops: string) => message("kit.TROOP_ORDER.howMany", { troops }),
    left: (count: number) => message("kit.TROOP_ORDER.left", { count: formatExact(count) }),
    readyIn: (time: string) => message("kit.TROOP_ORDER.readyIn", { time }),
    failed: message("kit.TROOP_ORDER.failed"),
  } as const;
  const PRODUCTION_WORDS = {
    notProducing: (resource: string) => message("kit.PRODUCTION.notProducing", { resource }),
    neverRunsOut: (resource: string) => message("kit.PRODUCTION.neverRunsOut", { resource }),
    timeLeft: (resource: string, time: string) => message("kit.PRODUCTION.timeLeft", { resource, time }),
    producingNow: (resource: string) => message("kit.PRODUCTION.producingNow", { resource }),
  } as const;
  const BUILDING_PANEL_WORDS = {
    noTileSelected: message("kit.BUILDING_PANEL.noTileSelected"),
    destroyFailed: message("kit.BUILDING_PANEL.destroyFailed"),
    noBuildingSelected: message("kit.BUILDING_PANEL.noBuildingSelected"),
    openPlot: message("kit.BUILDING_PANEL.openPlot"),
    produces: message("kit.BUILDING_PANEL.produces"),
    cost: message("kit.BUILDING_PANEL.cost"),
    confirmDelete: message("kit.BUILDING_PANEL.confirmDelete"),
    delete: message("kit.BUILDING_PANEL.delete"),
    refund: (labor: string) => message("kit.BUILDING_PANEL.refund", { labor, LABOR }),
    refundStorageFull: message("kit.BUILDING_PANEL.refundStorageFull"),
  } as const;
  const TILE_PANEL_WORDS = {
    loadingStructure: message("kit.TILE_PANEL.loadingStructure"),
    lookAt: (map: string) => message("kit.TILE_PANEL.lookAt", { map }),
    simulateTip: message("kit.TILE_PANEL.simulateTip"),
    simulate: message("kit.TILE_PANEL.simulate"),
    battle: message("kit.TILE_PANEL.battle"),
    biome: message("kit.TILE_PANEL.biome"),
    armyBonuses: message("kit.TILE_PANEL.armyBonuses"),
    yourArmy: message("kit.TILE_PANEL.yourArmy"),
    actions: message("kit.TILE_PANEL.actions"),
  } as const;
  const ARMY_WARNING_WORDS = {
    travelReady: message("kit.ARMY_WARNING.travelReady"),
    exploreReady: message("kit.ARMY_WARNING.exploreReady"),
    travelNeeds: (missing: string[]) =>
      message("kit.ARMY_WARNING.travelNeeds", { value: missing.join(message("kit.ARMY_WARNING.travelNeeds.2")) }),
    exploreNeeds: (missing: string[]) =>
      message("kit.ARMY_WARNING.exploreNeeds", { value: missing.join(message("kit.ARMY_WARNING.exploreNeeds.2")) }),
    staminaAtLeast: (stamina: number) => message("kit.ARMY_WARNING.staminaAtLeast", { stamina }),
    missing: (food: string) => message("kit.ARMY_WARNING.missing", { food }),
    foodReady: message("kit.ARMY_WARNING.foodReady"),
    statusMissing: (status: string, food: string) => message("kit.ARMY_WARNING.statusMissing", { status, food }),
    statusReady: (status: string) => message("kit.ARMY_WARNING.statusReady", { status }),
  } as const;
  const ENTITY_DETAIL_WORDS = {
    fieldDeployment: message("kit.ENTITY_DETAIL.fieldDeployment"),
    avatar: (name: string | undefined) => message("kit.ENTITY_DETAIL.avatar", { name }),
    unknown: message("kit.ENTITY_DETAIL.unknown"),
    other: message("kit.ENTITY_DETAIL.other"),
    deleting: message("kit.ENTITY_DETAIL.deleting"),
    deleteArmy: message("kit.ENTITY_DETAIL.deleteArmy"),
    restedIn: (time: string) => message("kit.ENTITY_DETAIL.restedIn", { time }),
    ready: message("kit.ENTITY_DETAIL.ready"),
    owner: message("kit.ENTITY_DETAIL.owner"),
    militia: message("kit.ENTITY_DETAIL.militia"),
    militiaTimer: message("kit.ENTITY_DETAIL.militiaTimer"),
    guards: message("kit.ENTITY_DETAIL.guards"),
    loadingGuards: message("kit.ENTITY_DETAIL.loadingGuards"),
    noDefenders: message("kit.ENTITY_DETAIL.noDefenders"),
    noResources: message("kit.ENTITY_DETAIL.noResources"),
    gives: message("kit.ENTITY_DETAIL.gives"),
    settleAsRealm: message("kit.ENTITY_DETAIL.settleAsRealm"),
    settleFailed: message("kit.ENTITY_DETAIL.settleFailed"),
    showing: (visible: number, total: number) => message("kit.ENTITY_DETAIL.showing", { visible, total }),
  } as const;
  const STRUCTURE_EDIT_WORDS = {
    title: message("kit.STRUCTURE_EDIT.title"),
    save: message("kit.STRUCTURE_EDIT.save"),
    nameLabel: message("kit.STRUCTURE_EDIT.nameLabel"),
    nameField: message("kit.STRUCTURE_EDIT.nameField"),
    namePlaceholder: message("kit.STRUCTURE_EDIT.namePlaceholder"),
    restore: message("kit.STRUCTURE_EDIT.restore"),
    originalName: (name: string) => message("kit.STRUCTURE_EDIT.originalName", { name }),
    onlyYou: message("kit.STRUCTURE_EDIT.onlyYou"),
  } as const;
  const STRUCTURE_ROW_WORDS = {
    guards: (count: string) => message("kit.STRUCTURE_ROW.guards", { count }),
    operating: message("kit.STRUCTURE_ROW.operating"),
    unfavorite: message("kit.STRUCTURE_ROW.unfavorite"),
    favorite: message("kit.STRUCTURE_ROW.favorite"),
    rename: message("kit.STRUCTURE_ROW.rename"),
    attention: message("kit.STRUCTURE_ROW.attention"),
    realmLevel: message("kit.STRUCTURE_ROW.realmLevel"),
    tilesTip: message("kit.STRUCTURE_ROW.tilesTip"),
    fieldArmiesTip: message("kit.STRUCTURE_ROW.fieldArmiesTip"),
    guardSlotsTip: message("kit.STRUCTURE_ROW.guardSlotsTip"),
  } as const;
  const HUD_WORDS = {
    openChat: message("kit.HUD.openChat"),
    map: message("kit.HUD.map"),
    log: message("kit.HUD.log"),
    details: message("kit.HUD.details"),
    compactHud: message("kit.HUD.compactHud"),
    closePanel: message("kit.HUD.closePanel"),
    hudTabs: message("kit.HUD.hudTabs"),
    structureActions: message("kit.HUD.structureActions"),
    noTileSelected: message("kit.HUD.noTileSelected"),
    gameControls: message("kit.HUD.gameControls"),
    gameStatus: message("kit.HUD.gameStatus"),
    mapNavigation: message("kit.HUD.mapNavigation"),
    guidedRail: message("kit.HUD.guidedRail"),
    tileDetails: message("kit.HUD.tileDetails"),
    holdings: message("kit.HUD.holdings"),
    events: message("kit.HUD.events"),
    openOrder: (order: string) => message("kit.HUD.openOrder", { order }),
    nextIdleArmy: message("kit.HUD.nextIdleArmy"),
    cycleArmies: message("kit.HUD.cycleArmies"),
    cycleStructures: message("kit.HUD.cycleStructures"),
    toggleView: message("kit.HUD.toggleView"),
    leaveLocalView: message("kit.HUD.leaveLocalView"),
    backOut: message("kit.HUD.backOut"),
    minimap: message("kit.HUD.minimap"),
    places: message("kit.HUD.places"),
    armyDetails: message("kit.HUD.armyDetails"),
  } as const;
  const STRUCTURE_PANEL_WORDS = {
    noResourcesYet: message("kit.STRUCTURE_PANEL.noResourcesYet"),
    noFilterMatch: message("kit.STRUCTURE_PANEL.noFilterMatch"),
    noMatching: message("kit.STRUCTURE_PANEL.noMatching"),
    militaryView: message("kit.STRUCTURE_PANEL.militaryView"),
    editStructure: message("kit.STRUCTURE_PANEL.editStructure"),
    eventLog: message("kit.STRUCTURE_PANEL.eventLog"),
    selectStructure: message("kit.STRUCTURE_PANEL.selectStructure"),
  } as const;
  const TOP_BAR_WORDS = {
    attentionNext: (items: number) => message("kit.TOP_BAR.attentionNext", { items }),
    attentionTitle: (locations: number) =>
      message("kit.TOP_BAR.attentionTitle", {
        locations: formatCount(locations, {
          one: message("kit.TOP_BAR.attentionTitle.one"),
          ...otherForms("kit.TOP_BAR.attentionTitle.other"),
        }),
      }),
    clockUnavailable: message("kit.TOP_BAR.clockUnavailable"),
    noTimeLimit: message("kit.TOP_BAR.noTimeLimit"),
    timeLeft: (time: string) => message("kit.TOP_BAR.timeLeft", { time }),
    gameClock: message("kit.TOP_BAR.gameClock"),
    gameSpent: message("kit.TOP_BAR.gameSpent"),
    gameFinished: message("kit.TOP_BAR.gameFinished"),
    gameEnded: message("kit.TOP_BAR.gameEnded"),
    seeResults: message("kit.TOP_BAR.seeResults"),
    resultsSoon: message("kit.TOP_BAR.resultsSoon"),
    selectStructureFirst: message("kit.TOP_BAR.selectStructureFirst"),
    account: message("kit.TOP_BAR.account"),
    asName: (name: string) => message("kit.TOP_BAR.asName", { name }),
    chooseName: message("kit.TOP_BAR.chooseName"),
    notSignedIn: message("kit.TOP_BAR.notSignedIn"),
    viewOnly: message("kit.TOP_BAR.viewOnly"),
    connecting: message("kit.TOP_BAR.connecting"),
    viewOnlyLine: message("kit.TOP_BAR.viewOnlyLine"),
    signingIn: message("kit.TOP_BAR.signingIn"),
    preparing: message("kit.TOP_BAR.preparing"),
    spectatingLine: message("kit.TOP_BAR.spectatingLine"),
    spectatingGame: message("kit.TOP_BAR.spectatingGame"),
    play: message("kit.TOP_BAR.play"),
    noRealmHere: message("kit.TOP_BAR.noRealmHere"),
    castleMaxed: message("kit.TOP_BAR.castleMaxed"),
    toLevel: (level: string) => message("kit.TOP_BAR.toLevel", { level }),
    nothingToPay: message("kit.TOP_BAR.nothingToPay"),
    levelGives: (level: string | null | undefined, gives: string) =>
      message("kit.TOP_BAR.levelGives", { value: level ?? message("kit.TOP_BAR.levelGives.2"), gives }),
    viewUpgradeRequirements: message("kit.TOP_BAR.viewUpgradeRequirements"),
  } as const;
  const OUT_OF_GAME = message("kit.OUT_OF_GAME");
  const BLITZ_STANDINGS_WORDS = {
    race: message("kit.BLITZ_STANDINGS.race"),
    points: message("kit.BLITZ_STANDINGS.points"),
    pays: message("kit.BLITZ_STANDINGS.pays"),
    nobody: message("kit.BLITZ_STANDINGS.nobody"),
    toWin: (points: string) => message("kit.BLITZ_STANDINGS.toWin", { points }),
  } as const;
  const partnerName = (partner: Partner) => PARTNER_NAMES[partner];
  const PARTNER_CHECK_WORDS = {
    title: (partner: Partner) => message("kit.PARTNER_CHECK.title", { partner: partnerName(partner) }),
    line: (partner: Partner) => message("kit.PARTNER_CHECK.line", { partner: partnerName(partner) }),
    check: message("kit.PARTNER_CHECK.check"),
    connecting: message("kit.PARTNER_CHECK.connecting"),
    sign: message("kit.PARTNER_CHECK.sign"),
    checking: (partner: Partner) => message("kit.PARTNER_CHECK.checking", { partner: partnerName(partner) }),
    verifiedTitle: (partner: Partner) => message("kit.PARTNER_CHECK.verifiedTitle", { partner: partnerName(partner) }),
    verifiedLine: (partner: Partner) => message("kit.PARTNER_CHECK.verifiedLine", { partner: partnerName(partner) }),
    notListedTitle: message("kit.PARTNER_CHECK.notListedTitle"),
    notListedLine: (partner: Partner) =>
      message("kit.PARTNER_CHECK.notListedLine", { partner: partnerName(partner), partner2: partnerName(partner) }),
    takenTitle: message("kit.PARTNER_CHECK.takenTitle"),
    takenLine: message("kit.PARTNER_CHECK.takenLine"),
    unprovenTitle: message("kit.PARTNER_CHECK.unprovenTitle"),
    unprovenLine: message("kit.PARTNER_CHECK.unprovenLine"),
    declined: message("kit.PARTNER_CHECK.declined"),
    failed: message("kit.PARTNER_CHECK.failed"),
    tryAnother: message("kit.PARTNER_CHECK.tryAnother"),
    tryAgain: TRY_AGAIN,
    close: CLOSE,
    cancel: CANCEL,
    notNow: NOT_NOW,
    ok: OK,
    player: message("kit.PARTNER_CHECK.player"),
    verified: (shortWallet: string) => message("kit.PARTNER_CHECK.verified", { shortWallet }),
  } as const;
  const HOLDINGS_WORDS = {
    findHolding: message("kit.HOLDINGS.findHolding"),
    holdNothing: message("kit.HOLDINGS.holdNothing"),
    kindCount: (plural: string, count: number) => message("kit.HOLDINGS.kindCount", { plural, count }),
    unpin: message("kit.HOLDINGS.unpin"),
    pin: message("kit.HOLDINGS.pin"),
    outOfGame: message("kit.HOLDINGS.outOfGame"),
    selectedHolding: message("kit.HOLDINGS.selectedHolding"),
    holding: message("kit.HOLDINGS.holding"),
    rename: message("kit.HOLDINGS.rename"),
    buildingSlots: (occupied: number | null, total: number | null) =>
      message("kit.HOLDINGS.buildingSlots", { occupied, total }),
  } as const;
  const LAUNCHER_HOME_WORDS = {
    tryAgain: TRY_AGAIN,
    games: message("kit.LAUNCHER_HOME.games"),
    skins: message("kit.LAUNCHER_HOME.skins"),
    go: message("kit.LAUNCHER_HOME.go"),
    newOffer: message("kit.LAUNCHER_HOME.newOffer"),
    about: message("kit.LAUNCHER_HOME.about"),
  } as const;
  const LAUNCHER_VICTORY_WORDS = {
    playAgain: message("kit.LAUNCHER_VICTORY.playAgain"),
    home: message("kit.LAUNCHER_VICTORY.home"),
    place: message("kit.LAUNCHER_VICTORY.place"),
  } as const;
  const PLACE_BAR_WORDS: Record<PlaceDoorName | "home" | "about", string> = {
    home: LAUNCHER_VICTORY_WORDS.home,
    skins: LAUNCHER_HOME_WORDS.skins,
    season: WORDS.season,
    shop: WORDS.shop,
    chat: CHAT_WORDS.chat,
    about: LAUNCHER_HOME_WORDS.about,
  };
  const LAUNCHER_GAMES_WORDS = {
    closed: message("kit.LAUNCHER_GAMES.closed"),
  } as const;
  const LAUNCHER_FOUNDING_WORDS = {
    create: message("kit.LAUNCHER_FOUNDING.create"),
    myRealm: message("kit.LAUNCHER_FOUNDING.myRealm"),
    freeRealm: message("kit.LAUNCHER_FOUNDING.freeRealm"),
    change: message("kit.LAUNCHER_FOUNDING.change"),
    all: message("kit.LAUNCHER_FOUNDING.all"),
  } as const;
  const en = {
    untrained: message("kit.untrained"),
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
    staminaWithReading,
    staminaLabel: staminaLabel,
    empire: EMPIRE,
    realm: REALM,
    cosmetics: COSMETICS_WORDS,
    armySkins: ARMY_SKIN_WORDS,
    mapView: MAP_VIEW,
    world: WORLD,
    realmCard: REALM_CARD_WORDS,
    research: RESEARCH,
    researchAvailable: message("kit.researchAvailable", { RESEARCH }),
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
    standings: message("kit.standings"),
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
    veilBoss: {
      ...VEIL_BOSS_WORDS,
      active: (kind: VeilBossKind, power: number, tickSeconds: number) =>
        VEIL_BOSS_WORDS.wins[kind](power, tickSeconds).replace(/^[^:：]+[:：]\s*/u, ""),
    },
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
    guardsLarger: (percent: number) =>
      message("kit.guardsLarger", { value: formatPercent(percent / 100, { signed: true }) }),
    ambush: {
      every: message("kit.ambush.every"),
      ranged: message("kit.ambush.ranged"),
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
    troopStorageAdds: (amount: number) =>
      message("kit.troopStorageAdds", { amount: formatShort(amount, { signed: true }) }),
    raisesBeside: raisesBeside,
    turn: TURN,
    turnBuilding: TURN_BUILDING,
    clearing: {
      name: message("kit.clearing.name"),
      meadow: message("kit.clearing.meadow"),
      freed: message("kit.clearing.freed"),
      next: (pet: string, day: number) => message("kit.clearing.next", { pet, value: layerName(1), day }),
      ended: message("kit.clearing.ended", { value: layerName(1) }),
      rings: clearingRings,
      strength: (pet: string, gain: string) => message("kit.clearing.strength", { pet, gain }),
      summary: (count: string, gain: string) => message("kit.clearing.summary", { count, gain }),
      waiting: (count: number) => message("kit.clearing.waiting", { count }),
      count: (count: number, total: number) => message("kit.clearing.count", { count, total }),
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
    adjacent: message("kit.places.adjacent"),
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
    changingView: message("kit.changingView"),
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
  return en;
}
export let words: Translation<ReturnType<typeof makeWords>> = makeWords();
onLanguageChange(() => {
  words = makeWords();
});

import {
  ACHIEVEMENT_PLACES,
  type AchievementName,
  type AchievementPlace,
  achievementTargets,
  questBonusPercent,
  questBonusPercents,
  SEAL_PRICE_CENTS,
  SHOP_PACKS,
} from "@bibliothecadao/eternum/game-client";
import { mapCenter, REALM_SKIN_FAMILIES } from "@bibliothecadao/eternum";
import type { HeraldFrontierLeaderboard } from "@bibliothecadao/eternum/game-sync";
import {
  deepSites,
  FRAGMENT_SPEND_COMMANDS,
  FRIEND_FRAGMENTS,
  type GloryTier,
  realmName,
  RESOURCE_PRECISION_BIGINT,
  STORE_PRODUCTS,
  StructureType,
  TROOP_SKINS,
  VICTORY_POINTS_MULTIPLIER,
  RealmLevels,
  aspectChatRoom,
  GLOBAL_CHAT_CHANNEL_ID,
} from "@bibliothecadao/types";
import { LORDS_ADDRESS, splitLordsPayment } from "@realms-world/chain";
import { realmsAccountAddress } from "@realms-world/identity/account";
import { achievementLine, STARKNET_WALLET_GRANT, starknetWalletGrantId } from "@realms-world/identity";
import { starknetWalletCredit } from "@bibliothecadao/eternum/starknet-wallet-grant";
import type { AccountHistory, Session, ShareTally, ShopPaymentMethods, WalletStanding } from "@realms-world/identity";

import { replyMetadata } from "@/ui/features/social/realtime-chat/model/reply";
import { type DoorwayView, doorwayView } from "@/ui/features/game-entry/doorway/doorway-view";
import { DEVICE_LIMIT_REACHED } from "@/hooks/context/gameplay-account-sync";

import type { BlitzQueue } from "../blitz-queue/blitz-queue";
import { realmHomeOf } from "../season";
import type { DirectoryGame } from "../herald";
import { nativeFactSchemaIdentity } from "../../../../../contracts/l3/world-native/schema/client.gen";
import { nativeAchievementConstants } from "../../../../../contracts/l3/world-native/schema/balance.gen";
import release from "../../../../../contracts/l3/world-native/schema/release-definition.json";
import { ARCHIVED_SEASONS, archivedSeason } from "../season-tab/archive/archive";
import { LAB_MAP_CENTER_OFFSET, type MomentRows, momentSnapshot } from "./lab-moment-rows";

import { releaseLine } from "../../../../../packages/core/src/test-support/releases";

const NOW = Math.floor(Date.now() / 1000);
const DAY = 86_400;
const LEFT_TODAY = 7 * 3600 + 14 * 60;

export const LAB_CHAIN = "0x5245414c4d53";

const LAB_WALLET = "0x04a1c0de5eed000000000000000000000000000000000000000000000009c2e";
const LAB_WALLET_CREDIT = starknetWalletCredit(BigInt(LAB_WALLET));

export const LAB_REALMS_WALLET = { address: LAB_WALLET, credentialId: "lab-passkey", publicKeyX: "0x1" };

const NOTHING_STANDS: WalletStanding = {
  backup: null,
  backupPage: "https://backup.realms.test",
  escape: { status: "none", kind: null, readyAt: null },
  coSignerReplacement: null,
  takenOver: false,
};
const LAB_BACKUP_WALLET = "0x71c7656ec7ab88b098defb751b7401b5f6d8976f";

export const LAB_WALLET_STANDINGS = {
  open: NOTHING_STANDS,
  held: { ...NOTHING_STANDS, backup: LAB_BACKUP_WALLET },
  taking: {
    ...NOTHING_STANDS,
    backup: LAB_BACKUP_WALLET,
    escape: { status: "waiting", kind: "backup", readyAt: Math.floor(Date.now() / 1000) + 7 * 86_400 },
  },
  taken: { ...NOTHING_STANDS, takenOver: true },
  closed: { ...NOTHING_STANDS, backupPage: null },
  update: { ...NOTHING_STANDS, coSignerReplacement: { from: "0x1", to: "0x2" } },
} as const satisfies Record<string, WalletStanding>;

export const LAB_SIGN_IN_PROVIDERS: string[] = ["discord"];

export const LAB_GUARDIAN = { accountClassHash: "0x3c4d", approver: "0x1a2b" };
const REALMS_ID = "0x7";
export const LAB_PLAYER = realmsAccountAddress(REALMS_ID, LAB_GUARDIAN.accountClassHash, LAB_GUARDIAN.approver);

export const LAB_SESSION: Session = {
  session: { id: "lab", expiresAt: "2099-01-01T00:00:00.000Z", userId: "lab" },
  user: {
    id: "lab",
    realmsId: REALMS_ID,
    name: "Maelis",
    email: "maelis@realms.test",
    createdAt: "2026-10-01T00:00:00.000Z",
    image: "04",
    emailVerified: true,
  },
} as unknown as Session;

const LAB_REALM_ID = 3098;
const { realm: LAB_REALM, aspect: LAB_ASPECT } = realmHomeOf(LAB_REALM_ID);

const REALM = {
  entity_id: 1,
  name: realmName(1),
  category: StructureType.Realm,
  level: 1,
  realm_id: LAB_REALM_ID,
  coord_x: null,
  coord_y: null,
  resources_packed: "0",
  aspect: LAB_ASPECT,
  order: LAB_REALM.order,
  has_wonder: false,
  realm_skin: 0,
};

const NEWCOMER: DirectoryGame["player_state"] = {
  registered: false,
  settled: false,
  held_realm_id: null,
  has_home_source: false,
  taken_realm_ids: [],
  fragments: 0,
  ancient_seal: false,
  structures: [],
};

const game = (over: Partial<DirectoryGame>): DirectoryGame => ({
  chainId: LAB_CHAIN,
  game_id: 1,
  name: "frontier-1",
  mode: "frontier",
  status: "Live",
  dev_mode_on: false,
  clock_scale: 1,
  expedition: null,
  clock: {
    start_settling_at: NOW - DAY,
    start_main_at: NOW - DAY,
    scheduled_end_at: NOW + 7 * DAY,
    end_at: NOW + 7 * DAY,
  },
  player_count: 0,
  player_state: {
    registered: false,
    settled: false,
    held_realm_id: null,
    has_home_source: false,
    taken_realm_ids: [],
    fragments: null,
    ancient_seal: false,
    structures: [],
  },
  registration: null,
  settled_realms_count: 0,
  settled_villages_count: 0,
  settlement: null,
  ...over,
});

export const LAB_ETERNAL_GLORY = {
  legend: String(182_400n * RESOURCE_PRECISION_BIGINT),
  violet: String(61_300n * RESOURCE_PRECISION_BIGINT),
  gold: String(24_900n * RESOURCE_PRECISION_BIGINT),
  silver: String(7_250n * RESOURCE_PRECISION_BIGINT),
  bronze: String(1_480n * RESOURCE_PRECISION_BIGINT),
  none: String(620n * RESOURCE_PRECISION_BIGINT),
} satisfies Record<GloryTier | "none", string>;

const owned = {
  registered: true,
  settled: true,
  held_realm_id: null,
  has_home_source: false,
  taken_realm_ids: [],
  fragments: 12_500,
  ancient_seal: false,
  eternal_glory: LAB_ETERNAL_GLORY.gold,
  structures: [REALM],
  today_quest: { quest_id: 2, progress: 0, target: 1, labor: 1_500 },
};

const LAB_QUEST_BONUS_PERCENT = questBonusPercent(release.definition.economy.quests.Some);
export const LAB_QUEST_BONUS = questBonusPercents(LAB_QUEST_BONUS_PERCENT);

/** Frontier's season on Day 12, the player's realm in it or not. */
const frontier = (withRealm: boolean) =>
  game({
    game_id: 1,
    name: "frontier-1",
    day_index: 11,
    day_ends_at: NOW + LEFT_TODAY,
    next_day_length: DAY,
    expedition: { day_unit_seconds: DAY, seed: "7" },
    season_number: 2,
    clock: {
      start_settling_at: NOW - 12 * DAY + LEFT_TODAY,
      start_main_at: NOW - 12 * DAY + LEFT_TODAY,
      scheduled_end_at: NOW + 20 * DAY,
      end_at: NOW + 20 * DAY,
    },
    player_count: 1240,
    aspect_members: { 1: 389, 2: 412, 3: 314, 4: 298 },
    aspect_race: {
      finish_height: 100_000,
      season_days: 50,
      heights: { 1: 64_000, 2: 78_500, 3: 41_000, 4: 29_000 },
      altar_threshold: 3_000,
      altars: {
        1: { Traveller: 400, Hunter: 1_240, Worker: 400, Warrior: 0 },
        2: { Traveller: 0, Hunter: 300, Worker: 960, Warrior: 0 },
        3: { Traveller: 1_500, Hunter: 0, Worker: 270, Warrior: 900 },
        4: { Traveller: 0, Hunter: 0, Worker: 0, Warrior: 540 },
      },
      boons: {
        1: { boon: "Hunter", banes: [] },
        2: { boon: null, banes: [{ kind: "Hunter", sender: 1 }] },
        3: { boon: null, banes: [] },
        4: { boon: null, banes: [] },
      },
    },
    quest_bonus_percent: LAB_QUEST_BONUS_PERCENT,
    fragment_spends: [...FRAGMENT_SPEND_COMMANDS],
    player_state: withRealm ? owned : null,
  });

const crowdedFrontier = (): DirectoryGame => {
  const running = frontier(true);
  const race = running.aspect_race!;
  return {
    ...running,
    aspect_race: {
      ...race,
      boons: {
        1: { boon: "Hunter", banes: [{ kind: "Worker", sender: 3 }] },
        2: { boon: "Warrior", banes: [{ kind: "Hunter", sender: 1 }] },
        3: { boon: "Worker", banes: [{ kind: "Warrior", sender: 2 }] },
        4: { boon: "Traveller", banes: [{ kind: "Worker", sender: 3 }] },
      },
    },
  };
};

const endedFrontier = game({
  game_id: 3,
  name: "frontier-0",
  status: "Ended",
  season_number: 1,
  clock: {
    start_settling_at: NOW - 50 * DAY,
    start_main_at: NOW - 50 * DAY,
    scheduled_end_at: NOW - 3600,
    end_at: NOW - 3600,
  },
  player_count: 1240,
  aspect_members: { 1: 389, 2: 412, 3: 314, 4: 298 },
  aspect_race: {
    finish_height: 100_000,
    season_days: 50,
    heights: { 1: 100_000, 2: 84_200, 3: 61_800, 4: 49_100 },
    winner: 1,
  },
  quest_bonus_percent: LAB_QUEST_BONUS_PERCENT,
  player_state: owned,
});

const endedSeasonTwo: DirectoryGame = {
  ...endedFrontier,
  name: "frontier-2",
  season_number: 2,
  player_state: { ...owned, fragments: 12_500 },
};

const seasonOfTheSamples = (): DirectoryGame => ({
  ...frontier(true),
  player_state: { ...owned, fragments: 12_500 },
});

const liveTestnet = game({
  game_id: 4,
  name: "testnet-1795479180",
  mode: "frontier",
  status: "Live",
  clock_scale: 1,
  season_number: null,
  day_index: 0,
  day_ends_at: NOW + LEFT_TODAY,
  next_day_length: DAY,
  clock: {
    start_settling_at: NOW - 3600,
    start_main_at: NOW - 3600,
    scheduled_end_at: NOW + 7 * DAY,
    end_at: NOW + 7 * DAY,
  },
  player_count: 142,
  player_state: null,
});

const rehearsal = (game_id: number, clock_scale: number, startsIn = -3600): DirectoryGame => ({
  ...liveTestnet,
  game_id,
  name: `testnet-${game_id}`,
  clock_scale,
  status: startsIn > 0 ? "Registration" : "Live",
  clock: {
    start_settling_at: NOW + startsIn,
    start_main_at: NOW + startsIn,
    scheduled_end_at: NOW + 7 * DAY,
    end_at: NOW + 7 * DAY,
  },
});

const liveBlitz = (member: boolean) =>
  game({
    game_id: 7,
    name: "blitz-1500-1",
    mode: "blitz",
    clock: {
      start_settling_at: NOW - 3600,
      start_main_at: NOW - 2400,
      scheduled_end_at: NOW + 5040,
      end_at: NOW + 5040,
    },
    player_count: 24,
    player_state: member ? owned : null,
  });
const eternum = game({
  game_id: 9,
  name: "eternum-1",
  mode: "eternum",
  status: "Registration",
  clock: {
    start_settling_at: NOW + 7 * DAY,
    start_main_at: NOW + 7 * DAY,
    scheduled_end_at: NOW + 60 * DAY,
    end_at: NOW + 60 * DAY,
  },
});

/** The same Eternum game open, the player on its roster: Enter. */
const openEternum = game({
  ...eternum,
  status: "Live",
  clock: {
    start_settling_at: NOW - DAY,
    start_main_at: NOW - DAY,
    scheduled_end_at: NOW + 60 * DAY,
    end_at: NOW + 60 * DAY,
  },
  player_state: {
    registered: true,
    settled: false,
    held_realm_id: null,
    has_home_source: false,
    taken_realm_ids: [],
    fragments: null,
    ancient_seal: false,
    structures: [],
  },
});

const accountHolding = (
  skins: readonly number[],
  state: { fragments?: number; ancient_seal?: boolean } = {},
): { signedIn: boolean; games: ReturnType<typeof game>[] } => ({
  signedIn: true,
  games: [
    {
      ...frontier(true),
      realm_skin_enabled: true,
      player_state: { ...owned, ...state, skins },
    },
    liveBlitz(false),
    eternum,
  ],
});

const questDone = (tier: GloryTier = "gold"): DirectoryGame => {
  const running = frontier(true);
  const quest = owned.today_quest;
  return {
    ...running,
    player_state: {
      ...owned,
      eternal_glory: LAB_ETERNAL_GLORY[tier],
      today_quest: { ...quest, progress: quest.target },
    },
  };
};

/** One state per screen the painted pass draws. */
export const LAB_SCREENS = {
  "quest-ready": { signedIn: true, games: [questDone(), liveBlitz(false), eternum] },
  "rank-violet": { signedIn: true, games: [questDone("violet"), liveBlitz(false), eternum] },
  "rank-legend": { signedIn: true, games: [questDone("legend"), liveBlitz(false), eternum] },
  "blitz-open": { signedIn: true, games: [frontier(true), liveBlitz(false), eternum] },
  "guard-attacked": { signedIn: true, games: [frontier(true), liveBlitz(false), eternum] },
  "two-games": { signedIn: true, games: [frontier(true), rehearsal(5, 12)] },
  "five-games": {
    signedIn: true,
    games: [frontier(true), liveTestnet, rehearsal(5, 12), rehearsal(6, 4), rehearsal(8, 12, 7_200)],
  },
  "first-visit": { signedIn: false, games: [frontier(false), liveBlitz(false), eternum] },
  preseason: { signedIn: false, games: [] },
  "preseason-member": { signedIn: true, games: [] },
  "preseason-chosen": { signedIn: true, games: [] },
  "preseason-sealed": { signedIn: true, games: [] },
  "preseason-returning": { signedIn: true, games: [endedFrontier] },
  "season-next": { signedIn: true, games: [] },
  "preseason-invited": { signedIn: false, games: [] },
  "preseason-invited-pick": { signedIn: true, games: [] },
  "preseason-testnet": { signedIn: false, games: [liveTestnet] },
  "preseason-testnet-chosen": { signedIn: true, games: [liveTestnet] },
  fragments: { signedIn: true, games: [frontier(true)] },
  home: { signedIn: true, games: [frontier(true), liveBlitz(false), eternum] },
  // Play for a player with the longest name an account takes (packages/identity account-rules), with the install
  // notice: the desktop bar must hold both at its narrowest width.
  "long-name": { signedIn: true, games: [frontier(true), liveBlitz(false), eternum] },
  // A player with no finished game yet (qa-app-1 P3-9), and a session that has claimed no name (qa-blitz-1 #3).
  "no-games": { signedIn: true, games: [frontier(true), liveBlitz(false), eternum] },
  // No Blitz anywhere, no slot open and no result left to open: Blitz's column says none is scheduled (live-qa-night-1
  // P3-12: it vanished from Play).
  "no-blitz": { signedIn: true, games: [frontier(true), eternum] },
  // The player's finished Blitz, its results not yet opened, leads Play: no Blitz open and the Frontier season over
  // (audit-1027 play 10: Blitz's column, and the way to the build orders, went with it).
  "blitz-results-lead": { signedIn: true, games: [endedFrontier, eternum] },
  // Only Eternum, not open yet: it leads Play, idle as its column would be, beside an idle Blitz; then open, to enter.
  "eternum-lead": { signedIn: true, games: [eternum] },
  "eternum-open": { signedIn: true, games: [openEternum] },
  unnamed: { signedIn: true, games: [frontier(true), liveBlitz(false), eternum] },
  "no-realm": {
    signedIn: true,
    games: [{ ...frontier(false), player_state: NEWCOMER }, liveBlitz(false), eternum],
  },
  "season-over": { signedIn: true, games: [endedSeasonTwo, liveBlitz(false), eternum] },
  // The same season's Results with a podium of one place (the owner's dev season of 2 November: the player alone and
  // paid) and of two.
  "season-over-one": { signedIn: true, games: [endedFrontier, liveBlitz(false), eternum] },
  "season-over-two": { signedIn: true, games: [endedFrontier, liveBlitz(false), eternum] },
  // No Frontier season listed, the last one settled into the history: production after its first season (10-31).
  "no-season": { signedIn: true, games: [liveBlitz(false), eternum] },
  "no-season-out": { signedIn: false, games: [liveBlitz(false), eternum] },
  "wallet-none": { signedIn: true, games: [frontier(true), liveBlitz(false), eternum] },
  "wallet-ready": { signedIn: true, games: [frontier(true), liveBlitz(false), eternum] },
  "wallet-migration": { signedIn: true, games: [frontier(true), liveBlitz(false), eternum] },
  "wallet-migrated": { signedIn: true, games: [frontier(true), liveBlitz(false), eternum] },
  "wallet-realms": { signedIn: true, games: [frontier(true), liveBlitz(false), eternum] },
  "dome-unlocked": accountHolding([REALM_SKIN_FAMILIES.STARKNET_REALM_SKIN], {
    fragments: LAB_WALLET_CREDIT.amount,
  }),
  "skins-season-1": accountHolding([REALM_SKIN_FAMILIES.SEASON_ONE_REALM_SKIN]),
  "skins-devcon": accountHolding([REALM_SKIN_FAMILIES.DEVCON_REALM_SKIN]),
  "skins-devcon-golden": accountHolding([
    REALM_SKIN_FAMILIES.DEVCON_REALM_SKIN,
    REALM_SKIN_FAMILIES.GOLDEN_DEVCON_REALM_SKIN,
  ]),
  "skins-seal-alone": accountHolding([], { ancient_seal: true }),
  "skins-army": accountHolding(
    TROOP_SKINS.map(({ skin }) => skin),
    { ancient_seal: true, fragments: 420 },
  ),
  "skins-rich": accountHolding([REALM_SKIN_FAMILIES.STARKNET_REALM_SKIN], { fragments: 1_240 }),
  "season-running": { signedIn: true, games: [seasonOfTheSamples(), liveBlitz(true), eternum] },
  "hall-nothing": { signedIn: true, games: [frontier(true), liveBlitz(false), eternum] },
  "hall-half": { signedIn: true, games: [frontier(true), liveBlitz(false), eternum] },
  "hall-new": { signedIn: true, games: [frontier(true), liveBlitz(false), eternum] },
  "hall-everything": { signedIn: true, games: [frontier(true), liveBlitz(false), eternum] },
  "season-crowded": { signedIn: true, games: [crowdedFrontier(), liveBlitz(true), eternum] },
  // Frontier's season before its prize pool is published.
  "season-unpublished": { signedIn: true, games: [frontier(true), liveBlitz(false), eternum] },
  "realm-held": { signedIn: true, games: [frontier(true), liveBlitz(false), eternum] },
  "realm-vault": { signedIn: true, games: [frontier(false), eternum] },
  "realm-invited": { signedIn: true, games: [frontier(false), eternum] },
  // Your shared days on You (/profile): what a player's posted Frontier days brought.
  "shared-days": { signedIn: true, games: [frontier(true), liveBlitz(false), eternum] },
  "reward-waiting": { signedIn: true, games: [endedFrontier, liveBlitz(false), eternum] },
  "reward-urgent": { signedIn: true, games: [endedFrontier, liveBlitz(false), eternum] },
  "reward-sending": { signedIn: true, games: [endedFrontier, liveBlitz(false), eternum] },
  "reward-paid": { signedIn: true, games: [endedFrontier, liveBlitz(false), eternum] },
} as const;

/** What a screen's account's shared days brought; a screen this names none of has shared no day. */
export const LAB_NO_SHARES: ShareTally = {
  links: 0,
  posted: 0,
  visits: 0,
  joined: 0,
  activated: 0,
  friendsPaid: 0,
  fragmentsEarned: 0,
};
export const LAB_SHARE_TALLIES: Partial<Record<keyof typeof LAB_SCREENS, ShareTally>> = {
  "realm-vault": {
    links: 4,
    posted: 3,
    visits: 180,
    joined: 6,
    activated: 4,
    friendsPaid: 3,
    fragmentsEarned: 300,
  },
  "shared-days": {
    links: 9,
    posted: 7,
    visits: 1_240,
    joined: 31,
    activated: 12,
    friendsPaid: 8,
    fragmentsEarned: 800,
  },
};

/** The Realms the linked wallet holds on each screen that reads them (the relay's held-Realms answer). */
export const LAB_HELD_REALMS: Partial<Record<keyof typeof LAB_SCREENS, { realmId: number; map: null }[]>> = {
  "realm-held": [{ realmId: 4786, map: null }],
  "realm-invited": [{ realmId: 2, map: null }],
  "realm-vault": [538, 4490, 5012, 3, 8, 10, 1].map((realmId) => ({ realmId, map: null })),
};

/** The player's name on each screen whose player is not Maelis. */
export const LAB_NAMES: Partial<Record<keyof typeof LAB_SCREENS, string>> = {
  "long-name": "WWWWWWWWWWWWWWWWWWWW",
  // Identity names a new account by its id until a name is claimed.
  unnamed: LAB_SESSION.user.id,
};

/** The payout wallet linked on each screen's session; a screen not named here has none. */
export const LAB_PAYOUT_WALLETS: Partial<Record<keyof typeof LAB_SCREENS, string>> = {
  "quest-ready": LAB_WALLET,
  "rank-violet": LAB_WALLET,
  "rank-legend": LAB_WALLET,
  "guard-attacked": LAB_WALLET,
  "wallet-ready": LAB_WALLET,
  "wallet-migration": "0x023b00000000000000000000000000000000000000000000000000000000f710",
  "wallet-migrated": LAB_REALMS_WALLET.address,
  "wallet-realms": LAB_WALLET,
  "dome-unlocked": LAB_WALLET,
  fragments: LAB_WALLET,
  "preseason-member": LAB_WALLET,
  "preseason-chosen": LAB_WALLET,
  "preseason-sealed": LAB_WALLET,
  "preseason-returning": LAB_WALLET,
  "season-next": LAB_WALLET,
  "season-over": LAB_WALLET,
  "no-season": LAB_WALLET,
  "no-realm": LAB_WALLET,
  "preseason-invited-pick": LAB_WALLET,
  "preseason-testnet-chosen": LAB_WALLET,
  "season-running": LAB_WALLET,
  "realm-held": LAB_WALLET,
  "realm-vault": LAB_WALLET,
  "reward-sending": LAB_WALLET,
  "reward-paid": LAB_WALLET,
};

/** The lab's emailed code: this one is right, any other is refused as the identity service refuses it. */
export const LAB_EMAIL_CODE = "111111";

export type LabScreen = keyof typeof LAB_SCREENS;

const PRESEASON_SCREENS: readonly LabScreen[] = [
  "preseason",
  "preseason-member",
  "preseason-chosen",
  "preseason-sealed",
  "preseason-returning",
  "season-next",
  "preseason-invited",
  "preseason-invited-pick",
  "preseason-testnet",
  "preseason-testnet-chosen",
];
const LAB_ORDER_MEMBERS: Readonly<Record<number, number>> = {
  1: 12,
  9: 9,
  12: 11,
  13: 7,
  2: 6,
  10: 8,
  11: 5,
  16: 5,
  3: 10,
  6: 8,
  14: 7,
  15: 6,
  4: 4,
  5: 4,
  7: 3,
  8: 4,
};
export const labOrderIntent = (screen: LabScreen) => ({
  order:
    screen === "preseason-chosen" || screen === "preseason-sealed" || screen === "preseason-testnet-chosen" ? 1 : null,
  members: LAB_ORDER_MEMBERS,
});
export const LAB_SEAL_CODE = "SEAL2345";
export const LAB_SHARE_CODE = "MRGHT234";
export const LAB_INVITE = { kind: "aspect", moment: 1, name: "Dana", order: 13, members: 39 } as const;
export const labJoinedShare = (screen: LabScreen) =>
  screen === "preseason-invited-pick" || screen === "realm-invited"
    ? ({ kind: "aspect", chainId: null, gameId: null, moment: LAB_INVITE.moment, name: LAB_INVITE.name } as const)
    : null;
export const labSealCode = (screen: LabScreen) => ({ held: screen === "preseason-sealed" });

const LAB_DOME_HISTORY: AccountHistory = {
  purchases: [],
  credits: [
    {
      id: starknetWalletGrantId(REALMS_ID),
      chainId: LAB_CHAIN,
      gameId: 1,
      kind: "fragments",
      amount: LAB_WALLET_CREDIT.amount,
      packId: null,
      codeKind: null,
      label: STARKNET_WALLET_GRANT.label,
      createdAt: NOW - 600,
    },
  ],
  gifts: [],
  redeemed: [],
};

const labFriendGift = (friend: string, daysAgo: number): AccountHistory["gifts"][number] => ({
  credit: `lab-${friend}`,
  chainId: LAB_CHAIN,
  gameId: 1,
  past: false,
  reason: { kind: "friend", friend },
  fragments: { amount: FRIEND_FRAGMENTS, sentAt: NOW - daysAgo * 86_400 },
});

const LAB_GIFTED_SCREENS: ReadonlySet<LabScreen> = new Set(["season-running", "reward-paid", "reward-waiting"]);

export const labAccountHistory = (screen: LabScreen): AccountHistory =>
  screen === "dome-unlocked"
    ? LAB_DOME_HISTORY
    : LAB_GIFTED_SCREENS.has(screen)
      ? {
          purchases: [
            {
              id: "lab-quote-2",
              rail: "evm",
              target: { kind: "pack", packId: "Welcome", gift: false },
              cents: SHOP_PACKS.Welcome.cents,
              paidAt: NOW - 3_600,
              refunded: false,
            },
            {
              id: "lab-quote-3",
              rail: "starknet",
              target: { kind: "seal", gift: true },
              cents: SEAL_PRICE_CENTS,
              paidAt: NOW - 86_400,
              refunded: false,
            },
            {
              id: "lab-quote-1",
              rail: "evm",
              target: { kind: "fragments", fragments: STORE_PRODUCTS["fragments-500"].fragments },
              cents: STORE_PRODUCTS["fragments-500"].cents,
              paidAt: NOW - 2 * 86_400,
              refunded: true,
            },
          ],
          credits: [
            {
              id: "giveaway:fragments:lab",
              chainId: LAB_CHAIN,
              gameId: 1,
              kind: "fragments",
              amount: 420,
              packId: null,
              codeKind: null,
              label: "Giveaway",
              createdAt: NOW - 7_200,
            },
            {
              id: "giveaway:seal:lab",
              chainId: LAB_CHAIN,
              gameId: 1,
              kind: "code",
              amount: null,
              packId: null,
              codeKind: "seal",
              label: "Giveaway",
              createdAt: NOW - 7_100,
            },
            {
              id: starknetWalletGrantId(REALMS_ID),
              chainId: LAB_CHAIN,
              gameId: 1,
              kind: "fragments",
              amount: LAB_WALLET_CREDIT.amount,
              packId: null,
              codeKind: null,
              label: STARKNET_WALLET_GRANT.label,
              createdAt: NOW - 12 * 86_400,
            },
          ],
          gifts: [labFriendGift("Mira", 1), labFriendGift("Theo", 4), labFriendGift("Ysolde", 5)],
          redeemed: [{ kind: "seal", redeemedAt: NOW - 3 * 86_400 }],
        }
      : { purchases: [], credits: [], gifts: [], redeemed: [] };

export const labLeaderEvent = (_code: string, index: number) => `award:0x1ab9:1:${index + 1}`;

export const LAB_LEADER_CODES = ["K7QM4RXT", "P2WD8HLN", "T5CV9KJB", "X3GF6MZR", "D8NS2QHW"];

export const labGiftedCodes = (screen: LabScreen) =>
  screen === "shared-days"
    ? LAB_LEADER_CODES.map((code, index) => ({
        eventId: labLeaderEvent(code, index),
        chainId: "0x1ab9",
        gameId: 1,
        purchaseId: String(index + 1),
        kind: "seal" as const,
        redeemed: false,
        redeemedAt: null,
        code,
      }))
    : screen === "preseason-sealed" || screen === "season-running"
      ? [
          {
            eventId: "bought:0x1ab9:1:42",
            chainId: "0x1ab9",
            gameId: 1,
            purchaseId: "42",
            kind: "seal" as const,
            redeemed: false,
            redeemedAt: null,
            code: "K7QM4RXT",
          },
        ]
      : [];
const LAB_FRAGMENT_LORDS_WEI = 2_750n * 10n ** 18n;
const LAB_PAYEES = { treasury: "0x7a", veLords: "0x91b" };
const LAB_FRAGMENT_SPLIT = splitLordsPayment(LAB_PAYEES, LAB_FRAGMENT_LORDS_WEI);
export const LAB_FRAGMENT_QUOTE = {
  id: "lab-quote",
  lordsWei: String(LAB_FRAGMENT_LORDS_WEI),
  token: LORDS_ADDRESS,
  treasury: LAB_PAYEES.treasury,
  treasuryWei: String(LAB_FRAGMENT_SPLIT.treasuryWei),
  veLords: LAB_PAYEES.veLords,
  veLordsWei: String(LAB_FRAGMENT_SPLIT.veLordsWei),
  expiresAt: NOW + 600,
};

const SEASON_TWO_PHASE = (at: (minutes: number) => string) => ({
  phase: "frontier" as const,
  season: 2,
  startsAt: at(14 * 24 * 60 + 3 * 60 + 20),
  endsAt: at(64 * 24 * 60),
});

export const labCalendar = (screen: LabScreen) => {
  const at = (minutes: number) => new Date((NOW + minutes * 60) * 1000).toISOString();
  return { phases: PRESEASON_SCREENS.includes(screen) ? [SEASON_TWO_PHASE(at)] : [] };
};

/** The screens whose player has no finished game to open. */
export const LAB_NO_HISTORY_SCREENS: readonly LabScreen[] = [
  "no-games",
  "no-blitz",
  "eternum-lead",
  "eternum-open",
  "preseason",
  "preseason-member",
  "preseason-chosen",
  "preseason-sealed",
  "preseason-invited",
  "preseason-invited-pick",
  "preseason-testnet",
  "preseason-testnet-chosen",
];

const NAMES = [
  "Ysabeau",
  "Aldric",
  "Corwin",
  "Tybalt",
  "Isolde",
  "Brannoc",
  null,
  "Gwenllian",
  "Osric",
  // A name as long as a claim takes: a phone's board cuts it with an ellipsis.
  "Rhoswen the Unbowed",
  "Peredur",
];
const rivalRealmsId = (index: number) => `0x${(0xb000 + index).toString(16)}`;
const RIVAL_ADDRESSES = NAMES.map((_, index) =>
  realmsAccountAddress(rivalRealmsId(index), LAB_GUARDIAN.accountClassHash, LAB_GUARDIAN.approver),
);
const rival = (index: number) => RIVAL_ADDRESSES[index]!;
const unknownPlayer = (index: number) => `0x${(0xf1e1d000 + index).toString(16)}`;

/** Rivals' sites cleared, best first: the painted board's numbers. */
const RIVAL_SITES = [148, 132, 127, 121, 116, 112, 108, 103, 99, 96, 91];
/** Rivals' LORDS, as uneven as prod's Playtest board (none to four figures), so its columns are seen to align. */
const RIVAL_LORDS = [650, 2900, 450, 0, 50, 600, 500, 100, 1000, 0, 25];

/** The fewest players a measured field holds: the painted rivals and the player. */
export const LAB_FIELD_MIN = RIVAL_SITES.length + 1;

const LAB_MOMENTS: MomentRows = {
  gameId: 1,
  player: LAB_PLAYER,
  home: REALM.entity_id,
  aspect: LAB_ASPECT!,
  castle: RealmLevels.City,
  startsAt: NOW - 12 * DAY + LEFT_TODAY,
  endsAt: NOW + 20 * DAY,
  dayUnit: DAY,
  bossBeaten: true,
  boonDays: [1, 2, 3],
};
export const LAB_SHARD_MANIFEST = {
  version: 1,
  chainId: LAB_CHAIN,
  releases: releaseLine(nativeFactSchemaIdentity, [1]),
  rpcUrl: "https://rpc.lab.invalid",
  accountClassHash: "0x2",
  contracts: { games: "0x1ab" },
  guardianPublicKey: "0x3",
  l2GasBound: "0x47868c00",
};

/** How many realms the lab's season holds, as prod's live season on 4 November 2026. */
const SEASON_REALMS = 87;

/** The player's place in a field of `realms`: 60th of 87, and the same share of any larger field. */
const ownSeasonPlace = (realms: number) => Math.max(RIVAL_SITES.length + 1, Math.round((realms * 60) / 87));

/**
 * Frontier's board of `realms` realms (87 painted, or a larger field to measure): the eleven painted rivals (one
 * unnamed) first, then the field, each a site behind the one before, none with LORDS yet; the player among them with 42
 * sites, 9 chests and 1,500 LORDS. `read` counts the board's reads so far: each moves the player a site on, as a live
 * board changes between its reads.
 */
export const labFrontierBoard = (realms: number, read = 0): HeraldFrontierLeaderboard => {
  const field = Array.from({ length: realms - RIVAL_SITES.length - 1 }, (_, index) => ({
    address: unknownPlayer(index),
    sites: Math.max(0, 90 - index),
    chests: Math.max(0, 20 - Math.floor(index / 4)),
    lords: 0,
  }));
  const before = ownSeasonPlace(realms) - RIVAL_SITES.length - 1;
  return {
    game_id: "1",
    mode: "frontier",
    entries: [
      ...RIVAL_SITES.map((sites, index) => ({
        address: rival(index),
        sites,
        chests: 40 - index,
        lords: RIVAL_LORDS[index]!,
      })),
      ...field.slice(0, before),
      { address: LAB_PLAYER, sites: 42 + read, chests: 9, lords: 1500 },
      ...field.slice(before),
    ].map(({ address, sites, chests, lords }, index) => ({
      address,
      structure_id: String(index + 1),
      rank: index + 1,
      sites_cleared: { total: sites, camps: 0, rifts: 0, ruins: 0, beasts: 0, veil_bosses: 0, deep_shadows: 0 },
      chests_earned: chests,
      rewards: { lords: String(lords), essence: "0", labor: "0" },
      deepest_depth: 2,
      level: Math.max(0, Math.min(3, Math.floor((12 - index) / 4))),
      order: (index % 16) + 1,
    })),
    // The dev pool: 300 LORDS among the top 3, the winners not posted while the season runs.
    prize: { pool: "300", top_n: 3, count: null, awards: [] },
  };
};

/** Frontier's painted board: 87 realms, the player 60th. */
export const LAB_FRONTIER_BOARD = labFrontierBoard(SEASON_REALMS);

/**
 * The same board once the season is over and its three winners are fixed (the Results' podium): first and second paid,
 * their receipts naming them, third still being awarded.
 */
export const LAB_FRONTIER_FINAL_BOARD: HeraldFrontierLeaderboard = {
  ...LAB_FRONTIER_BOARD,
  game_id: "3",
  prize: {
    pool: "300",
    top_n: 3,
    count: 3,
    awards: [
      { rank: 1, address: LAB_FRONTIER_BOARD.entries[0]!.address, lords: "150" },
      { rank: 2, address: LAB_FRONTIER_BOARD.entries[1]!.address, lords: "100" },
    ],
  },
};

/**
 * A final board of the first rivals and the player after them, every place paid out of the 300 LORDS: a podium of fewer
 * than three places.
 */
const shortFinalBoard = (rivals: number, lords: string[]): HeraldFrontierLeaderboard => {
  const player = LAB_FRONTIER_BOARD.entries.find((entry) => entry.address === LAB_PLAYER)!;
  const entries = [...LAB_FRONTIER_BOARD.entries.slice(0, rivals), player].map((entry, index) => ({
    ...entry,
    rank: index + 1,
  }));
  const awards = entries.map(({ rank, address }, index) => ({ rank, address, lords: lords[index]! }));
  return {
    ...LAB_FRONTIER_FINAL_BOARD,
    entries,
    prize: { pool: "300", top_n: entries.length, count: entries.length, awards },
  };
};

/** The final board each Results screen reads for the ended season: its whole board, or one cut to one or two places. */
export const LAB_FINAL_BOARDS: Partial<Record<keyof typeof LAB_SCREENS, HeraldFrontierLeaderboard>> = {
  "season-over-one": shortFinalBoard(0, ["300"]),
  "season-over-two": shortFinalBoard(1, ["200", "100"]),
};

/** Production's first season's top twelve, by their public names, in its archived board's order. */
const SEASON_ONE_NAMES = [
  "Volcanic",
  "djizus",
  "Canzi",
  "Nexonik",
  "Krump",
  "bal7hazar",
  "FOCGIE",
  "yang",
  "dudendy",
  "Astavn",
  "TsuAurym",
  "Loaf",
];
const [SEASON_ONE] = ARCHIVED_SEASONS;
const SEASON_ONE_ENTRIES = archivedSeason({ chainId: SEASON_ONE!.chainId, gameId: SEASON_ONE!.game_id })!.board.entries;

/** The board before any prize pool is published (the Season tab's podium says so). */
export const LAB_FRONTIER_UNPUBLISHED_BOARD: HeraldFrontierLeaderboard = { ...LAB_FRONTIER_BOARD, prize: null };

/** Names for the rivals the identity Worker would serve; the unnamed one reads "Lord" and its last four. */
export const LAB_PROFILES: Record<string, { name: string | null; portrait: string; realmsId?: string }> =
  Object.fromEntries([
    ...NAMES.map((name, index) => [
      rival(index),
      { name, portrait: `0${(index % 9) + 1}`, realmsId: rivalRealmsId(index) },
    ]),
    ...SEASON_ONE_NAMES.map((name, index) => [
      SEASON_ONE_ENTRIES[index]!.address,
      { name, portrait: `0${(index % 9) + 1}` },
    ]),
  ]);

export const LAB_FINISHED_BLITZ = {
  ...liveBlitz(true),
  game_id: 7,
  status: "Settled" as const,
  shardUrl: "https://lab",
};

const FINISHED_BLITZ_POINTS = [
  [LAB_PLAYER, 2_600],
  [rival(0), 4_000],
  [rival(1), 1_000],
  [rival(2), 0],
] as const;

const gameplayAccount = (index: number) => `0x${(0xb17200 + index).toString(16)}`;

export const LAB_FINISHED_BLITZ_ROWS = {
  confirmed_block: 1,
  game_id: String(LAB_FINISHED_BLITZ.game_id),
  models: [
    {
      model: "PlayerEntry",
      rows: FINISHED_BLITZ_POINTS.map(([player], index) => ({
        key: gameplayAccount(index),
        value: { game_id: LAB_FINISHED_BLITZ.game_id, owner: gameplayAccount(index), player },
      })),
    },
    {
      model: "BlitzPoints",
      rows: FINISHED_BLITZ_POINTS.map(([, points], index) => ({
        key: gameplayAccount(index),
        value: {
          game_id: LAB_FINISHED_BLITZ.game_id,
          player: gameplayAccount(index),
          points: String(BigInt(points) * BigInt(VICTORY_POINTS_MULTIPLIER)),
        },
      })),
    },
  ],
};

const SEAT_NAMES = ["Ysabeau", "Aldric", "Corwin", "Tybalt", "Isolde", "Brannoc", "Caradoc", "Gwenllian", "Osric"];

/** A chat player's Realms id: chat names its players by it. */
export const chatPlayerId = (name: string) => `0x${(100 + SEAT_NAMES.indexOf(name)).toString(16)}`;

/**
 * The chat players' profiles, keyed as identity keys them: by each one's account on our shards, which our guardian
 * places by their Realms id. Each chose a portrait, so chat is seen to draw the one identity holds.
 */
export const LAB_CHAT_PROFILES = new Map(
  SEAT_NAMES.map((name, position) => [
    BigInt(realmsAccountAddress(chatPlayerId(name), LAB_GUARDIAN.accountClassHash, LAB_GUARDIAN.approver)),
    { name, portrait: `0${((position + 4) % 9) + 1}`, realmsId: chatPlayerId(name) },
  ]),
);

type LabSaid = readonly [name: string, content: string, answers?: number];

const labRoomChat = (zoneId: string, key: string, said: readonly LabSaid[]) =>
  said.map(([name, content, answers], index) => {
    const answered = answers === undefined ? undefined : said[answers]!;
    return {
      id: `lab-${key}-${index}`,
      sender: { playerId: chatPlayerId(name), displayName: name },
      zoneId,
      content,
      metadata:
        answered &&
        replyMetadata({ id: `lab-${key}-${answers}`, playerId: chatPlayerId(answered[0]), content: answered[1] }),
      createdAt: new Date((NOW - 900 + index * 120) * 1000).toISOString(),
    };
  });

export const LAB_TEAM_ROOM = aspectChatRoom(LAB_CHAIN, 1, LAB_ASPECT!);

export const LAB_ROOM_CHAT: Readonly<Record<string, ReturnType<typeof labRoomChat>>> = {
  [GLOBAL_CHAT_CHANNEL_ID]: labRoomChat(GLOBAL_CHAT_CHANNEL_ID, "global", [
    ["Isolde", "anyone pushing Deep sites tonight?"],
    ["Corwin", "frontier day 12, the spire is open"],
    ["Aldric", "gg everyone, see you on the next day"],
  ]),
  [LAB_TEAM_ROOM]: labRoomChat(LAB_TEAM_ROOM, "team", [
    ["Isolde", "our Deep site by the river is losing troops, who is near?"],
    ["Brannoc", "two of my armies are one day away"],
    ["Corwin", "I can send 1,200 Knights now", 0],
    ["Tybalt", "take the camp first, its guards are down to 300"],
    ["Isolde", `@${LAB_SESSION.user.name} can you hold the river until dusk?`],
  ]),
};

const labConversation = (name: string, unread: number, said: readonly string[]) => {
  const other = chatPlayerId(name);
  const self = LAB_SESSION.user.realmsId;
  const participants = [self, other].toSorted();
  const id = participants.join("|");
  const messages = said.map((content, index) => ({
    id: `lab-direct-${name}-${index}`,
    threadId: id,
    senderId: index % 2 === 0 ? other : self,
    recipientId: index % 2 === 0 ? self : other,
    content,
    createdAt: new Date((NOW - 1800 + index * 400) * 1000).toISOString(),
  }));
  return {
    thread: { id, participants, createdAt: messages[0]!.createdAt, unreadCounts: { [self]: unread } },
    messages,
  };
};

export const LAB_CONVERSATIONS = [
  labConversation("Ysabeau", 1, [
    "Are you at the north altar?",
    "Yes, until the day turns.",
    "The map is at https://example.org/altars and the rules at https://docs.realms.party/ if you need them.",
  ]),
  labConversation("Osric", 0, ["Good game yesterday."]),
];

/**
 * A new account at its one step (sign-in's name and portrait): the Discord name suggested at sign-up, which passes the
 * rule, or one too short to, so the field is drawn refused; or an email sign-up, suggested nothing.
 */
export const LAB_NEW_ACCOUNTS = {
  name: { ...LAB_SESSION, user: { ...LAB_SESSION.user, name: LAB_SESSION.user.id, suggestedName: "Maelis" } },
  "name-refused": { ...LAB_SESSION, user: { ...LAB_SESSION.user, name: LAB_SESSION.user.id, suggestedName: "Ma" } },
  "name-email": { ...LAB_SESSION, user: { ...LAB_SESSION.user, name: LAB_SESSION.user.id, suggestedName: null } },
} satisfies Record<"name" | "name-refused" | "name-email", Session>;

/** The sign-in mail the code step names. */
export const LAB_SIGN_IN_EMAIL = "maelis.of.the.long.northern.marches@realms.test";

/** When the lab's emailed code stops working: five minutes on, as the identity Worker gives it. */
export const labCodeExpiry = () => Math.floor(Date.now() / 1000) + 300;

/** How long the lab's awaited season is from starting: two hours, so the doorway's chip reads its clock time and the wait. */
export const LAB_SEASON_WAIT = 2 * 3600 + 4 * 60;

export const LAB_DOORWAYS = {
  map: doorwayView({ source: "boot", phase: "wait_worldmap_ready", audience: "player", viewShare: 0.57 }),
  spectator: doorwayView({ source: "boot", phase: "wait_worldmap_ready", audience: "spectator", viewShare: 0.62 }),
  "sign-in": doorwayView({ source: "entry", phase: "account", audience: "player", signedIn: false }),
  waiting: doorwayView({ source: "entry", phase: "waiting", audience: "player", signedIn: true }),
  "no-seat": doorwayView({ source: "entry", phase: "no-seat", audience: "player", signedIn: true }),
  preparing: doorwayView({ source: "entry", phase: "settlement", audience: "player", signedIn: true }),
  "map-failed": doorwayView({
    source: "boot",
    phase: "error",
    audience: "player",
    failedScene: "map",
    realmCanOpen: true,
  }),
  devices: doorwayView({
    source: "boot",
    phase: "reconnect_required",
    audience: "player",
    accountError: DEVICE_LIMIT_REACHED,
  }),
  ended: doorwayView({ source: "boot", phase: "ready", audience: "player", ended: true }),
} satisfies Record<string, DoorwayView>;

export const LAB_PRIVY_APP_ID = "cmx3f0meg02150hl91l66m76o";

export const LAB_PAYMENT_METHODS: ShopPaymentMethods = {
  starknet: true,
  stripe: null,
  layerswap: { families: ["evm", "solana"], privyAppId: LAB_PRIVY_APP_ID },
  evm: { chainId: 1, tokens: [{ key: "lords", symbol: "LORDS", decimals: 18 }], privyAppId: LAB_PRIVY_APP_ID },
};

const LAB_ATTACKED_SITE = 90;
const labBattle = {
  block_number: 1,
  event_index: 0,
  game_id: "1",
  model: "BattleEvent",
  transaction_hash: "0x1",
  transaction_index: 0,
  value: {
    defender_id: String(LAB_ATTACKED_SITE),
    defender_owner: String(REALM.entity_id),
    defender: { player: LAB_PLAYER, before: "800", after: "350" },
    coord: { x: String(mapCenter(LAB_MAP_CENTER_OFFSET)), y: String(mapCenter(LAB_MAP_CENTER_OFFSET)) },
    timestamp: String(NOW - 600),
  },
};

export const LAB_SEASON_HISTORY: Partial<Record<LabScreen, readonly (typeof labBattle)[]>> = {
  "guard-attacked": [labBattle],
};
const LAB_DEEP_SITES = {
  model: "DeepSite",
  rows: [{ key: "90", value: { entity_id: LAB_ATTACKED_SITE, kind: deepSites[3].id } }],
};
interface LabHall {
  shares: Readonly<Record<AchievementPlace, number>>;
  glory: bigint;
  fresh: readonly AchievementName[];
  pastSeasons: { zero: number | null; one: number | null };
}

const NEVER_PLAYED = { zero: null, one: null };
const PLAYED_BOTH = { zero: 4, one: 37 };
const sharedAlike = (share: number): LabHall["shares"] =>
  Object.fromEntries(Object.keys(ACHIEVEMENT_PLACES).map((place) => [place, share])) as LabHall["shares"];
const SOME_WON = { realm: 1, surface: 0.6, dark: 0.4, veil: 1, hollow: 0.2, deep: 0, rivals: 0.6 };
const SOME_GLORY = 2_430n * RESOURCE_PRECISION_BIGINT;

const LAB_HALLS: Partial<Record<LabScreen, LabHall>> = {
  "hall-nothing": { shares: sharedAlike(0), glory: 0n, fresh: [], pastSeasons: NEVER_PLAYED },
  "hall-half": { shares: SOME_WON, glory: SOME_GLORY, fresh: [], pastSeasons: PLAYED_BOTH },
  "hall-new": {
    shares: SOME_WON,
    glory: SOME_GLORY,
    fresh: ["WELL_FINDER", "FIGHTER"],
    pastSeasons: PLAYED_BOTH,
  },
  "hall-everything": { shares: sharedAlike(1), glory: SOME_GLORY, fresh: [], pastSeasons: PLAYED_BOTH },
};
const LAB_HALL_BY_DEFAULT: LabHall = {
  shares: sharedAlike(0),
  glory: SOME_GLORY,
  fresh: [],
  pastSeasons: { zero: null, one: 37 },
};

const labHallOf = (screen: LabScreen): LabHall => LAB_HALLS[screen] ?? LAB_HALL_BY_DEFAULT;

const LAB_ACHIEVEMENTS: readonly AchievementName[] = Object.values(ACHIEVEMENT_PLACES).flat();

const placeOfAchievement = (name: AchievementName) =>
  (Object.keys(ACHIEVEMENT_PLACES) as AchievementPlace[]).find((place) =>
    (ACHIEVEMENT_PLACES[place] as readonly AchievementName[]).includes(name),
  )!;

const labStepsOf = (name: AchievementName, { shares }: LabHall) =>
  Math.floor(achievementTargets(name).length * shares[placeOfAchievement(name)]);

const labCountOf = (name: AchievementName, hall: LabHall) =>
  String(achievementTargets(name)[labStepsOf(name, hall) - 1] ?? 0);

export const labPastSeasons = (screen: LabScreen) => labHallOf(screen).pastSeasons;

export const labSeenAchievements = (screen: LabScreen): string[] => {
  const hall = labHallOf(screen);
  return LAB_ACHIEVEMENTS.filter((name) => !hall.fresh.includes(name)).map((name) =>
    achievementLine(name, labStepsOf(name, hall)),
  );
};

const labHallRows = (hall: LabHall): Pick<MomentRows, "race" | "achievements"> => ({
  race: { glory: String(hall.glory), contribution: labCountOf("ARCHIVIST", hall) },
  achievements: LAB_ACHIEVEMENTS.filter((name) => name !== "ARCHIVIST").map((name) => ({
    achievement: nativeAchievementConstants[name],
    count: labCountOf(name, hall),
  })),
});

export const labSeasonSnapshot = (screen: LabScreen, url: URL) => {
  const hall = LAB_HALLS[screen];
  const snapshot = momentSnapshot({ ...LAB_MOMENTS, ...(hall && labHallRows(hall)) }, url);
  return { ...snapshot, models: snapshot.models.map((read) => (read.model === "DeepSite" ? LAB_DEEP_SITES : read)) };
};

const BLITZ_CLOSES_IN = 12 * 60 + 40;
let labQueuePlace: BlitzQueue["place"] = null;
export const labBlitzQueue = (screen: LabScreen, method: string): BlitzQueue => {
  if (method === "POST") labQueuePlace = { joinedAt: new Date(NOW * 1000).toISOString(), found: 3, noMatch: false };
  if (method === "DELETE") labQueuePlace = null;
  const open = screen === "blitz-open";
  const at = (seconds: number) => new Date((NOW + seconds) * 1000).toISOString();
  return {
    window: { open, closesAt: open ? at(BLITZ_CLOSES_IN) : null },
    place: labQueuePlace,
    match: null,
  };
};

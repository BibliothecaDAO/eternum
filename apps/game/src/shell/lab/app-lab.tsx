import { SEASON_ONE_PLAYERS_PATH } from "@realms-world/identity";
import { canonicalRealm } from "@bibliothecadao/eternum";
import type { HeraldAspectRoster, HeraldPlayerStructure } from "@bibliothecadao/eternum/game-sync";
import {
  aspects,
  catalogOrder,
  FRAGMENT_CENTS,
  type AspectId,
  RACE_POOL_LORDS,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";
import { splitLordsPayment } from "@realms-world/chain";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Navigate, Route, Routes, useParams } from "react-router-dom";

import { useIdentitySessionStore } from "@/hooks/context/identity-session";
import { answerIdentityInTab } from "./lab-identity";
import {
  ACCOUNT_OPENING_MOMENTS,
  IdentityRequestError,
  SOCIAL_PROVIDERS,
  type InvitedFriends,
  type SealCodeRefusal,
} from "@realms-world/identity";

import { PageAddress } from "../frame/page-address";
import { type DirectoryGame, GUARDIAN_QUERY } from "../herald";
import { appQueryClient } from "@/runtime/query-client";
import { AccountDeletionPage, CreditsPage, PreregistrationRulesPage, PrivacyPage, TermsPage } from "../legal";
import { SHELL_ROUTE_PATHS } from "../shell-routes";
import { LostPage } from "@/launcher/windows/lost-page";
import { seasonPlayerAspect } from "../season";
import { chooseSeason } from "../season-pick";
import { AboutOverPlaces } from "@/launcher/windows/about-window";
import { InboxOverPlaces } from "@/launcher/windows/inbox-window";
import { LauncherChat } from "@/launcher/windows/launcher-chat";
import { LinkPlace } from "@/launcher/invite/link-place";
import { PlacePage } from "@/launcher/place-page";
import { momentSnapshot } from "./lab-moment-rows";
import { answerEkuboRead, answerTokenBalances, isEkuboRead } from "./lab-pay-tokens";
import { SettingsRedirect } from "../profile/settings-redirect";
import { PROFILE_PATH } from "../profile/settings-route";
import { directShopTargetCents, type PackForSale } from "@bibliothecadao/eternum/game-client";
import { ResultsPage } from "@/launcher/results-page";
import { raceDeedsKey, type RaceDeeds } from "../season-tab/race-home";
import {
  LAB_CHAIN,
  LAB_FINISHED_BLITZ,
  LAB_FINISHED_BLITZ_ROWS,
  LAB_FRONTIER_BOARD,
  LAB_FIELD_MIN,
  LAB_FINAL_BOARDS,
  LAB_FRONTIER_FINAL_BOARD,
  LAB_FRONTIER_UNPUBLISHED_BOARD,
  LAB_NO_SHARES,
  LAB_SHARE_TALLIES,
  LAB_GUARDIAN,
  LAB_SIGN_IN_PROVIDERS,
  LAB_HELD_REALMS,
  LAB_PLAYER,
  LAB_PROFILES,
  LAB_CHAT_PROFILES,
  LAB_CONVERSATIONS,
  LAB_MOMENTS,
  LAB_SHARD_MANIFEST,
  labFrontierBoard,
  LAB_NO_HISTORY_SCREENS,
  LAB_SCREENS,
  LAB_SEASON_HISTORY,
  labBlitzQueue,
  LAB_SEASON_ROWS,
  LAB_SESSION,
  LAB_ROOM_CHAT,
  LAB_TEAM_ROOM,
  LAB_EMAIL_CODE,
  chatPlayerId,
  LAB_ETERNAL_GLORY,
  LAB_NAMES,
  LAB_PAYOUT_WALLETS,
  labCalendar,
  labOrderIntent,
  LAB_INVITE,
  labJoinedShare,
  labAccountHistory,
  labGiftedCodes,
  labLeaderEvent,
  LAB_LEADER_CODES,
  labSealCode,
  LAB_FRAGMENT_QUOTE,
  LAB_PAYMENT_METHODS,
  LAB_SEAL_CODE,
  LAB_SHARE_CODE,
  type LabScreen,
} from "./app-lab-fixtures";
import { LabConnect, LabDoorway, LabPartnerCheck, LabShareCards } from "./app-lab-flows";
import { answerLabChat } from "./lab-chat";
import { LabPay } from "./lab-pay";
import { answerWalletReads, labWalletAnswers } from "./lab-wallet";
import { LabMessage } from "./lab-messages";
import { LabWindow } from "./lab-window";
import { AppChatConnection } from "../chat/app-chat";
import { seasonRealm } from "../season-pick";
import { seasonRewardLedgerKey, seasonRewardRosterKey, type SeasonRewardLedgerRead } from "../value/season-reward";
import { ConnectionNotice } from "@/launcher/connection-notice";
import { type SeasonPrizes, seasonPrizesKey } from "../value/season-prizes";
import { SeasonRewardProvider } from "../value/season-reward-provider";
import { RACE_CLAIM_WINDOW_SECONDS } from "@realms-world/value-ledger/codecs";

export const AppLabView = () => {
  const { screen } = useParams();
  if (!isLabScreen(screen)) return <Navigate to="/lab/app/home" replace />;
  return <LabScreenView key={screen} screen={screen} />;
};

const isLabScreen = (screen: string | undefined): screen is LabScreen =>
  screen !== undefined && Object.hasOwn(LAB_SCREENS, screen);

const LabScreenView = ({ screen }: { screen: LabScreen }) => {
  const [client, setClient] = useState<QueryClient | null>(null);
  useEffect(() => {
    const field = labField();
    const restore = installLabFixtures(screen, field);
    const client = createLabClient(screen, field);
    setClient(client);
    return () => {
      client.clear();
      restore();
    };
  }, [screen]);
  if (!client) return <p role="status">Loading app fixtures…</p>;
  return (
    <QueryClientProvider client={client}>
      <LabPages screen={screen} />
      {/* The app shell's one chat connection, for a signed-in screen, over the lab's answered sockets. */}
      {LAB_SCREENS[screen].signedIn && <AppChatConnection />}
      <LauncherChat />
      <AboutOverPlaces />
    </QueryClientProvider>
  );
};

/** The real pages at their addresses under the screen's, each told its own so the places light it. */
const LabPages = ({ screen }: { screen: LabScreen }) => {
  useLabSession(screen);
  const { "*": page = "" } = useParams();
  return (
    <PageAddress.Provider value={`/${page}`}>
      <SeasonRewardProvider>
        <Routes>
          <Route index element={<PlacePage name="home" />} />
          <Route path={SHELL_ROUTE_PATHS.islands.slice(1)} element={<PlacePage name="islands" />} />
          <Route path={SHELL_ROUTE_PATHS["next-season"].slice(1)} element={<PlacePage name="before" />} />
          <Route path={SHELL_ROUTE_PATHS.season.slice(1)} element={<PlacePage name="season" />} />
          <Route path={SHELL_ROUTE_PATHS.results.slice(1)} element={<ResultsPage />} />
          <Route path={SHELL_ROUTE_PATHS.profile.slice(1)} element={<PlacePage name="hall" />} />
          <Route path={`${PROFILE_PATH.slice(1)}/settings`} element={<SettingsRedirect />} />
          <Route path={SHELL_ROUTE_PATHS.player.slice(1)} element={<PlacePage name="hall" />} />
          <Route path={SHELL_ROUTE_PATHS["preregistration-rules"].slice(1)} element={<PreregistrationRulesPage />} />
          <Route path={SHELL_ROUTE_PATHS.terms.slice(1)} element={<TermsPage />} />
          <Route path={SHELL_ROUTE_PATHS.privacy.slice(1)} element={<PrivacyPage />} />
          <Route path={SHELL_ROUTE_PATHS["account-delete"].slice(1)} element={<AccountDeletionPage />} />
          <Route path={SHELL_ROUTE_PATHS.credits.slice(1)} element={<CreditsPage />} />
          <Route path={SHELL_ROUTE_PATHS.chat.slice(1)} element={<LabWindow shown="chat" />} />
          <Route path={SHELL_ROUTE_PATHS.news.slice(1)} element={<LabWindow shown="news" />} />
          <Route path="window/:name" element={<LabWindow />} />
          <Route path="connect/:step" element={<LabConnect />} />
          <Route path="doorway/:state" element={<LabDoorway />} />
          <Route path={SHELL_ROUTE_PATHS["shared-link"].slice(1)} element={<LinkPlace />} />
          <Route path="share/cards" element={<LabShareCards />} />
          <Route path="pay/:state" element={<LabPay />} />
          <Route path="message/:name" element={<LabMessage />} />
          <Route path="partner/:state" element={<LabPartnerCheck />} />
          <Route path={SHELL_ROUTE_PATHS.cosmetics.slice(1)} element={<PlacePage name="skins" />} />
          <Route path={SHELL_ROUTE_PATHS.referrals.slice(1)} element={<PlacePage name="hall" />} />
          <Route path={SHELL_ROUTE_PATHS.shop.slice(1)} element={<PlacePage name="shop" />} />
          <Route path="*" element={<LostPage />} />
        </Routes>
        <ConnectionNotice />
        <InboxOverPlaces />
      </SeasonRewardProvider>
    </PageAddress.Provider>
  );
};

/**
 * The screen's player: applied after the pages mount, so the real session read they start is outdated before it
 * answers and never lands.
 */
const useLabSession = (screen: LabScreen) => {
  useEffect(() => {
    const user = {
      ...LAB_SESSION.user,
      name: labPlayerName(screen),
      address: LAB_PAYOUT_WALLETS[screen] ?? null,
    };
    const session = { ...LAB_SESSION, user };
    useIdentitySessionStore.getState().applySession(LAB_SCREENS[screen].signedIn ? session : null);
  }, [screen]);
};

const labField = (): number | null => {
  const field = Number(new URLSearchParams(window.location.search).get("field"));
  return Number.isSafeInteger(field) && field >= LAB_FIELD_MIN ? field : null;
};

/**
 * The lab's own query client: the app's /api answered from the fixtures, the shard boards seeded by game (Frontier's
 * read from Herald's route instead when the lab holds a field).
 */
const GLORY_BEFORE = Object.values(LAB_ETERNAL_GLORY).map(BigInt);

const LAB_REALMLESS_FRIEND = chatPlayerId("Caradoc");

const LAB_ASPECT_LEAD_GLORY: Record<AspectId, number> = { 1: 5_120, 2: 5_480, 3: 4_850, 4: 4_460 };

const labRealmsForAspect = (aspectId: AspectId, count: number, excludeRealmId: number | null): number[] => {
  const found: number[] = [];
  for (let realmId = 1; realmId <= 8_000 && found.length < count; realmId += 1) {
    if (realmId === excludeRealmId) continue;
    const realm = canonicalRealm(realmId);
    if (realm.order !== 0 && catalogOrder(realm.order).aspect === aspectId) found.push(realmId);
  }
  return found;
};

const labAspectRoster = (
  gameId: number,
  aspectId: AspectId,
  total: number,
  ownAspect: AspectId | null,
  own: HeraldPlayerStructure | null,
  ownHasGlory: boolean,
): HeraldAspectRoster => {
  const rivals = [
    ...Object.keys(LAB_PROFILES).filter((address) => LAB_PROFILES[address]!.name !== null),
    ...[...LAB_CHAT_PROFILES].flatMap(([account, { realmsId }]) =>
      realmsId === LAB_REALMLESS_FRIEND ? [] : [`0x${account.toString(16)}`],
    ),
  ];
  const lead = LAB_ASPECT_LEAD_GLORY[aspectId];
  const realmIds = labRealmsForAspect(aspectId, total, own?.realm_id ?? null);
  const start = ((aspectId - 1) * 5) % Math.max(1, rivals.length);
  const pick = (offset: number) => rivals[(start + offset) % rivals.length]!;
  const eternalGloryOf = (owner: string, won: bigint) =>
    owner === LAB_PLAYER
      ? LAB_ETERNAL_GLORY.gold
      : String(GLORY_BEFORE[rivals.indexOf(owner) % GLORY_BEFORE.length]! + won);
  const ownSlot = Math.floor(total / 2);
  const entries = realmIds.map((realmId, index) => {
    const held = aspectId === ownAspect && index === ownSlot ? own : null;
    return {
      owner: held ? LAB_PLAYER : pick(index),
      home: held?.entity_id ?? realmId + 10_000,
      realmId: held?.realm_id ?? realmId,
      glory:
        !ownHasGlory && aspectId === ownAspect && index >= ownSlot
          ? 0
          : Math.max(10, Math.round((lead * (total - index)) / total / 10) * 10),
    };
  });
  return {
    game_id: String(gameId),
    aspect: aspectId,
    total,
    offset: 0,
    limit: entries.length,
    members: entries.map(({ owner, home, realmId, glory }, index) => ({
      rank: index + 1,
      entity_id: String(home),
      realm_id: realmId,
      owner,
      glory: String(BigInt(glory) * RESOURCE_PRECISION_BIGINT),
      ancient_seal: index === 0,
      eternal_glory: eternalGloryOf(owner, BigInt(glory) * RESOURCE_PRECISION_BIGINT),
    })),
  };
};

type LabSeason = (typeof LAB_SCREENS)[LabScreen]["games"][number];

const seedLabRosters = (client: QueryClient, gameId: number, season: LabSeason | undefined, ownHasGlory: boolean) => {
  const ownAspect = seasonPlayerAspect(season);
  const own = season ? seasonRealm(season) : null;
  for (const { id } of aspects)
    client.setQueryData(
      ["shell", "aspect-roster", LAB_CHAIN, gameId, id],
      labAspectRoster(gameId, id, season?.aspect_members?.[id] ?? 12, ownAspect, own, ownHasGlory),
    );
};

const createLabClient = (screen: LabScreen, field: number | null) => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  if (field === null)
    client.setQueryData(
      ["shell", "leaderboard", LAB_CHAIN, 1],
      screen === "season-unpublished" ? LAB_FRONTIER_UNPUBLISHED_BOARD : LAB_FRONTIER_BOARD,
    );
  client.setQueryData(["shell", "leaderboard", LAB_CHAIN, 3], LAB_FINAL_BOARDS[screen] ?? LAB_FRONTIER_FINAL_BOARD);
  const season = chooseSeason(
    LAB_SCREENS[screen].games.map((game) => ({ ...game, chainId: LAB_CHAIN })),
    LAB_SCREENS[screen].signedIn,
  );
  const ownHasGlory = screen !== "no-games";
  seedLabRosters(client, season?.game_id ?? 1, season, ownHasGlory);
  for (const game of LAB_SCREENS[screen].games)
    if (game.aspect_members && game.game_id !== season?.game_id)
      seedLabRosters(client, game.game_id, game, ownHasGlory);
  seedLabSeasonReward(client, screen);
  seedLabRaceRecap(client, screen);
  return client;
};

const LAB_REWARD_SCREENS: ReadonlySet<LabScreen> = new Set([
  "reward-waiting",
  "reward-urgent",
  "reward-sending",
  "reward-paid",
]);

const seedLabSeasonReward = (client: QueryClient, screen: LabScreen) => {
  if (!LAB_REWARD_SCREENS.has(screen)) return;
  const ended = LAB_SCREENS[screen].games.find((game) => game.status === "Ended");
  const realm = ended ? seasonRealm(ended) : null;
  const aspect = ended ? seasonPlayerAspect(ended) : null;
  if (!ended || !realm || aspect === null) return;
  const now = Math.floor(Date.now() / 1000);
  const postedAt =
    screen === "reward-urgent" ? now - (RACE_CLAIM_WINDOW_SECONDS - (11 * 3600 + 42 * 60)) : now - 10 * 3600;
  const roster = [
    {
      rank: 1,
      entity_id: String(realm.entity_id),
      realm_id: realm.realm_id,
      owner: LAB_PLAYER,
      glory: String(5_000n * RESOURCE_PRECISION_BIGINT),
    },
    {
      rank: 2,
      entity_id: "99999",
      realm_id: 1,
      owner: Object.keys(LAB_PROFILES)[0] ?? LAB_PLAYER,
      glory: String(5_000n * RESOURCE_PRECISION_BIGINT),
    },
  ];
  const ledger: SeasonRewardLedgerRead = {
    postedAt,
    closed: false,
    paid: screen === "reward-paid" ? { wallet: LAB_PAYOUT_WALLETS[screen]!, amount: 1_420n * 10n ** 18n } : null,
    transactionHash:
      screen === "reward-paid" ? "0x07c1b2a3d4e5f60718293a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d" : null,
  };
  client.setQueryData(seasonRewardRosterKey(LAB_CHAIN, ended.game_id, aspect), roster);
  client.setQueryData(seasonRewardLedgerKey(LAB_CHAIN, ended.game_id, realm.entity_id), ledger);
  const prizes: SeasonPrizes = {
    decided: true,
    pools: [{ name: "glory", lords: RACE_POOL_LORDS.glory, share: 1_420n * 10n ** 18n }],
  };
  client.setQueryData(
    seasonPrizesKey({ chainId: LAB_CHAIN, gameId: ended.game_id }, ended.status, BigInt(realm.entity_id)),
    prizes,
  );
};

const LAB_RACE_RECAP_SCREENS: ReadonlySet<LabScreen> = new Set(["season-over", "season-over-one", "season-over-two"]);

const LAB_RACE_DEEDS: Omit<RaceDeeds, "home"> = {
  height: 640,
  level: 3,
  deepest: 2,
  quests: 9,
  sites: { total: 114, Camp: 60, Rift: 32, Ruin: 0, Beasts: 19, VeilBoss: 2, DeepShadow: 1 },
  battles: { count: 142, more: false },
  tiles: { count: 500, more: true },
};

const seedLabRaceRecap = (client: QueryClient, screen: LabScreen) => {
  if (!LAB_RACE_RECAP_SCREENS.has(screen)) return;
  const ended = LAB_SCREENS[screen].games.find((game) => game.status === "Ended");
  const realm = ended ? seasonRealm(ended) : null;
  const aspect = ended ? seasonPlayerAspect(ended) : null;
  if (!ended || !realm || aspect === null) throw new Error(`${screen} holds no Realm in an ended season`);
  const home = realm.entity_id;
  const members = ended.aspect_members?.[aspect] ?? 1;
  const roster = labAspectRoster(ended.game_id, aspect, members, aspect, realm, true).members;
  client.setQueryData(seasonRewardRosterKey(LAB_CHAIN, ended.game_id, aspect), roster);
  client.setQueryData(seasonRewardLedgerKey(LAB_CHAIN, ended.game_id, home), null);
  client.setQueryData(raceDeedsKey({ chainId: LAB_CHAIN, gameId: ended.game_id }, home), { home, ...LAB_RACE_DEEDS });
};

function installLabFixtures(screen: LabScreen, field: number | null): () => void {
  const previousFetch = window.fetch;
  const previousWebSocket = window.WebSocket;
  const previousSession = useIdentitySessionStore.getState().session;
  answerAppReads(screen, field);
  appQueryClient.setQueryData(GUARDIAN_QUERY.queryKey, LAB_GUARDIAN);
  answerLabChat({
    gameRooms: [LAB_TEAM_ROOM],
    history: (zoneId) => LAB_ROOM_CHAT[zoneId] ?? [],
    conversations: LAB_CONVERSATIONS,
  });
  const restoreIdentity = answerIdentity(screen);
  const restoreBalances = answerTokenBalances();
  const restoreWallet = answerWalletReads(new URLSearchParams(window.location.search).has("recovering"));
  return () => {
    restoreWallet();
    restoreBalances();
    window.fetch = previousFetch;
    window.WebSocket = previousWebSocket;
    restoreIdentity();
    useIdentitySessionStore.getState().applySession(previousSession);
  };
}

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

/**
 * The /api reads the shell's pages make, by path; anything else goes to the network as before. With a field, the
 * shard is listed with its manifest and its Frontier board answered at Herald's path, a site on for the player at each
 * read.
 */
const LAB_SEASON_ONE_ROW = 37;

const answerAppReads = (screen: LabScreen, field: number | null) => {
  const network = window.fetch.bind(window);
  let boardReads = 0;
  const shard = { url: "https://lab.invalid", chainId: LAB_CHAIN, games: LAB_SCREENS[screen].games };
  const history = LAB_SEASON_HISTORY[screen];
  const readsRows =
    field !== null || history !== undefined || screen === "blitz-results-lead" || screen === "season-running";
  const answers: Record<string, (url: URL, method: string) => Response> = {
    "/api/directory": () => json({ shard: !readsRows ? shard : { ...shard, manifest: LAB_SHARD_MANIFEST } }),
    // The player's own finished Blitz.
    "/api/directory/history": () =>
      json({
        games: LAB_NO_HISTORY_SCREENS.includes(screen) ? [] : [LAB_FINISHED_BLITZ],
        next: null,
        failures: [],
      }),
    "/api/guardian": () => json(LAB_GUARDIAN),
    "/api/blitz/queue": (_url, method) => json(labBlitzQueue(screen, method)),
    [`/games/${LAB_FINISHED_BLITZ.game_id}/snapshot`]: () => json(LAB_FINISHED_BLITZ_ROWS),
    "/api/factory/calendar": () => json(labCalendar(screen)),
    "/api/profiles": (url) =>
      json({ profiles: profilesOf(screen, url.searchParams.get("accounts")?.split(",") ?? []) }),
    [SEASON_ONE_PLAYERS_PATH]: () =>
      json({
        profiles: { 1: { name: "Volcanic", portrait: null }, [LAB_SEASON_ONE_ROW]: { name: "Maelis", portrait: null } },
        own: LAB_SCREENS[screen].signedIn ? LAB_SEASON_ONE_ROW : null,
      }),
    "/api/value/held-realms": () => {
      const held = LAB_HELD_REALMS[screen] ?? [];
      return json({ realms: held.map(({ realmId }) => realmId), held });
    },
  };
  if (history) {
    answers["/games/1/snapshot"] = () => json(LAB_SEASON_ROWS);
    answers["/games/1/history"] = () =>
      json({ complete_through_block: 1, items: history, limit: history.length, next_cursor: null });
  }
  if (screen === "season-running") answers["/games/1/snapshot"] = (url) => json(momentSnapshot(LAB_MOMENTS, url));
  if (field !== null) answers["/games/1/leaderboard"] = () => json(labFrontierBoard(field, boardReads++));
  window.fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.origin);
    if (isEkuboRead(url)) return Promise.resolve(answerEkuboRead(url));
    const answer = answers[url.pathname];
    return answer ? Promise.resolve(answer(url, init?.method ?? "GET")) : network(input, init);
  };
};

const LAB_INVITED_FRIENDS: InvitedFriends["friends"] = [
  { id: 3, realmsId: chatPlayerId("Gwenllian"), name: "Gwenllian", joinedAt: 1_763_600_000, glory: 140, state: "paid" },
  {
    id: 2,
    realmsId: LAB_REALMLESS_FRIEND,
    name: "Rhoswen the Unbowed",
    joinedAt: 1_763_686_400,
    glory: 105,
    state: "reached",
  },
  { id: 1, realmsId: chatPlayerId("Aldric"), name: "Aldric", joinedAt: 1_763_772_800, glory: 0, state: "joined" },
];

const labInviteOf = (screen: LabScreen, order: number | null) => {
  const games: DirectoryGame[] = LAB_SCREENS[screen].games.map((game) => ({ ...game, chainId: LAB_CHAIN }));
  const season = chooseSeason(games, LAB_SCREENS[screen].signedIn);
  const seasonAspect = seasonPlayerAspect(season);
  if (season && seasonAspect !== null) {
    return { code: LAB_SHARE_CODE, aspect: seasonAspect };
  }
  const intentAspect = order !== null ? catalogOrder(order)?.aspect : undefined;
  return { code: LAB_SHARE_CODE, aspect: intentAspect ?? LAB_INVITE.moment };
};

const answerIdentity = (screen: LabScreen): (() => void) => {
  const spend = async (code: unknown) => {
    if (code !== LAB_EMAIL_CODE) throw new IdentityRequestError(400, "INVALID_OTP");
  };
  const baseIntent = labOrderIntent(screen);
  let intent =
    LAB_SHARE_TALLIES[screen] && baseIntent.order === null ? { ...baseIntent, order: LAB_INVITE.order } : baseIntent;
  let sealCode = labSealCode(screen);
  return answerIdentityInTab({
    listSignInProviders: async () => LAB_SIGN_IN_PROVIDERS,
    availableSignInProviders: async () => [...SOCIAL_PROVIDERS],
    sendSignInCode: async () => ({ success: true, expires_at: Date.now() + 300_000 }),
    shareTally: async () => LAB_SHARE_TALLIES[screen] ?? LAB_NO_SHARES,
    invitedFriends: async () => ({
      friends: LAB_SHARE_TALLIES[screen] ? LAB_INVITED_FRIENDS : [],
      leader: LAB_SHARE_TALLIES[screen] ? { codes: LAB_LEADER_CODES.map(labLeaderEvent) } : null,
    }),
    getOrderIntent: async () => intent,
    chooseOrder: async (order) => {
      intent = { ...intent, order };
      return intent;
    },
    createShare: async () => LAB_SHARE_CODE,
    createInvite: async () => labInviteOf(screen, intent.order),
    joinedShare: async () => labJoinedShare(screen),
    inviteClaimOpen: async () => labJoinedShare(screen) === null,
    openShare: async (code) => {
      if (code !== LAB_SHARE_CODE) throw new IdentityRequestError(404, "share_unknown");
      return LAB_INVITE;
    },
    getSealCode: async () => sealCode,
    redeemSealCode: async (code) => {
      if (code.trim().toUpperCase() !== LAB_SEAL_CODE)
        throw new IdentityRequestError(410, "code_unavailable" satisfies SealCodeRefusal);
      sealCode = { held: true };
      return { ...sealCode, granted: "seal" as const };
    },
    priceFragments: async (_game, purchase) => {
      const cents =
        typeof purchase === "number"
          ? purchase * FRAGMENT_CENTS
          : purchase.kind === "seal"
            ? directShopTargetCents({ kind: "seal" })
            : directShopTargetCents({ kind: "pack", packId: purchase.packId as PackForSale });
      const fragments = typeof purchase === "number" ? purchase : 0;
      const total = (BigInt(LAB_FRAGMENT_QUOTE.lordsWei) * BigInt(cents)) / 1_000n;
      const split = splitLordsPayment(LAB_FRAGMENT_QUOTE, total);
      return {
        fragments,
        cents,
        ...(typeof purchase === "number" ? {} : { target: purchase }),
        quote: {
          ...LAB_FRAGMENT_QUOTE,
          lordsWei: String(total),
          treasuryWei: String(split.treasuryWei),
          veLordsWei: String(split.veLordsWei),
        },
      };
    },
    payFragments: async () => ({ state: "delivering" }),
    fragmentQuoteStatus: async () => ({
      state: "delivered",
      fragments: 1_000,
      giftEventId: labGiftedCodes(screen)[0]?.eventId,
    }),
    shopPaymentMethods: async () => LAB_PAYMENT_METHODS,
    giftedSealCodes: async () => ({ gifts: labGiftedCodes(screen) }),
    accountHistory: async () => labAccountHistory(screen),
    getSession: async () => useIdentitySessionStore.getState().session,
    ...labWalletAnswers(screen === "wallet-realms", spend),
    addOpeningProgress: async (additions) => labOpening(screen, additions.seen ?? []),
    unlinkWallet: spend,
    linkWallet: async ({ code }) => spend(code).then(() => LAB_PLAYER),
    deleteAccount: spend,
  });
};

const labSeen = new Map<LabScreen, Set<string>>();
const labOpening = (screen: LabScreen, seen: readonly string[]) => {
  const held = labSeen.get(screen) ?? new Set<string>(ACCOUNT_OPENING_MOMENTS);
  for (const moment of seen) held.add(moment);
  labSeen.set(screen, held);
  return { reached: [], seen: [...held] };
};

/** The screen's player by name: the one their session carries and the one identity answers for them. */
const labPlayerName = (screen: LabScreen) => LAB_NAMES[screen] ?? LAB_SESSION.user.name;

const profilesOf = (screen: LabScreen, accounts: readonly string[]) =>
  Object.fromEntries(
    accounts.flatMap((account) => {
      const profile =
        BigInt(account) === BigInt(LAB_PLAYER)
          ? { name: labPlayerName(screen), portrait: LAB_SESSION.user.image, realmsId: LAB_SESSION.user.realmsId }
          : (LAB_PROFILES[account] ?? LAB_CHAT_PROFILES.get(BigInt(account)));
      return profile ? [[account, profile]] : [];
    }),
  );

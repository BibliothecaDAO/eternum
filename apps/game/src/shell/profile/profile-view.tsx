import "./profile-view.css";

import { canonicalRealm } from "@bibliothecadao/eternum";
import { settledRealmBonus } from "@bibliothecadao/eternum/game-client";
import { aspectName, catalogOrder, formatAmount } from "@bibliothecadao/types";
import { profileOfIdentityUser } from "@realms-world/identity";
import { useState, type CSSProperties } from "react";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { useHeldRealms } from "@/hooks/use-holdings";
import { usePlayerProfile } from "@/hooks/use-player-profile";
import { playerPortraitUrl } from "@/services/identity/player-portrait";
import { aspectVariables } from "@/tokens";
import { AspectMark } from "@/ui/design-system/aspect-mark";
import { Icon } from "@/ui/design-system/icon";
import { AppButton, AppPanel, AppPortrait } from "@/ui/design-system/kit/app-elements";
import { CardGrid } from "@/ui/design-system/kit/hud-elements";
import { OrderEmblem } from "@/ui/design-system/kit/order-emblem";
import { PlayerName } from "@/ui/design-system/kit/player-name";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import {
  FRAGMENTS_PAGE_WORDS,
  HOME_STEP_WORDS,
  INVITE_WORDS,
  LORDS_EARNED,
  PROFILE_WORDS,
  RANK,
  SEASON_WORDS,
  SITES_CLEARED,
  YOUR_REALMS,
  numberedRealm,
} from "@/ui/design-system/kit/words";
import { findOwnEntry, wholeLords } from "@/ui/features/frontier/board/standings";
import { HomeArt } from "@/ui/shared/components/home-art";

import { useLayout } from "../frame/layout";
import { isAspectSeason, useDirectory, useLeaderboard, useRecentResults } from "../herald";
import { Loading } from "../loading";
import { ageOf } from "../play/ages";
import { useOrderIntent } from "../play/order-intent";
import { CopySeasonInvite, SeasonInviteAlerts, useSeasonInvite } from "../play/season-invite";
import { questBonusOf, SEASON_SPENDS_FRAGMENTS, seasonPlayerHome } from "../season";
import { chooseSeason } from "../season-pick";
import { HistoryRow } from "../season-tab/history-row";
import { FRAGMENTS_PATH } from "../shop/fragments-route";
import { useNowSeconds } from "../use-now";
import { RealmsSheet, RealmsStatus } from "./holdings-strip";

const useCardProfile = (account: string, own: boolean) => {
  const identity = useIdentitySession();
  const fromSession = own && identity.status === "signed-in";
  const looked = usePlayerProfile(fromSession ? null : account);
  return fromSession ? { ...profileOfIdentityUser(identity.session.user), known: true } : looked;
};

const HISTORY = 8;

const useSeasonStanding = (account: string, own: boolean) => {
  const games = useDirectory().data?.games ?? [];
  const season = chooseSeason(games, true);
  const aspectSeason = isAspectSeason(season);
  const board = useLeaderboard(season ?? null);
  const entries = board.data?.entries;
  const standing = entries && findOwnEntry(entries, account);
  const home = own && aspectSeason ? seasonPlayerHome(season) : null;
  const standingOrder = standing ? catalogOrder(standing.order) : (home?.order ?? null);
  const aspect = home?.aspect ?? standingOrder?.aspect ?? null;
  return { season, standing, field: entries?.length, order: standingOrder, aspect, realm: home?.realm ?? null };
};

type SeasonStanding = ReturnType<typeof useSeasonStanding>;

export const useOwnSeasonStanding = (account: string) => {
  const standing = useSeasonStanding(account, true);
  const { intent } = useOrderIntent();
  const chosenOrderId = intent.data?.order ?? null;
  const chosenOrder = chosenOrderId !== null ? catalogOrder(chosenOrderId) : null;
  const order = standing.order ?? chosenOrder;
  const aspect = standing.aspect ?? order?.aspect ?? null;
  const aspectPending = aspect === null && intent.isPending;
  return { ...standing, order, aspect, aspectPending };
};

export const ProfileView = ({ account, own }: { account: string; own: boolean }) => {
  const standing = useSeasonStanding(account, own);
  return useLayout() === "phone" ? (
    <div data-you-profile className="flex flex-col gap-4">
      <PlayerCard account={account} own={own} standing={standing} />
      <History account={account} own={own} />
    </div>
  ) : (
    <div data-you-profile className="grid grid-cols-[theme(width.rail)_minmax(0,1fr)] items-start gap-6">
      <PlayerCard account={account} own={own} standing={standing} />
      <RecentGames account={account} own={own} />
    </div>
  );
};

export const PlayerCard = ({
  account,
  own,
  standing: seasonStanding,
  hideInvite = false,
}: {
  account: string;
  own: boolean;
  standing: SeasonStanding;
  hideInvite?: boolean;
}) => {
  const profile = useCardProfile(account, own);
  const { standing, field, order, aspect, realm } = seasonStanding;
  const frontier = ageOf("frontier");
  const cardStyle = aspect !== null ? (aspectVariables(aspect) as CSSProperties) : undefined;
  return (
    <div data-you-profile style={cardStyle} className="profile-card-wrap">
      <AppPanel
        title={frontier.name}
        painting={frontier.painting}
        cue={
          standing ? (
            <span className="flex items-center gap-1.5">
              {aspect && <AspectMark aspect={aspect} size={20} decorative />}
              <OrderEmblem order={standing.order} size={20} />
              <b className="text-app-gold">{`#${standing.rank}`}</b>
              {SEASON_WORDS.of} {formatAmount(field)}
            </span>
          ) : realm && aspect !== null ? (
            <span className="flex items-center gap-1.5">
              <AspectMark aspect={aspect} size={20} decorative />
              <span className="text-app-ink">{realm.name}</span>
            </span>
          ) : undefined
        }
      >
        <div className="profile-identity">
          <div className="profile-hero">
            <div className="profile-avatar">
              <AppPortrait
                src={profile.known ? playerPortraitUrl(account, profile.portrait) : undefined}
                name={profile.known ? (profile.name ?? "") : ""}
                size="lg"
                own={own}
              />
              {aspect !== null && (
                <span className="profile-avatar__facet">
                  <AspectMark aspect={aspect} size={28} decorative />
                </span>
              )}
            </div>
            <div className="profile-hero__info">
              <h2 className="profile-hero__name max-w-full">
                <PlayerName account={account} aspect={aspect} profile={profile.known ? profile : undefined} />
              </h2>
              {order ? (
                <div className="profile-hero__sub">
                  {aspect && <span className="profile-hero__aspect">{aspectName(aspect)}</span>}
                  <span className="inline-flex items-center gap-1">
                    <OrderEmblem order={order.orderId} size={18} />
                    {order.orderName}
                  </span>
                </div>
              ) : (
                <p className="text-app-label text-app-muted">{SEASON_WORDS.notOnBoard}</p>
              )}
            </div>
          </div>
          {standing && order && (
            <>
              <div className="profile-stats">
                <div className="profile-stat">
                  <span className="profile-stat__value">
                    <Icon name="crown" size={18} />
                    {`#${standing.rank}`}
                  </span>
                  <span className="profile-stat__label">{RANK}</span>
                </div>
                <div className="profile-stat">
                  <span className="profile-stat__value">
                    <Icon name="attack" size={18} />
                    {formatAmount(standing.sites_cleared.total)}
                  </span>
                  <span className="profile-stat__label">{SITES_CLEARED}</span>
                </div>
                <div className="profile-stat">
                  <span className="profile-stat__value">
                    <Icon name="lords" size={18} />
                    {formatAmount(wholeLords(standing.rewards.lords))}
                  </span>
                  <span className="profile-stat__label">{LORDS_EARNED}</span>
                </div>
              </div>
              <div className="profile-crests">
                {aspect && (
                  <span className="profile-crest">
                    <AspectMark aspect={aspect} size={32} decorative />
                    <span className="profile-crest__name">{aspectName(aspect)}</span>
                  </span>
                )}
                <span className="profile-crest">
                  <OrderEmblem order={order.orderId} size={32} />
                  <span className="profile-crest__name">{order.orderName}</span>
                </span>
              </div>
            </>
          )}
          {own && (
            <div className="profile-actions">
              {SEASON_SPENDS_FRAGMENTS && (
                <AppButton kind="primary" icon="fragment" to={FRAGMENTS_PATH} className="w-full">
                  {FRAGMENTS_PAGE_WORDS.title}
                </AppButton>
              )}
              {!hideInvite &&
                (aspect !== null ? (
                  <InviteAction />
                ) : (
                  <AppButton kind="secondary" icon="play" to="/" className="w-full">
                    {PROFILE_WORDS.joinAspect}
                  </AppButton>
                ))}
            </div>
          )}
        </div>
      </AppPanel>
    </div>
  );
};

const InviteAction = () => {
  const invite = useSeasonInvite();
  return (
    <div className="flex flex-col gap-2">
      <CopySeasonInvite invite={invite} size="md" icon="share" label={INVITE_WORDS.copy} className="w-full" />
      <SeasonInviteAlerts invite={invite} />
    </div>
  );
};

const SHOWCASE_REALMS = 9;

export const RealmsShowcase = ({ onLinkWallet }: { onLinkWallet?: () => void }) => {
  const { wallet, held } = useHeldRealms();
  const directory = useDirectory();
  const questBonus = questBonusOf(chooseSeason(directory.data?.games ?? [], true));
  const [allOpen, setAllOpen] = useState(false);
  if (wallet === null) {
    return (
      <AppPanel title={YOUR_REALMS} icon="realm">
        <div className="flex flex-col gap-3">
          <p className="text-app-body text-app-muted">{PROFILE_WORDS.noWallet}</p>
          {onLinkWallet && (
            <div>
              <AppButton kind="secondary" icon="lock" onClick={onLinkWallet}>
                {FRAGMENTS_PAGE_WORDS.linkWallet}
              </AppButton>
            </div>
          )}
        </div>
      </AppPanel>
    );
  }
  if (held.isError || held.data?.length === 0)
    return (
      <AppPanel title={YOUR_REALMS} icon="realm">
        <RealmsStatus held={held} />
      </AppPanel>
    );
  const realms = held.data;
  if (!realms) return null;
  return (
    <>
      <AppPanel
        title={HOME_STEP_WORDS.yourRealmsCount(realms.length)}
        icon="realm"
        cue={
          realms.length > SHOWCASE_REALMS ? (
            <AppButton kind="secondary" onClick={() => setAllOpen(true)}>
              {HOME_STEP_WORDS.all(realms.length)}
            </AppButton>
          ) : undefined
        }
      >
        <CardGrid className="profile-realms-grid">
          {realms.slice(0, SHOWCASE_REALMS).map(({ realmId, map }) => {
            const info = canonicalRealm(realmId);
            const order = info && info.order !== 0 ? catalogOrder(info.order) : null;
            return (
              <li key={realmId} className="profile-realm-tile">
                <span className="profile-realm-tile__art">
                  <HomeArt map={map} icon="realm" size={32} />
                </span>
                <div className="profile-realm-tile__body">
                  <span className="profile-realm-tile__name">{numberedRealm(realmId, info?.name)}</span>
                  {order && (
                    <span className="profile-realm-tile__order">
                      <OrderEmblem order={order.orderId} size={14} />
                      <span className="truncate">{order.orderName}</span>
                    </span>
                  )}
                  {questBonus !== null && settledRealmBonus(questBonus, realmId) > 0 && (
                    <span className="profile-realm-tile__bonus">
                      <Icon name="reward" size={12} />
                      {HOME_STEP_WORDS.questBonus(settledRealmBonus(questBonus, realmId))}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </CardGrid>
      </AppPanel>
      {allOpen && <RealmsSheet held={held} onClose={() => setAllOpen(false)} />}
    </>
  );
};

export const RecentGames = ({ account, own }: { account: string; own: boolean }) => (
  <History account={account} own={own} titled />
);

const History = ({ account, own, titled = false }: { account: string; own: boolean; titled?: boolean }) => {
  const history = useRecentResults(HISTORY, account, true, "frontier");
  const now = useNowSeconds();
  if (history.isError)
    return <ServiceFailure service="results" error={history.error} retry={() => void history.refetch()} />;
  if (history.isPending) return <Loading />;
  const frontierGames = history.data.games.filter((game) => game.mode === "frontier");
  if (frontierGames.length === 0)
    return titled ? (
      <AppPanel title={PROFILE_WORDS.recentGames} icon="victory">
        <p className="text-app-body text-app-muted">{own ? PROFILE_WORDS.noGamesOwn : PROFILE_WORDS.noGames}</p>
      </AppPanel>
    ) : null;
  return (
    <AppPanel title={PROFILE_WORDS.recentGames} icon="victory" flush>
      {frontierGames.map((game) => (
        <HistoryRow key={`${game.chainId}:${game.game_id}`} game={game} player={account} now={now} />
      ))}
    </AppPanel>
  );
};

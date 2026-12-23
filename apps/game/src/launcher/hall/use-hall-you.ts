import { canonicalRealm } from "@bibliothecadao/eternum";
import { gloryAmount, settledRealmBonus } from "@bibliothecadao/eternum/game-client";
import {
  type AspectId,
  aspectName,
  aspects,
  catalogOrder,
  formatAmount,
  formatOrdinal,
  type IOrder,
  rankName,
} from "@bibliothecadao/types";
import { type AccountPartner, profileOfIdentityUser } from "@realms-world/identity";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { useHeldRealms } from "@/hooks/use-holdings";
import { usePlayerProfile } from "@/hooks/use-player-profile";
import { playerPortraitUrl } from "@/services/identity/player-portrait";
import { readKnownPlayerName } from "@/services/identity/player-profiles";
import { normalizeLeaderboardAddress } from "@/services/leaderboard/landing-leaderboard-service";
import { isGameOver } from "@/runtime/world/directory";
import { usePartners } from "@/shell/partners/partner-check";
import { gameRefOf, useAllAspectRosters, useDirectory } from "@/shell/herald";
import { gloryRankOf } from "@/shell/glory-rank";
import type { SeasonStanding } from "@/shell/profile/season-standing";
import { questBonusOf, realmHomeOf, seasonTitle } from "@/shell/season";
import { chooseSeason, seasonRealm } from "@/shell/season-pick";
import { mergeAspectRosters } from "@/shell/season-tab/glory-rows";
import type { Rank } from "@/three/ui/parts/ranked-face";
import { words } from "@/ui/design-system/kit/words";

export interface HallPlayer {
  own: boolean;
  name: string | null;
  portraitUrl: string | null;
  aspect: AspectId | null;
  allegiance: string | null;
  order: IOrder | null;
  endedSeason: string | null;
  sealed: boolean;
  gloryRank: Rank | undefined;
  partners: readonly AccountPartner[];
  place: string | null;
  glory: string | null;
  realm: { name: string; rank: string | null } | "none" | null;
}

export interface HeldRealm {
  id: number;
  name: string;
  mapUrl: string | null;
  order: IOrder | null;
  bonus: string | null;
}

export type HeldRealmsView =
  | { state: "unlinked" | "loading" | "empty" }
  | { state: "failed"; retry: () => void }
  | { state: "held"; realms: readonly HeldRealm[] };

const useSeasonMember = (account: string, season: SeasonStanding["season"]) => {
  const rosters = useAllAspectRosters(season ? gameRefOf(season) : null);
  const player = normalizeLeaderboardAddress(account);
  const served = rosters.flatMap(({ data }, index) => (data ? [{ aspect: aspects[index]!.id, roster: data }] : []));
  const everyRosterRead = served.length === rosters.length;
  const row = mergeAspectRosters(served).rows.find(
    ({ member }) => normalizeLeaderboardAddress(member.owner) === player,
  );
  return { member: row?.member, rank: everyRosterRead ? row?.rank : undefined, everyRosterRead };
};

const useSeasonHome = (
  account: string,
  own: boolean,
  { season, standing, order }: SeasonStanding,
): Pick<HallPlayer, "place" | "glory" | "realm" | "sealed" | "gloryRank" | "order"> => {
  const games = useDirectory().data?.games;
  const { member, rank, everyRosterRead } = useSeasonMember(account, season);
  const place = standing?.rank ?? rank;
  const settled = own && season ? seasonRealm(season) : null;
  const name = settled?.name ?? (member && canonicalRealm(member.realm_id).name);
  const level = settled?.level ?? standing?.level;
  const held = own ? season?.player_state : member;
  const gloryHolder = own
    ? (held ?? games?.find(({ player_state }) => player_state?.eternal_glory)?.player_state)
    : member;
  const hasNoRealm = games !== undefined && (own || (everyRosterRead && !standing));
  return {
    place: place === undefined ? null : formatOrdinal(place),
    glory: member ? formatAmount(gloryAmount(member.glory)) : null,
    realm: name ? { name, rank: level === undefined ? null : rankName(level) } : hasNoRealm ? "none" : null,
    order: order ?? (member ? realmHomeOf(member.realm_id).order : null),
    sealed: held?.ancient_seal ?? false,
    gloryRank: gloryRankOf(gloryHolder?.eternal_glory),
  };
};

export const useHallPlayer = (account: string, own: boolean, seasonStanding: SeasonStanding): HallPlayer => {
  const identity = useIdentitySession();
  const user = own && identity.status === "signed-in" ? identity.session.user : null;
  const looked = usePlayerProfile(user ? null : account);
  const profile = user ? { ...profileOfIdentityUser(user), known: true } : looked;
  const partners = usePartners(user?.realmsId ?? null).partners;
  const { place, glory, realm, order, sealed, gloryRank } = useSeasonHome(account, own, seasonStanding);
  const { season } = seasonStanding;
  const aspect = seasonStanding.aspect ?? order?.aspect ?? null;
  const rank = realm === null || realm === "none" ? null : realm.rank;
  return {
    own,
    name: profile.known ? readKnownPlayerName(account, profile.name).text : null,
    portraitUrl: profile.known ? playerPortraitUrl(account, profile.portrait) : null,
    aspect,
    allegiance: [aspect === null ? null : aspectName(aspect), rank].filter(Boolean).join(" · ") || null,
    order,
    endedSeason: season && isGameOver(season) ? seasonTitle(season) : null,
    sealed,
    gloryRank,
    partners,
    place,
    glory,
    realm,
  };
};

export const useHeldRealmsView = (): HeldRealmsView => {
  const { wallet, held } = useHeldRealms();
  const questBonus = questBonusOf(chooseSeason(useDirectory().data?.games ?? [], true));
  if (wallet === null) return { state: "unlinked" };
  if (held.isError) return { state: "failed", retry: () => void held.refetch() };
  if (!held.data) return { state: "loading" };
  if (held.data.length === 0) return { state: "empty" };
  const realms = held.data.map(({ realmId, map }): HeldRealm => {
    const realm = canonicalRealm(realmId);
    const bonus = questBonus === null ? 0 : settledRealmBonus(questBonus, realmId);
    return {
      id: realmId,
      name: words.numberedRealm(realmId, realm?.name),
      mapUrl: map,
      order: realm && realm.order !== 0 ? catalogOrder(realm.order) : null,
      bonus: bonus > 0 ? words.homeStep.questBonus(bonus) : null,
    };
  });
  return { state: "held", realms };
};

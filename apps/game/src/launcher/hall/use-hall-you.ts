import { canonicalRealm } from "@bibliothecadao/eternum";
import { gloryAmount, settledRealmBonus } from "@bibliothecadao/eternum/game-client";
import {
  type AspectId,
  aspectName,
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
import { useSealHolder } from "@/hooks/use-seal-holder";
import { playerPortraitUrl } from "@/services/identity/player-portrait";
import { readKnownPlayerName } from "@/services/identity/player-profiles";
import { normalizeLeaderboardAddress } from "@/services/leaderboard/landing-leaderboard-service";
import { usePartners } from "@/shell/partners/partner-check";
import { gameRefOf, useAllAspectRosters, useDirectory } from "@/shell/herald";
import type { SeasonStanding } from "@/shell/profile/season-standing";
import { questBonusOf } from "@/shell/season";
import { chooseSeason } from "@/shell/season-pick";
import { words } from "@/ui/design-system/kit/words";

export interface HallPlayer {
  own: boolean;
  name: string | null;
  portraitUrl: string | null;
  aspect: AspectId | null;
  allegiance: string | null;
  sealed: boolean;
  partners: readonly AccountPartner[];
  place: string | null;
  glory: string | null;
  realm: { name: string; rank: string } | null;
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

const useSeasonGlory = (account: string, season: SeasonStanding["season"]): string | null => {
  const rosters = useAllAspectRosters(season ? gameRefOf(season) : null);
  const player = normalizeLeaderboardAddress(account);
  const member = rosters
    .flatMap(({ data }) => data?.members ?? [])
    .find(({ owner }) => normalizeLeaderboardAddress(owner) === player);
  return member ? formatAmount(gloryAmount(member.glory)) : null;
};

export const useHallPlayer = (account: string, own: boolean, seasonStanding: SeasonStanding): HallPlayer => {
  const identity = useIdentitySession();
  const user = own && identity.status === "signed-in" ? identity.session.user : null;
  const looked = usePlayerProfile(user ? null : account);
  const profile = user ? { ...profileOfIdentityUser(user), known: true } : looked;
  const partners = usePartners(user?.realmsId ?? null).partners;
  const sealed = useSealHolder(account);
  const glory = useSeasonGlory(account, seasonStanding.season);
  const { standing, aspect, home } = seasonStanding;
  const rank = standing ? rankName(standing.level) : null;
  return {
    own,
    name: profile.known ? readKnownPlayerName(account, profile.name).text : null,
    portraitUrl: profile.known ? playerPortraitUrl(account, profile.portrait) : null,
    aspect,
    allegiance: [aspect === null ? null : aspectName(aspect), rank].filter(Boolean).join(" · ") || null,
    sealed,
    partners: partners.filter(({ tag }) => tag !== null),
    place: standing ? formatOrdinal(standing.rank) : null,
    glory,
    realm: standing && home && rank ? { name: home, rank } : null,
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

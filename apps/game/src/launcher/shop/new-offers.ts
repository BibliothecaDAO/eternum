import { useEffect } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { useRealmsPlayer, gameRefOf, type DirectoryGame } from "@/shell/herald";
import { type MomentOffers, useMomentOffers } from "@/shell/shop/open-moment-packs";
import { isOpenSeason } from "@/shell/season-pick";

interface SeenOffers {
  byPlayer: Record<string, readonly string[]>;
}

const useSeenOffers = create<SeenOffers>()(
  persist((): SeenOffers => ({ byPlayer: {} }), {
    name: "eternum-seen-offers",
    storage: createJSONStorage(() => localStorage),
  }),
);

const useSeenBy = (player: string | null | undefined): readonly string[] | undefined =>
  useSeenOffers(({ byPlayer }) => (player ? byPlayer[player] : undefined));

export const useHasNewOffer = (game: DirectoryGame | null): boolean => {
  const player = useRealmsPlayer().data;
  const { data } = useMomentOffers(game && isOpenSeason(game) ? gameRefOf(game) : null);
  const seen = useSeenBy(player) ?? [];
  return data?.openings.some((opening) => !seen.includes(opening)) ?? false;
};

export const useSeesOffers = (offers: MomentOffers | undefined): void => {
  const player = useRealmsPlayer().data;
  useEffect(() => {
    if (!player || !offers) return;
    useSeenOffers.setState(({ byPlayer }) => ({ byPlayer: { ...byPlayer, [player]: offers.openings } }));
  }, [player, offers]);
};

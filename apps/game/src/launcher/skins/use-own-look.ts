import { useEffect } from "react";

import { useCosmeticStanding } from "@/shell/cosmetics/cosmetic-facts";
import type { ShownCastle } from "@/three/launcher/castle-model";
import type { HomePlace } from "@/three/launcher/skins";

import { ownLookOf } from "./use-skins-view";

export const useShownCastle = (
  place: HomePlace | null,
  castle: ShownCastle | null | undefined,
  isTried = false,
): void => {
  const { code, aspect, rank } = castle ?? NO_CASTLE;
  const isKnown = castle !== undefined;
  useEffect(() => {
    if (!place || !isKnown) return;
    const shown = code === null || rank === null ? null : { code, aspect, rank };
    place.wear(shown, isTried).catch((error: unknown) => console.error("skin_not_shown", error));
  }, [place, isKnown, isTried, code, aspect, rank]);
};

export const useOwnColours = (place: HomePlace | null): void => {
  const standing = useCosmeticStanding();
  useEffect(() => {
    if (standing) place?.fly(ownLookOf(standing).colours);
  });
};

export const useOwnLook = (place: HomePlace | null): void => {
  const standing = useCosmeticStanding();
  const own = standing ? ownLookOf(standing) : null;
  useShownCastle(place, own?.castle);
  useOwnColours(place);
  useEffect(() => {
    if (own) place?.dress(own.soldiers);
  });
};

const NO_CASTLE = { code: null, aspect: null, rank: null } as const;

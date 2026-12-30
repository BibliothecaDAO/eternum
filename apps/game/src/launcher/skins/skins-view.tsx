import { useEffect } from "react";

import { wantsLessMotion } from "@/hooks/store/use-world-appearance-store";
import type { SoldierSkins } from "@/three/launcher/skins";
import { WALLET_PATH } from "@/shell/profile/settings-route";

import { HOME_PATH } from "../places-route";
import { useBuiltPlace, useHasLanded } from "../standing";
import { usePlaceDoors } from "../use-place-doors";
import { usePlaceView } from "../use-place-view";
import { usePurse } from "../use-purse";
import { skinsScreen } from "./skins-screen";
import { useSkinsView } from "./use-skins-view";
import { useOwnColours, useShownCastle } from "./use-own-look";
import { useTurnedPreview } from "./use-turned-preview";

export const SkinsView = () => {
  const ways = usePlaceDoors();
  const purse = usePurse();
  const view = useSkinsView();
  const place = useBuiltPlace("skins");
  const hasLanded = useHasLanded();
  useShownCastle(place, view.state === "ready" ? view.shown : undefined, true);
  useOwnColours(place);
  const soldiers = view.state === "ready" ? view.shown.soldiers : NO_SKINS;
  const selected = view.state === "ready" ? view.shown.soldier : undefined;
  const { section } = view;
  useEffect(() => {
    place?.dress(soldiers, selected);
  }, [place, soldiers, selected]);
  useEffect(() => {
    place?.look(section, wantsLessMotion() || !hasLanded);
  }, [place, section, hasLanded]);
  useTurnedPreview(place, view.state === "ready" ? view.open : null, () => ways.follow(HOME_PATH));
  usePlaceView((screen) =>
    skinsScreen(
      { view, purse, ways, hasLanded },
      {
        linkWallet: () => ways.follow(WALLET_PATH),
        open: ways.follow,
        keepClear: (height, leftInset) => place?.keepClear(height + (screen.footInset ?? 0), leftInset),
      },
      screen,
    ),
  );
  return null;
};

const NO_SKINS: SoldierSkins = new Map();

import { useEffect } from "react";

import { WALLET_PATH } from "@/shell/profile/settings-route";

import { useBuiltPlace } from "../standing";
import { usePlaceDoors } from "../use-place-doors";
import { usePlaceView } from "../use-place-view";
import { usePurse } from "../use-purse";
import { skinsScreen } from "./skins-screen";
import { useSkinsView } from "./use-skins-view";

export const SkinsView = () => {
  const ways = usePlaceDoors();
  const purse = usePurse();
  const view = useSkinsView();
  const place = useBuiltPlace("skins");
  const { code, aspect, rank } = view.state === "ready" ? view.shown : NOTHING_SHOWN;
  useEffect(() => {
    if (!place || code === null || rank === null) return;
    place.wear({ code, aspect, rank }).catch((error: unknown) => console.error("skin_not_shown", error));
  }, [place, code, aspect, rank]);
  usePlaceView((screen) =>
    skinsScreen(
      { view, purse, ways },
      {
        linkWallet: () => ways.follow(WALLET_PATH),
        open: ways.follow,
        keepClear: (height) => place?.keepClear(height + (screen.footInset ?? 0)),
      },
      screen,
    ),
  );
  return null;
};

const NOTHING_SHOWN = { code: null, aspect: null, rank: null } as const;

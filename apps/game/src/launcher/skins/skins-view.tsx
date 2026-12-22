import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

import { WALLET_PATH } from "@/shell/profile/settings-route";
import { words } from "@/ui/design-system/kit/words";

import { placeFrame } from "../place-frame";
import { useBuiltPlace } from "../standing";
import { usePlaceView } from "../use-place-view";
import { usePurse } from "../use-purse";
import { panelHeightOf, skinsScreen } from "./skins-screen";
import { useSkinsView } from "./use-skins-view";

export const SkinsView = () => {
  const navigate = useNavigate();
  const purse = usePurse();
  const view = useSkinsView();
  const place = useBuiltPlace("skins");
  const { code, aspect, rank } = view.state === "ready" ? view.shown : NOTHING_SHOWN;
  useEffect(() => {
    if (!place || code === null || rank === null) return;
    place.wear({ code, aspect, rank }).catch((error: unknown) => console.error("skin_not_shown", error));
  }, [place, code, aspect, rank]);
  const open = (path: string) => navigate(path);
  usePlaceView((screen) => {
    const body = skinsScreen(view, { linkWallet: () => open(WALLET_PATH), open }, screen);
    place?.keepClear(panelHeightOf(body, screen.width) + (screen.footInset ?? 0));
    return placeFrame({ title: words.launcherHome.skins, purse, open, body }, screen);
  });
  return null;
};

const NOTHING_SHOWN = { code: null, aspect: null, rank: null } as const;

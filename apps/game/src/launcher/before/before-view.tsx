import { useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";

import { useIdentitySession } from "@/hooks/context/identity-session";

import { CodeWindow } from "../codes/code-window";
import { GAMES_PATH, HOME_PATH } from "../places-route";
import { useBuiltPlace, useHasLanded } from "../standing";
import { usePlaceDoors } from "../use-place-doors";
import { usePlaceView } from "../use-place-view";
import { usePressedThings } from "../use-pressed-things";
import { usePurse } from "../use-purse";
import { useIsChatOpenBeside } from "../windows/launcher-chat";
import { closeChat } from "../windows/place-dock";
import { type BeforeFacts, beforeScreen } from "./before-screen";
import { useBeforeFacts } from "./use-before-facts";
import { useGoneUnits } from "./use-gone-units";
import { useRunningFacts } from "./use-running-facts";

export const BeforeView = () => {
  const { search } = useLocation();
  const identity = useIdentitySession();
  const ways = usePlaceDoors();
  const purse = usePurse();
  const place = useBuiltPlace("before");
  const hasLanded = useHasLanded();
  const isChatOpen = useIsChatOpenBeside();
  const [askingCode, setAskingCode] = useState(() => new URLSearchParams(search).has("code"));
  const [wantsPrizes, setWantsPrizes] = useState(false);
  const arePrizesOpen = wantsPrizes && !isChatOpen;
  const before = useBeforeFacts(arePrizesOpen);
  const running = useRunningFacts();
  const { known, facts, doors } = before.isHeld ? before : (running ?? before);
  const { pick, signIn } = doors;
  const goneUnits = useGoneUnits(facts?.countdown?.left ?? null);
  const standings = facts && JSON.stringify([facts.towers, facts.finishHeight]);
  useEffect(() => {
    if (standings === null) return;
    const [towers, finishHeight] = JSON.parse(standings) as [BeforeFacts["towers"], number];
    place?.standTowers(towers, finishHeight);
  }, [place, standings]);
  usePressedThings(
    place,
    facts && {
      "tower-1": () => pick(1),
      "tower-2": () => pick(2),
      "tower-3": () => pick(3),
      "tower-4": () => pick(4),
    },
    undefined,
    () => ways.follow(HOME_PATH),
  );
  const togglePrizes = () => {
    if (!arePrizesOpen) closeChat();
    setWantsPrizes(!arePrizesOpen);
  };
  usePlaceView((screen) =>
    beforeScreen(
      facts,
      { pick, togglePrizes, askCode: signIn ?? (() => setAskingCode(true)), follow: ways.follow },
      { ways, purse, hasLanded, isChatOpen, goneUnits, feetIn: (room) => place?.feet(screen, room) ?? [] },
      screen,
    ),
  );
  if (!facts && known) return <Navigate to={GAMES_PATH} replace />;
  const owner = identity.status === "signed-in" ? identity.session.user.realmsId : null;
  return askingCode && owner !== null && <CodeWindow owner={owner} onClose={() => setAskingCode(false)} />;
};

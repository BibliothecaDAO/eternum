import { useCallback, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";

import { useIdentitySession } from "@/hooks/context/identity-session";
import type { PlaceScreen } from "@/three/launcher/place";

import { OrderWindow } from "../aspects/order-window";
import { CodeWindow } from "../codes/code-window";
import { ISLANDS_PATH } from "../places-route";
import { usePlaceView } from "../use-place-view";
import { type BeforeFacts, type BeforeHead, beforeScreen, waitingScreen } from "./before-screen";
import { PrizesWindow } from "./prizes-window";
import { useBeforeFacts } from "./use-before-facts";

const Drawn = ({ facts }: { facts: BeforeFacts }) => {
  usePlaceView(useCallback((screen: PlaceScreen) => beforeScreen(facts, screen), [facts]));
  return null;
};

const Waiting = ({ head }: { head: BeforeHead }) => {
  usePlaceView((screen) => waitingScreen(head, screen));
  return null;
};

export const BeforeView = () => {
  const { search } = useLocation();
  const identity = useIdentitySession();
  const [askingCode, setAskingCode] = useState(() => new URLSearchParams(search).has("code"));
  const [showingPrizes, setShowingPrizes] = useState(false);
  const { known, head, screen, window } = useBeforeFacts({
    askCode: () => setAskingCode(true),
    askPrizes: () => setShowingPrizes(true),
  });
  if (!screen) return known ? <Navigate to={ISLANDS_PATH} replace /> : <Waiting head={head} />;
  const owner = identity.status === "signed-in" ? identity.session.user.realmsId : null;
  return (
    <>
      <Drawn facts={screen} />
      {window && <OrderWindow {...window} />}
      {showingPrizes && <PrizesWindow onClose={() => setShowingPrizes(false)} />}
      {askingCode && owner !== null && <CodeWindow owner={owner} onClose={() => setAskingCode(false)} />}
    </>
  );
};

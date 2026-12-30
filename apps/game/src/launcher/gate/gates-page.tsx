import { Outlet, useMatch } from "react-router-dom";

import { PlacePage } from "../place-page";
import { GAMES_PATH } from "../places-route";
import { useStandingPlace } from "../standing";
import { useStandsAtTheGate } from "./crossing";

const GatesPage = () => {
  const isOnGames = useMatch(GAMES_PATH) !== null;
  const isAtTheGate = useStandsAtTheGate();
  const flyingToGames = useStandingPlace(({ wanted, flies }) => wanted === "games" && flies);
  if (!isOnGames && !isAtTheGate) return null;
  return <PlacePage name={isAtTheGate && !flyingToGames ? "gate" : "games"} />;
};

export const OverOneGatesPage = () => (
  <>
    <Outlet />
    <GatesPage />
  </>
);

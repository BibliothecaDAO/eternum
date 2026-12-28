import { Outlet, useMatch } from "react-router-dom";

import { PlacePage } from "../place-page";
import { GAMES_PATH } from "../places-route";
import { useStandsAtTheGate } from "./crossing";

const GatesPage = () => {
  const isOnGames = useMatch(GAMES_PATH) !== null;
  const isAtTheGate = useStandsAtTheGate();
  return isOnGames || isAtTheGate ? <PlacePage name={isAtTheGate ? "gate" : "games"} /> : null;
};

export const OverOneGatesPage = () => (
  <>
    <Outlet />
    <GatesPage />
  </>
);

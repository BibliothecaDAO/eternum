import { useGameView } from "@/hooks/use-game-view";

import { type StandingPopup as StandingPopupContent, standingPopupScreen } from "./standing-popup-screen";

export const StandingPopup = (popup: StandingPopupContent) => {
  useGameView("popup", "frontier", (look, page) => standingPopupScreen(popup, look, page));
  return null;
};

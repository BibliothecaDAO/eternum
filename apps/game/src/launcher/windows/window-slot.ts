import { useContext } from "react";

import { usePlaceWindow } from "../use-place-view";
import type { SmallWindow } from "./small-window";
import { WindowSeat } from "./window-seat";

export const useSmallWindow = (shown: SmallWindow): void => {
  const seat = useContext(WindowSeat);
  const { dialog, close, ...stand } = seat ? seat(shown) : shown;
  usePlaceWindow(dialog, close, stand);
};

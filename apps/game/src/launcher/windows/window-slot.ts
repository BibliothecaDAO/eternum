import { usePlaceWindow } from "../use-place-view";
import { useCountsAsOpen } from "./open-windows";
import type { SmallWindow } from "./small-window";

export const useSmallWindow = ({ dialog, close, ...stand }: SmallWindow): void => {
  useCountsAsOpen();
  usePlaceWindow(dialog, close, stand);
};

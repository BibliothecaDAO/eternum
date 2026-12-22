import { usePlaceWindow } from "../use-place-view";
import type { SmallWindow } from "./small-window";

export const useSmallWindow = ({ dialog, close }: SmallWindow): void => usePlaceWindow(dialog, close);

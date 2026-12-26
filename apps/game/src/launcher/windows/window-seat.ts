import { createContext } from "react";

import type { SmallWindow } from "./small-window";

export const WindowSeat = createContext<((shown: SmallWindow) => SmallWindow) | null>(null);

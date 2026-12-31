import type { NativeRows } from "@bibliothecadao/eternum/game-client";
import { createContext, createElement, useContext, type ReactNode } from "react";

import { baneOn } from "./bane-on";
import { type BoonKind, type BoonToday, useBoonsToday } from "./boon-face";

const BaneDay = createContext<readonly BoonToday[]>([]);

export const BaneDayProvider = ({ realm, children }: { realm: NativeRows["Structure"] | null; children: ReactNode }) =>
  createElement(BaneDay.Provider, { value: useBoonsToday(realm) }, children);

export const useBaneCut = (figure: BoonKind): BoonToday | null => baneOn(useContext(BaneDay), figure) ?? null;

import "./bane-mark.css";

import type { NativeRows } from "@bibliothecadao/eternum/game-client";
import { createContext, useContext, type ReactNode } from "react";

import { baneOn } from "./bane-on";
import { type BoonKind, type BoonToday, useBoonsToday } from "./boon-face";

const BaneDay = createContext<readonly BoonToday[]>([]);

export const BaneDayProvider = ({
  realm,
  children,
}: {
  realm: NativeRows["Structure"] | null;
  children: ReactNode;
}) => <BaneDay.Provider value={useBoonsToday(realm)}>{children}</BaneDay.Provider>;

export const useBaneCut = (figure: BoonKind): BoonToday | null => baneOn(useContext(BaneDay), figure) ?? null;

export const BaneFigure = ({
  figure,
  altered = true,
  children,
}: {
  figure: BoonKind;
  altered?: boolean;
  children: ReactNode;
}) => {
  const cut = useBaneCut(figure);
  if (!cut || !altered) return <>{children}</>;
  return (
    <span className="bane-figure" data-bane-figure={figure} data-tip-bane={cut.line} data-tip-bane-icon={cut.iconUrl}>
      {children}
      <span aria-hidden="true" className="bane-figure__mark">
        {cut.mark}
      </span>
    </span>
  );
};

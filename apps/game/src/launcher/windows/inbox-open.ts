import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { create } from "zustand";

import { windowAt } from "./window-address";

export const INBOX_PATH = "#inbox";

export type InboxTab = "gifts" | "news";

export interface InboxOpening {
  tab: InboxTab;
  isReading?: boolean;
}

const useInboxOpen = create<{ opening: InboxOpening | null }>(() => ({ opening: null }));

export const useInboxOpening = (): InboxOpening | null => useInboxOpen(({ opening }) => opening);
export const readNewestNote = (): void => useInboxOpen.setState({ opening: { tab: "news", isReading: true } });
export const closeInbox = (): void => useInboxOpen.setState({ opening: null });
export const useInboxClosedOffPlaces = (isPlace: boolean): void => {
  const isReading = windowAt(useLocation())?.kind === "reading";
  useEffect(() => {
    if (!isPlace || isReading) closeInbox();
  }, [isPlace, isReading]);
};
export const toggleInbox = (tab: InboxTab): void =>
  useInboxOpen.setState(({ opening }) => ({ opening: opening === null ? { tab } : null }));

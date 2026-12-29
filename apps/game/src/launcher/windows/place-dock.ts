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

type Dock = "chat" | InboxOpening | null;

const useDock = create<{ shown: Dock }>(() => ({ shown: null }));

export const useInboxOpening = (): InboxOpening | null => useDock(({ shown }) => (shown === "chat" ? null : shown));
export const useIsChatOpen = (): boolean => useDock(({ shown }) => shown === "chat");

export const openChat = (): void => useDock.setState({ shown: "chat" });
export const toggleChat = (): void => useDock.setState(({ shown }) => ({ shown: shown === "chat" ? null : "chat" }));
export const closeChat = (): void => {
  if (useDock.getState().shown === "chat") useDock.setState({ shown: null });
};

export const dockLinkedChat = (leave: () => void): (() => void) => {
  openChat();
  const unsubscribe = useDock.subscribe(({ shown }) => {
    if (shown !== "chat") leave();
  });
  return () => {
    unsubscribe();
    closeChat();
  };
};

export const readNewestNote = (): void => useDock.setState({ shown: { tab: "news", isReading: true } });
export const toggleInbox = (tab: InboxTab): void =>
  useDock.setState(({ shown }) => ({ shown: shown === null || shown === "chat" ? { tab } : null }));
export const closeInbox = (): void => {
  if (useDock.getState().shown !== "chat") useDock.setState({ shown: null });
};

export const useInboxClosedOffPlaces = (isPlace: boolean): void => {
  const isReading = windowAt(useLocation())?.kind === "reading";
  useEffect(() => {
    if (!isPlace || isReading) closeInbox();
  }, [isPlace, isReading]);
};

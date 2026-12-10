import { AudioManager } from "@/audio/core/AudioManager";
import { create } from "zustand";

import type { Headline } from "./headline-types";

const KEPT_IDS = 200;

export const useHeadlineQueue = create<{ queue: readonly Headline[]; told: readonly string[] }>(() => ({
  queue: [],
  told: [],
}));

export const announceHeadline = (headline: Headline) => {
  const { queue, told } = useHeadlineQueue.getState();
  if (told.includes(headline.id)) return;
  useHeadlineQueue.setState({ queue: [...queue, headline], told: [...told, headline.id].slice(-KEPT_IDS) });
  try {
    AudioManager.getInstance().play("news.headline");
  } catch {}
};

export const finishHeadline = () => useHeadlineQueue.setState(({ queue }) => ({ queue: queue.slice(1) }));

export const clearHeadlines = () => useHeadlineQueue.setState({ queue: [], told: [] });

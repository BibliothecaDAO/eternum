import { formatContentDay } from "@bibliothecadao/types";
import { useState } from "react";

import { frontierNotes, NEWEST_NOTE_LINE, useIsNewestNoteNews, useNewestNoteRead } from "@/shell/news/newest-note";
import { useStandingPrompt } from "@/shell/standing-prompts";
import { words } from "@/ui/design-system/kit/words";

import { MessageCard } from "./message-card";
import { NewsWindow } from "./news-window";

export const NewsPrompt = ({ player, clear }: { player: string | null; clear: boolean }) => {
  const isNews = useIsNewestNoteNews();
  const { open, close } = useStandingPrompt("whats-new", clear && player !== null && isNews, [NEWEST_NOTE_LINE]);
  return open ? <NewsCard close={close} /> : null;
};

export const NewsCard = ({ close }: { close: () => void }) => {
  const [reading, setReading] = useState(false);
  if (reading) return <NewsWindow onClose={close} />;
  const note = frontierNotes[0]!;
  return (
    <MessageCard
      name="whats-new"
      title={words.app.whatsNew}
      painting="brooding-plains"
      focus={[0.5, 0.4]}
      medal="book"
      lines={[
        { text: words.news.newest(note.title, formatContentDay(note.date)), strong: true },
        { text: note.summary },
      ]}
      action={{ label: words.news.open, press: () => setReading(true) }}
      close={close}
    />
  );
};

export const useNewsWindow = () => {
  const [open, setOpen] = useState(false);
  const unread = !useNewestNoteRead();
  return { unread, show: () => setOpen(true), window: open ? <NewsWindow onClose={() => setOpen(false)} /> : null };
};

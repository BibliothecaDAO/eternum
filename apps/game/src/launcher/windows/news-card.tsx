import { formatContentDay } from "@bibliothecadao/types";

import { frontierNotes, NEWEST_NOTE_LINE, useIsNewestNoteNews } from "@/shell/news/newest-note";
import { useStandingPrompt } from "@/shell/standing-prompts";
import { words } from "@/ui/design-system/kit/words";

import { MessageCard } from "./message-card";
import { readNewestNote } from "./inbox-open";

export const NewsPrompt = () => {
  const isNews = useIsNewestNoteNews();
  const { open, close } = useStandingPrompt("whats-new", isNews, [NEWEST_NOTE_LINE]);
  return open ? <NewsCard close={close} /> : null;
};

export const NewsCard = ({ close }: { close: () => void }) => {
  const note = frontierNotes[0]!;
  const read = () => {
    close();
    readNewestNote();
  };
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
      action={{ label: words.news.open, press: read }}
      close={close}
    />
  );
};

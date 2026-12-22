import { formatContentDay } from "@bibliothecadao/types";
import { createPortal } from "react-dom";
import { useState } from "react";

import {
  frontierChanges,
  frontierNotes,
  markNewestNoteRead,
  NEWEST_NOTE_LINE,
  useNewestNoteRead,
} from "@/shell/news/newest-note";
import { useStandingPrompt } from "@/shell/standing-prompts";
import type { PatchChange } from "@/shell/news/patch-note";
import { Icon } from "@/ui/design-system/icon";
import { HudIconButton } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";

import { StandingPopupCard } from "./standing-popup-card";

export const WhatsNewPopup = ({ player, clear }: { player: string | null; clear: boolean }) => {
  const prompt = useStandingPrompt("whats-new", clear && player !== null, [NEWEST_NOTE_LINE]);
  if (!prompt.open) return null;
  return <WhatsNewPopupCard close={prompt.close} />;
};

export const WhatsNewPopupCard = ({ close }: { close: () => void }) => (
  <StandingPopupCard
    prompt="whats-new"
    title={words.app.whatsNew}
    painting="brooding-plains"
    focus={[0.5, 0.4]}
    medal="book"
    close={close}
    lines={[]}
  >
    <WhatsNewNote />
  </StandingPopupCard>
);

export const useWhatsNewDialog = () => {
  const [open, setOpen] = useState(false);
  const read = useNewestNoteRead();
  const close = () => {
    void markNewestNoteRead();
    setOpen(false);
  };
  return {
    unread: !read,
    show: () => setOpen(true),
    dialog: open ? createPortal(<WhatsNewPopupCard close={close} />, document.body) : null,
  };
};

export const WhatsNewButton = () => {
  const { unread, show, dialog } = useWhatsNewDialog();
  return (
    <>
      <span className="whats-new-button" data-unread={unread ? "" : undefined}>
        <HudIconButton icon="book" label={words.app.whatsNew} onClick={show} />
      </span>
      {dialog}
    </>
  );
};

export const WhatsNewNote = () => {
  const [shown, setShown] = useState(0);
  const note = frontierNotes[shown]!;
  return (
    <div className="whats-new-note" data-note={note.date}>
      <span className="whats-new-note__browse">
        <span data-browse="older">
          <NoteArrow
            icon="arrow-left"
            label={words.news.olderUpdate}
            to={shown < frontierNotes.length - 1 ? shown + 1 : null}
            onBrowse={setShown}
          />
        </span>
        <b className="standing-popup__note" data-note-title>
          {words.news.newest(note.title, formatContentDay(note.date))}
        </b>
        <span data-browse="next">
          <NoteArrow
            icon="arrow-right"
            label={words.news.nextUpdate}
            to={shown > 0 ? shown - 1 : null}
            onBrowse={setShown}
          />
        </span>
      </span>
      <NoteChanges changes={frontierChanges(note)} />
    </div>
  );
};

const NoteArrow = ({
  icon,
  label,
  to,
  onBrowse,
}: {
  icon: "arrow-left" | "arrow-right";
  label: string;
  to: number | null;
  onBrowse: (note: number) => void;
}) => (to === null ? null : <HudIconButton icon={icon} label={label} size="sm" onClick={() => onBrowse(to)} />);

const NoteChanges = ({ changes }: { changes: readonly PatchChange[] }) => (
  <ul className="standing-popup__changes">
    {changes.map((change, index) => (
      <li key={`${index}-${change.title}`}>
        <Icon name={change.icon} size={36} />
        <span>
          <b className="standing-popup__note">{change.title}</b> {change.line}{" "}
          {change.from !== undefined && change.to !== undefined && <ChangeMove from={change.from} to={change.to} />}
        </span>
      </li>
    ))}
  </ul>
);

const ChangeMove = ({ from, to }: { from: string; to: string }) => (
  <span className="standing-popup__move" data-change-move>
    <s className="text-hud-muted">{from}</s>
    <Icon name="arrow-right" size={16} />
    <b className="standing-popup__note">{to}</b>
  </span>
);

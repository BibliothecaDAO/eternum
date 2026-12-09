import { formatContentDay, formatExact } from "@bibliothecadao/types";
import { useState } from "react";

import { frontierChanges, frontierNotes, hasReadNewestNote, markNewestNoteRead } from "@/shell/news/newest-note";
import type { PatchChange } from "@/shell/news/patch-note";
import { shopPackArt } from "@/ui/design-system/domain-icon-meaning";
import { Icon } from "@/ui/design-system/icon";
import { HudButton, HudIconButton } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";

import { PackContentChips } from "./shop/shop-offers";
import { StandingPopupCard } from "./standing-popup-card";
import { hasSeenSeasonThanks, markSeasonThanksSeen, type SeasonThanks, useSeasonThanks } from "./value/season-thanks";

type WhatsNewAsk = { thanks: SeasonThanks | null; close: () => void };

export const useWhatsNewPopup = (player: string | null, due: boolean): WhatsNewAsk | null => {
  const thanks = useSeasonThanks(player);
  const [read, setRead] = useState(hasReadNewestNote);
  const [thankedNow, setThankedNow] = useState<string | null>(null);
  const noteDue = !read;
  const thanksDue = thanks !== null && thanks.realmsId !== thankedNow && !hasSeenSeasonThanks(thanks.realmsId);
  if (!due || player === null || !(noteDue || thanksDue)) return null;
  return {
    thanks: thanksDue ? thanks : null,
    close: () => {
      markNewestNoteRead();
      setRead(true);
      if (thanks === null) return;
      markSeasonThanksSeen(thanks.realmsId);
      setThankedNow(thanks.realmsId);
    },
  };
};

export const WhatsNewPopupCard = ({ ask }: { ask: WhatsNewAsk }) => {
  const { thanks } = ask;
  return (
    <StandingPopupCard
      prompt="whats-new"
      title={thanks?.season ? words.news.seasonPlayers(thanks.season.players, thanks.season.name) : words.app.whatsNew}
      painting="brooding-plains"
      focus="center 40%"
      medal={thanks ? "reward" : "book"}
      close={ask.close}
      lines={
        <>
          {thanks && <SeasonThanksGift thanks={thanks} />}
          <WhatsNewNote />
        </>
      }
    />
  );
};

export const WhatsNewButton = () => {
  const [open, setOpen] = useState(false);
  const [read, setRead] = useState(hasReadNewestNote);
  const close = () => {
    markNewestNoteRead();
    setRead(true);
    setOpen(false);
  };
  return (
    <>
      <span className="whats-new-button" data-unread={read ? undefined : ""}>
        <HudIconButton icon="book" label={words.app.whatsNew} onClick={() => setOpen(true)} />
      </span>
      {open && <WhatsNewPopupCard ask={{ thanks: null, close }} />}
    </>
  );
};

const SeasonThanksGift = ({ thanks }: { thanks: SeasonThanks }) => (
  <section className="standing-popup__gift" data-season-thanks>
    <div className="standing-popup__gift-parts">
      <span className="standing-popup__gift-part">
        <Icon name="fragment" size={72} />
        <b className="standing-popup__note">{formatExact(thanks.fragments)}</b>
      </span>
      <Icon name="plus" size={24} />
      <span className="standing-popup__gift-part">
        <img src={shopPackArt(thanks.packId)} alt="" />
        <PackContentChips packId={thanks.packId} />
      </span>
    </div>
    <b className="standing-popup__note">{words.news.thanks(thanks.fragments, words.shop.packs[thanks.packId])}</b>
  </section>
);

export const WhatsNewNote = () => {
  const [shown, setShown] = useState(0);
  const note = frontierNotes[shown]!;
  return (
    <div className="whats-new-note" data-note={note.date}>
      <span className="whats-new-note__browse">
        <HudIconButton
          icon="arrow-left"
          label={words.news.olderUpdate}
          size="sm"
          disabled={shown === frontierNotes.length - 1}
          onClick={() => setShown(shown + 1)}
        />
        <b className="standing-popup__note" data-note-title>
          {words.news.newest(note.title, formatContentDay(note.date))}
        </b>
        <HudIconButton
          icon="arrow-right"
          label={words.news.newerUpdate}
          size="sm"
          disabled={shown === 0}
          onClick={() => setShown(shown - 1)}
        />
        {shown > 0 && (
          <HudButton kind="quiet" size="sm" aria-label={words.news.latestUpdate} onClick={() => setShown(0)}>
            {words.news.latest}
          </HudButton>
        )}
      </span>
      <NoteChanges changes={frontierChanges(note)} />
    </div>
  );
};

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

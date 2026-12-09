import { formatContentDay, formatExact } from "@bibliothecadao/types";
import { createPortal } from "react-dom";
import { useState } from "react";
import { SEASON_THANKED } from "@realms-world/identity";

import {
  frontierChanges,
  frontierNotes,
  markNewestNoteRead,
  NEWEST_NOTE_LINE,
  useNewestNoteRead,
} from "@/shell/news/newest-note";
import { useStandingPrompt } from "@/shell/standing-prompts";
import type { PatchChange } from "@/shell/news/patch-note";
import { shopPackArt } from "@/ui/design-system/domain-icon-meaning";
import { Icon } from "@/ui/design-system/icon";
import { HudButton, HudIconButton } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";

import { PackContentChips } from "./shop/shop-offers";
import { StandingPopupCard } from "./standing-popup-card";
import { type SeasonThanks, useSeasonThanks } from "./value/season-thanks";

type WhatsNewAsk = { thanks: SeasonThanks | null; close: () => void };

export const WhatsNewPopup = ({ player, clear }: { player: string | null; clear: boolean }) => {
  const thanks = useSeasonThanks(player);
  const lines = thanks ? [NEWEST_NOTE_LINE, SEASON_THANKED] : [NEWEST_NOTE_LINE];
  const prompt = useStandingPrompt("whats-new", clear && player !== null, lines);
  if (!prompt.open) return null;
  const gift = prompt.told.includes(SEASON_THANKED) ? thanks : null;
  return <WhatsNewPopupCard ask={{ thanks: gift, close: prompt.close }} />;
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
  const read = useNewestNoteRead();
  const close = () => {
    void markNewestNoteRead();
    setOpen(false);
  };
  return (
    <>
      <span className="whats-new-button" data-unread={read ? undefined : ""}>
        <HudIconButton icon="book" label={words.app.whatsNew} onClick={() => setOpen(true)} />
      </span>
      {open && createPortal(<WhatsNewPopupCard ask={{ thanks: null, close }} />, document.body)}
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

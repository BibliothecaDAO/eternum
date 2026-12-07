import { formatContentDay, formatExact } from "@bibliothecadao/types";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { WHATS_NEW_PATH } from "@/shell/news/news-route";
import { hasReadNewestNote, leadingFrontierChanges, markNewestNoteRead, newestNote } from "@/shell/news/newest-note";
import { shopPackArt } from "@/ui/design-system/domain-icon-meaning";
import { Icon } from "@/ui/design-system/icon";
import { HudButton } from "@/ui/design-system/kit/hud-elements";
import { NEWS_WORDS, SHOP_WORDS, WORDS } from "@/ui/design-system/kit/words";

import { PackContentChips } from "./shop/shop-offers";
import { StandingPopupCard } from "./standing-popup-card";
import { hasSeenSeasonThanks, markSeasonThanksSeen, type SeasonThanks, useSeasonThanks } from "./value/season-thanks";

type WhatsNewAsk = { thanks: SeasonThanks | null; close: () => void };

const changes = leadingFrontierChanges(newestNote);

export const useWhatsNewPopup = (player: string | null, due: boolean): WhatsNewAsk | null => {
  const thanks = useSeasonThanks(player);
  const [read, setRead] = useState(hasReadNewestNote);
  const [thankedNow, setThankedNow] = useState<string | null>(null);
  const noteDue = !read && changes.length > 0;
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
  const navigate = useNavigate();
  const { thanks } = ask;
  return (
    <StandingPopupCard
      prompt="whats-new"
      title={thanks?.season ? NEWS_WORDS.seasonPlayers(thanks.season.players, thanks.season.name) : WORDS.whatsNew}
      painting="brooding-plains"
      focus="center 40%"
      medal={thanks ? "reward" : "book"}
      notNow={ask.close}
      lines={
        <>
          {thanks && <SeasonThanksGift thanks={thanks} />}
          <span className="standing-popup__note">
            {NEWS_WORDS.newest(newestNote.title, formatContentDay(newestNote.date))}
          </span>
          <NoteChanges />
        </>
      }
      action={
        <HudButton
          kind="primary"
          icon="book"
          onClick={() => {
            ask.close();
            navigate(WHATS_NEW_PATH);
          }}
        >
          {NEWS_WORDS.readAll}
        </HudButton>
      }
    />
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
    <b className="standing-popup__note">{NEWS_WORDS.thanks(thanks.fragments, SHOP_WORDS.packs[thanks.packId])}</b>
  </section>
);

const NoteChanges = () => (
  <ul className="standing-popup__changes">
    {changes.map((change) => (
      <li key={change.title}>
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

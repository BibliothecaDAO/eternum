import { formatContentDay } from "@bibliothecadao/types";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { WHATS_NEW_PATH } from "@/shell/news/news-route";
import { hasReadNewestNote, leadingFrontierChanges, markNewestNoteRead, newestNote } from "@/shell/news/newest-note";
import { PatchMove } from "@/shell/news/patch-notes";
import { Icon } from "@/ui/design-system/icon";
import { HudButton } from "@/ui/design-system/kit/hud-elements";
import { NEWS_WORDS, WORDS } from "@/ui/design-system/kit/words";

import { StandingPopupCard } from "./standing-popup-card";

export type WhatsNewAsk = { close: () => void };

const changes = leadingFrontierChanges(newestNote);

export const useWhatsNewPopup = (due: boolean): WhatsNewAsk | null => {
  const [read, setRead] = useState(hasReadNewestNote);
  if (!due || read || changes.length === 0) return null;
  return {
    close: () => {
      markNewestNoteRead();
      setRead(true);
    },
  };
};

export const WhatsNewPopupCard = ({ ask }: { ask: WhatsNewAsk }) => {
  const navigate = useNavigate();
  return (
    <StandingPopupCard
      prompt="whats-new"
      title={WORDS.whatsNew}
      painting="brooding-plains"
      focus="center 40%"
      medal="book"
      notNow={ask.close}
      lines={
        <>
          <span className="standing-popup__note">
            {NEWS_WORDS.newest(newestNote.title, formatContentDay(newestNote.date))}
          </span>
          <ul className="standing-popup__changes">
            {changes.map((change) => (
              <li key={change.title}>
                <Icon name={change.icon} size={36} />
                <span>
                  <b className="standing-popup__note">{change.title}</b> {change.line}
                  {change.from !== undefined && change.to !== undefined && (
                    <PatchMove from={change.from} to={change.to} />
                  )}
                </span>
              </li>
            ))}
          </ul>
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

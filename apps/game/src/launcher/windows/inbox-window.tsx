import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import { frontierNotes, markNewestNoteRead, useNewestNoteRead } from "@/shell/news/newest-note";
import { WALLET_PATH } from "@/shell/profile/settings-route";
import { COMPUTER_BAR, COMPUTER_CORNER, frame, tabs } from "@/three/ui/ui-kit";
import { row } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { placeMeasures } from "../place-frame";
import { giftLines } from "./gift-lines";
import { markGiftsRead, unreadGifts, useInboxCount, useInboxGifts, useReadGifts } from "./inbox-gifts";
import { closeInbox, type InboxOpening, useInboxOpening } from "./inbox-open";
import { newsLines } from "./news-lines";
import type { SmallWindow } from "./small-window";
import { useSmallWindow } from "./window-slot";

const COMPUTER = { width: 430, most: 620, tabs: 230 } as const;
const PHONE = { most: 560, tabs: 240 } as const;
const AIR = 8;

export const InboxOverPlaces = () => {
  const opening = useInboxOpening();
  return opening && <InboxWindow {...opening} onClose={closeInbox} />;
};

export const InboxWindow = ({ tab: opensAt, isReading = false, onClose }: InboxOpening & { onClose: () => void }) => {
  const navigate = useNavigate();
  const [tab, setTab] = useState(opensAt);
  const [open, setOpen] = useState(isReading ? frontierNotes[0]!.date : null);
  const isRead = useNewestNoteRead();
  const [wasRead, setWasRead] = useState(isRead);
  const gifts = useInboxGifts();
  const read = useReadGifts();
  const [readBefore, setReadBefore] = useState(read);
  const [openGift, setOpenGift] = useState<string | null>(null);
  const isGiftUnread = gifts.isAllRead && read !== null && (read.isFirstLook || unreadGifts(gifts, read) > 0);
  const count = useInboxCount();
  useEffect(() => {
    if (tab !== "news" || isRead) return;
    setWasRead(false);
    void markNewestNoteRead();
  }, [tab, isRead]);
  useEffect(() => {
    if (tab !== "gifts" || !isGiftUnread) return;
    setReadBefore(read);
    markGiftsRead(gifts);
  }, [tab, isGiftUnread, read, gifts]);
  const linkWallet = () => {
    onClose();
    navigate(WALLET_PATH);
  };
  const badge = (waiting: number) => (waiting > 0 ? { word: String(waiting) } : undefined);
  useSmallWindow(
    hungWindow(onClose, {
      head: (phone) =>
        tabs({
          label: words.inbox.title,
          phone,
          choices: [
            { key: "gifts", label: words.inbox.received, badge: badge(count.gifts) },
            { key: "news", label: words.inbox.news, badge: badge(count.news) },
          ],
          chosen: tab,
          choose: setTab,
        }),
      body: () =>
        tab === "gifts"
          ? giftLines(gifts, {
              read: readBefore,
              open: openGift,
              toggle: (key) => setOpenGift((now) => (now === key ? null : key)),
              linkWallet,
            })
          : newsLines({
              open,
              toggle: (date) => setOpen((now) => (now === date ? null : date)),
              newDate: wasRead ? null : frontierNotes[0]!.date,
            }),
    }),
  );
  return null;
};

const hangsAt = (phone: boolean) => {
  const { side, top, headHeight } = placeMeasures(phone);
  return { side, top: top + (phone ? headHeight : COMPUTER_CORNER.side) + AIR };
};

const hungWindow = (
  close: () => void,
  { head, body }: { head: (phone: boolean) => ReturnType<typeof tabs>; body: () => ReturnType<typeof newsLines> },
): SmallWindow => ({
  close,
  hang: hangsAt,
  dialog: ({ width, height, phone }) => {
    const { side, top } = hangsAt(phone);
    const { foot } = placeMeasures(phone);
    const { most, tabs: across } = phone ? PHONE : COMPUTER;
    return frame({
      reading: true,
      title: { spoken: words.inbox.title },
      cue: [row([head(phone)], { width: across })],
      closing: phone ? { label: words.close, iconUrl: iconUrl("close"), close } : undefined,
      body: body(),
      width: phone ? width - side * 2 : COMPUTER.width,
      maxHeight: Math.min(most, height - top - foot - COMPUTER_BAR.height - AIR),
    });
  },
});

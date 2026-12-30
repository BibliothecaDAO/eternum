import { useIdentitySession } from "@/hooks/context/identity-session";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { icon, name as nameMark, panel, TONE, TYPE } from "@/three/ui/ui-kit";
import { row, text, type UiBox } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { channelBadge, chatAndFeed } from "@/ui/features/frontier/hud/hud-places";
import { useRealtimeChatSelector } from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { chatUnread } from "@/ui/features/social/realtime-chat/model/direct-unread";

import { aspectTint } from "../windows/chat-lines";
import { DOCKED_CHAT } from "../windows/chat-size";
import { type StripLine, useStripLine } from "./use-strip-line";

const ICON = 22;

interface ChatStripProps {
  zoneId: string;
  feedUnread?: number;
  sign: string;
  isOpen: boolean;
  press: () => void;
}

export const useChatStrip = ({
  zoneId,
  sign,
  isOpen,
  press: toggle,
  feedUnread,
}: ChatStripProps): ((width: number) => UiBox) => {
  const { status } = useIdentitySession();
  const signIn = useRequestSignIn();
  const line = useStripLine(zoneId, status);
  const unread = useRealtimeChatSelector(chatUnread);
  const open = {
    loading: undefined,
    anonymous: () => signIn(),
    "signed-in": toggle,
  }[status];
  const press = isOpen || feedUnread !== undefined ? toggle : open;
  return (width) =>
    chatStrip({ sign, isOpen, line, feedUnread, unread: status === "signed-in" ? unread : 0, press }, width);
};

interface StripView {
  sign: string;
  isOpen: boolean;
  line: StripLine;
  feedUnread?: number;
  unread: number;
  press?: () => void;
}

const chatStrip = (
  { sign, isOpen, line: { from, said }, unread, feedUnread, press }: StripView,
  width: number,
): UiBox =>
  panel({
    face: "button",
    label: words.chatWord,
    width,
    height: DOCKED_CHAT.strip,
    justify: "center",
    pad: [0, 12, 0, 12],
    press,
    badge: channelBadge(unread, feedUnread),
    disabled: press === undefined,
    folds: isOpen ? "down" : "up",
    attributes: { "data-chat-strip": "", "data-tip": "", "aria-expanded": String(isOpen) },
    body: [
      row(
        [
          icon(sign, ICON),
          (from || feedUnread !== undefined) &&
            text(feedUnread === undefined ? words.chatWord : chatAndFeed(), TYPE.strong, TONE.ink, {
              lines: 1,
              silent: true,
            }),
          from && nameMark({ name: `${from.name}:`, tint: aspectTint(from.aspect, "gold") }),
          text(said, TYPE.body, from ? TONE.ink : TONE.muted, {
            lines: from ? 1 : 2,
            shrink: true,
            grow: 1,
            writtenByPlayer: from !== undefined,
          }),
        ],
        { gap: 8, align: "center", grow: 1 },
      ),
    ],
  });

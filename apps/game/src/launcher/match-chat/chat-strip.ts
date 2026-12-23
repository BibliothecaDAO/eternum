import { useIdentitySession } from "@/hooks/context/identity-session";
import { useFramePart } from "@/hooks/use-frame-part";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { badge, icon, panel, TONE, TYPE } from "@/three/ui/ui-kit";
import { tintOf, APP_LOOK } from "@/three/ui/ui-look";
import { row, text, type UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { useRealtimeChatSelector } from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { chatUnread } from "@/ui/features/social/realtime-chat/model/direct-unread";

import { aspectTint } from "../windows/chat-lines";
import { type StripLine, useStripLine } from "./use-strip-line";

const HEIGHT = 40;
const ICON = 22;

interface ChatStripProps {
  zoneId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const ChatStrip = ({ zoneId, open, onOpenChange }: ChatStripProps) => {
  const { status } = useIdentitySession();
  const signIn = useRequestSignIn();
  const line = useStripLine(zoneId, status);
  const unread = useRealtimeChatSelector(chatUnread);
  const press = {
    loading: undefined,
    anonymous: () => signIn(),
    "signed-in": () => onOpenChange(!open),
  }[status];
  useFramePart("chatStrip", {
    build: ({ width }) => chatStrip({ line, unread: status === "signed-in" && !open ? unread : 0, open, press }, width),
  });
  return null;
};

interface StripView {
  line: StripLine;
  unread: number;
  open: boolean;
  press?: () => void;
}

const chatStrip = ({ line: { from, said }, unread, open, press }: StripView, width: number): UiBox =>
  panel({
    face: "panel",
    label: words.chatWord,
    width,
    height: HEIGHT,
    justify: "center",
    pad: [0, 14, 0, 14],
    press,
    disabled: press === undefined,
    attributes: { "aria-expanded": String(open), "data-chat-strip": "" },
    body: [
      row(
        [
          icon(iconUrl("chat"), ICON),
          from &&
            text(`${from.name}:`, TYPE.strong, tintOf(APP_LOOK, aspectTint(from.aspect, "gold")), {
              lines: 1,
              writtenByPlayer: true,
            }),
          text(said, TYPE.body, from ? TONE.ink : TONE.muted, {
            lines: 1,
            shrink: true,
            grow: 1,
            writtenByPlayer: from !== undefined,
          }),
          unread > 0 && badge({ word: String(unread), label: words.unreadChatMessages(unread) }),
        ],
        { gap: 8, align: "center" },
      ),
    ],
  });

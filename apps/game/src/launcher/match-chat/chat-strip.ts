import { iconUrl } from "@/ui/design-system/icon-meaning";
import { useIdentitySession } from "@/hooks/context/identity-session";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import type { UiLook } from "@/three/ui/ui-look";
import { icon, kitOf } from "@/three/ui/ui-kit";
import { row, text, type UiBox } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { useRealtimeChatSelector } from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { chatUnread } from "@/ui/features/social/realtime-chat/model/direct-unread";

import { aspectTint } from "../windows/chat-lines";
import { DOCKED_CHAT } from "../windows/chat-size";
import { type StripLine, useStripLine } from "./use-strip-line";

const ICON = 22;

interface ChatStripProps {
  zoneId: string;
  isOpen: boolean;
  press: () => void;
}

export const useChatStrip = ({
  zoneId,
  isOpen,
  press: toggle,
}: ChatStripProps): ((width: number, look: UiLook) => UiBox) => {
  const { status } = useIdentitySession();
  const signIn = useRequestSignIn();
  const line = useStripLine(zoneId, status);
  const unread = useRealtimeChatSelector(chatUnread);
  const open = {
    loading: undefined,
    anonymous: () => signIn(),
    "signed-in": toggle,
  }[status];
  const press = isOpen ? toggle : open;
  return (width, look) => chatStrip({ isOpen, line, unread: status === "signed-in" ? unread : 0, press }, width, look);
};

interface StripView {
  isOpen: boolean;
  line: StripLine;
  unread: number;
  press?: () => void;
}

const chatStrip = ({ isOpen, line: { from, said }, unread, press }: StripView, width: number, look: UiLook): UiBox => {
  const { name: nameMark, panel } = kitOf(look);
  const { tone: TONE, type: TYPE } = look;
  return panel({
    face: look.mode !== null ? "panel" : "button",
    chosen: isOpen,
    label: words.chatWord,
    width,
    height: DOCKED_CHAT.strip,
    justify: "center",
    pad: [0, 12, 0, 12],
    press,
    badge: unread > 0 ? { word: String(unread), label: words.unreadChatMessages(unread) } : undefined,
    disabled: press === undefined,
    folds: isOpen ? "down" : "up",
    attributes: { "data-chat-strip": "", "data-tip": "", "aria-expanded": String(isOpen) },
    body: [
      row(
        [
          icon(iconUrl("chat"), ICON),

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
};

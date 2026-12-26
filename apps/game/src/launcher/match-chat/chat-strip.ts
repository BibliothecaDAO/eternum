import { useIdentitySession } from "@/hooks/context/identity-session";
import { useFramePart } from "@/hooks/use-frame-part";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { icon, name as nameMark, panel, TONE, TYPE } from "@/three/ui/ui-kit";
import { row, text, type UiBox } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { useRealtimeChatSelector } from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { chatUnread } from "@/ui/features/social/realtime-chat/model/direct-unread";

import { aspectTint } from "../windows/chat-lines";
import { type StripLine, useStripLine } from "./use-strip-line";

const HEIGHT = 40;
const ICON = 22;

interface ChatStripProps {
  zoneId: string;
  sign: string;
  isOpen?: boolean;
  press: () => void;
}

export const useChatStrip = ({ zoneId, sign, isOpen, press: toggle }: ChatStripProps): ((width: number) => UiBox) => {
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
  return (width) => chatStrip({ sign, isOpen, line, unread: status === "signed-in" ? unread : 0, press }, width);
};

export const ChatStrip = (strip: ChatStripProps) => {
  const draw = useChatStrip(strip);
  useFramePart("chatStrip", { build: ({ width }) => draw(width) });
  return null;
};

interface StripView {
  sign: string;
  isOpen?: boolean;
  line: StripLine;
  unread: number;
  press?: () => void;
}

const chatStrip = ({ sign, isOpen, line: { from, said }, unread, press }: StripView, width: number): UiBox =>
  panel({
    face: "button",
    label: words.chatWord,
    width,
    height: HEIGHT,
    justify: "center",
    pad: [0, 12, 0, 12],
    press,
    badge: unread > 0 ? { word: String(unread), label: words.unreadChatMessages(unread) } : undefined,
    disabled: press === undefined,
    folds: isOpen === undefined ? undefined : isOpen ? "down" : "up",
    attributes: { "data-chat-strip": "", ...(isOpen !== undefined && { "aria-expanded": String(isOpen) }) },
    body: [
      row(
        [
          icon(sign, ICON),
          from && nameMark({ name: `${from.name}:`, tint: aspectTint(from.aspect, "gold") }),
          text(said, TYPE.body, from ? TONE.ink : TONE.muted, {
            lines: 1,
            shrink: true,
            grow: 1,
            writtenByPlayer: from !== undefined,
          }),
        ],
        { gap: 8, align: "center", grow: 1 },
      ),
    ],
  });

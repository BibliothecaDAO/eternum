import { useIdentitySession } from "@/hooks/context/identity-session";
import { useFramePart } from "@/hooks/use-frame-part";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { cornerBadge, icon, name as nameMark, panel, TONE, TYPE } from "@/three/ui/ui-kit";
import { row, stack, text, type UiBox } from "@/three/ui/ui-node";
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
  open: () => void;
}

export const useChatStrip = ({ zoneId, open }: ChatStripProps): ((width: number) => UiBox) => {
  const { status } = useIdentitySession();
  const signIn = useRequestSignIn();
  const line = useStripLine(zoneId, status);
  const unread = useRealtimeChatSelector(chatUnread);
  const press = {
    loading: undefined,
    anonymous: () => signIn(),
    "signed-in": open,
  }[status];
  return (width) => chatStrip({ line, unread: status === "signed-in" ? unread : 0, press }, width);
};

export const ChatStrip = (strip: ChatStripProps) => {
  const draw = useChatStrip(strip);
  useFramePart("chatStrip", { build: ({ width }) => draw(width) });
  return null;
};

interface StripView {
  line: StripLine;
  unread: number;
  press?: () => void;
}

const chatStrip = ({ line: { from, said }, unread, press }: StripView, width: number): UiBox =>
  stack(
    [
      panel({
        face: "button",
        label: words.chatWord,
        width,
        height: HEIGHT,
        pad: [0, 20, 0, 20],
        press,
        disabled: press === undefined,
        attributes: { "data-chat-strip": "" },
        body: [
          row(
            [
              icon(iconUrl("chat"), ICON),
              from && nameMark({ name: `${from.name}:`, tint: aspectTint(from.aspect, "gold") }),
              text(said, TYPE.body, from ? TONE.ink : TONE.muted, {
                lines: 1,
                shrink: true,
                grow: 1,
                writtenByPlayer: from !== undefined,
              }),
            ],
            { gap: 8, align: "center", height: HEIGHT },
          ),
        ],
      }),
      unread > 0 && cornerBadge({ word: String(unread), label: words.unreadChatMessages(unread) }, { right: width }),
    ],
    { width, height: HEIGHT },
  );

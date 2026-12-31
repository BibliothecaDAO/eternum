import { iconUrl } from "@/ui/design-system/icon-meaning";
import { windowKit } from "@/three/game-ui/window-kit";
import { text, type UiChildren } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { useConversations } from "@/ui/features/social/realtime-chat/hooks/use-conversations";
import { useRealtimeChatActions } from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { MESSAGES_TAB } from "@/ui/features/social/realtime-chat/hooks/use-shown-place";
import type { ChatRoom } from "@/ui/features/social/realtime-chat/model/chat-rooms";
import { whenSent } from "@/ui/features/social/realtime-chat/model/message-grouping";

import { rankedPortrait, ROW_FACE } from "../ranked-portrait";
import { chatLine, ChatPlace, useChatTabs } from "./chat-frame";
import { playerName } from "./chat-lines";
import { useChatPlayers } from "./use-chat-players";

export const MessagesWindow = ({ rooms, onClose }: { rooms: readonly ChatRoom[]; onClose: () => void }) => {
  const actions = useRealtimeChatActions();
  const playerOf = useChatPlayers();
  const { conversations, muted, known } = useConversations();
  const tabs = useChatTabs(rooms, MESSAGES_TAB);

  const personOf = (id: string, phone: boolean) => {
    const player = playerOf(id);
    return {
      key: id,
      lead: [
        rankedPortrait(
          { portraitUrl: player.portraitUrl, own: false, rank: player.gloryRank },
          ROW_FACE[phone ? "phone" : "desktop"],
        ),
      ],
      title: playerName(player),
    };
  };
  const unmute = (id: string) =>
    actions.unblockPlayer(id).catch((error: unknown) => toast.failed(error, words.chat.unmuteFailed));

  const isEmpty = known && conversations.length === 0 && muted.length === 0;

  const list = (phone: boolean): UiChildren => {
    if (!known) return [chatLine(words.chat.loading)];
    if (isEmpty) return [windowKit().emptyState(iconUrl("chat"), words.chat.noMessages)];
    return [
      ...conversations.map(({ other, last, unreadCount }) =>
        windowKit().listRow({
          ...personOf(other, phone),
          detail: text(last.content, windowKit().look.type.label, windowKit().look.tone.muted, {
            lines: 1,
            writtenByPlayer: true,
          }),
          end: [
            unreadCount > 0
              ? windowKit().badge({ word: String(unreadCount), label: words.unreadChatMessages(unreadCount) })
              : text(whenSent(last.createdAt), windowKit().look.type.label, windowKit().look.tone.muted),
          ],
          press: () => actions.openConversation(other),
        }),
      ),
      muted.length > 0 &&
        text(words.chat.muted, windowKit().look.type.label, windowKit().look.tone.muted, { element: { tag: "h2" } }),
      ...muted.map((id) =>
        windowKit().listRow({
          ...personOf(id, phone),
          controls: [windowKit().button(words.chat.unmute, () => unmute(id), { size: "small" })],
        }),
      ),
    ];
  };

  return (
    <ChatPlace
      content={{
        title: words.chat.chat,
        name: words.chat.messages,
        close: onClose,
        tabs,
        list,
        isEmpty,
        foot: () => [],
      }}
    />
  );
};

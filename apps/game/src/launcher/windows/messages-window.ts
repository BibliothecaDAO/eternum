import { badge, button, emptyState, listRow, portrait, TONE, TYPE } from "@/three/ui/ui-kit";
import { text, type UiChildren } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { useChatPeople } from "@/ui/features/social/realtime-chat/hooks/use-chat-people";
import { useConversations } from "@/ui/features/social/realtime-chat/hooks/use-conversations";
import {
  useRealtimeChatActions,
  useRealtimeChatSelector,
} from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { MESSAGES_TAB } from "@/ui/features/social/realtime-chat/hooks/use-shown-place";
import type { ChatRoom } from "@/ui/features/social/realtime-chat/model/chat-rooms";
import { whenSent } from "@/ui/features/social/realtime-chat/model/message-grouping";

import { chatLine, chatWindow, useChatTabs } from "./chat-frame";
import { useSmallWindow } from "./window-slot";

const FACE = 40;

export const MessagesWindow = ({ rooms, onClose }: { rooms: readonly ChatRoom[]; onClose: () => void }) => {
  const actions = useRealtimeChatActions();
  const online = useRealtimeChatSelector((state) => state.onlinePlayers);
  const people = useChatPeople();
  const { conversations, muted, known } = useConversations();
  const tabs = useChatTabs(rooms, MESSAGES_TAB);

  const personOf = (id: string) => ({
    key: id,
    lead: [portrait(people.portraitOf(id), false, FACE)],
    title: people.nameOf(id, online[id]?.displayName),
  });
  const unmute = (id: string) =>
    actions.unblockPlayer(id).catch((error: unknown) => toast.failed(error, words.chat.unmuteFailed));

  const list = (): UiChildren => {
    if (!known) return [chatLine(words.chat.loading)];
    if (conversations.length === 0 && muted.length === 0) return [emptyState(iconUrl("chat"), words.chat.noMessages)];
    return [
      ...conversations.map(({ other, last, unreadCount }) =>
        listRow({
          ...personOf(other),
          detail: last.content,
          end: [
            unreadCount > 0
              ? badge({ word: String(unreadCount), label: `${unreadCount} ${words.chat.unread}` })
              : text(whenSent(last.createdAt), TYPE.label, TONE.muted),
          ],
          press: () => actions.openConversation(other),
        }),
      ),
      muted.length > 0 && text(words.chat.mutedPlayers, TYPE.label, TONE.muted, { element: { tag: "h2" } }),
      ...muted.map((id) =>
        listRow({
          ...personOf(id),
          controls: [button(words.chat.unmute, () => unmute(id), { size: "small" })],
        }),
      ),
    ];
  };

  useSmallWindow(
    chatWindow({
      title: words.chat.chat,
      name: words.chat.messages,
      close: onClose,
      head: tabs,
      list: list(),
      foot: () => [],
    }),
  );
  return null;
};

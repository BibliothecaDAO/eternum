import { act } from "react";

import { GLOBAL_CHAT_CHANNEL_ID } from "@bibliothecadao/types";
import { ChatWindow } from "@/launcher/windows/chat-window";
import { words } from "@/ui/design-system/kit/words";
import { GLOBAL_ROOM } from "@/ui/features/social/realtime-chat/model/chat-rooms";
import { useRealtimeChatStore } from "@/ui/features/social/realtime-chat/model/store";

import { type listed, ME, type openChatServer } from "./chat-server";
import { openWindowInTestPage } from "./small-window";

export const chatActions = () => useRealtimeChatStore.getState().actions;

export const readChat = (scope: () => ParentNode | null) => {
  const all = <E extends Element = HTMLElement>(selector: string) => [
    ...(scope()?.querySelectorAll<E & Element>(selector) ?? []),
  ];
  const message = (id: string) => all(`li[data-message-id="${id}"]`)[0]!;
  return {
    tabs: () => all('[role="tab"]').map((tab) => tab.textContent),
    lineIds: () => all("li[data-message-id]").map((line) => line.getAttribute("data-message-id")),
    message,
    openMessage: (id: string) =>
      act(async () =>
        [...message(id).querySelectorAll("button")]
          .findLast(({ textContent, ariaLabel }) => !ariaLabel && textContent && textContent !== words.chat.reply)!
          .click(),
      ),
    chip: (id: string) => message(id).querySelector<HTMLButtonElement>("[data-place-key]")!,
  };
};

export const startChat = async (
  server: ReturnType<typeof openChatServer>,
  ...threads: ReturnType<typeof listed>[]
): Promise<void> => {
  await act(async () => {
    chatActions().resetClient();
    chatActions().initializeClient({ baseUrl: window.location.origin, rooms: [GLOBAL_CHAT_CHANNEL_ID], playerId: ME });
  });
  await server.connect(...threads);
};

export const openChatWindow = async (
  server: ReturnType<typeof openChatServer>,
  ...threads: ReturnType<typeof listed>[]
) => {
  const page = await openWindowInTestPage(<ChatWindow rooms={[GLOBAL_ROOM]} onClose={() => {}} />);
  await startChat(server, ...threads);
  await act(async () => chatActions().setShellOpen(true));
  return { ...page, ...readChat(page.dialog) };
};

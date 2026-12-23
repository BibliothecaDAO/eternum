import { GLOBAL_CHAT_CHANNEL_ID, type WorldChatMessage } from "@bibliothecadao/types";

import { LAB_SESSION } from "@/shell/lab/app-lab-fixtures";
import type { LabScenario } from "@/testing/frontier/facts";
import { replyMetadata } from "@/ui/features/social/realtime-chat/model/reply";

import { farPlaceScenario } from "./far-place-scenario";

const LONGEST_NAMED = { playerId: "0x3a1", displayName: "Wilhelmina Northmark" };
const ASKER = { playerId: "0x3a2", displayName: "Dagny" };
const ANSWERER = { playerId: "0x3a3", displayName: "Corwin" };

const said = (
  id: string,
  sender: WorldChatMessage["sender"],
  content: string,
  metadata?: WorldChatMessage["metadata"],
): WorldChatMessage => ({
  id,
  sender,
  content,
  metadata,
  zoneId: GLOBAL_CHAT_CHANNEL_ID,
  createdAt: new Date().toISOString(),
});

export const matchChatScenario = (): LabScenario => {
  const game = farPlaceScenario();
  const question = `@${LAB_SESSION.user.name} can you hold the pass until then?`;
  const messages = [
    ...game.chat!(GLOBAL_CHAT_CHANNEL_ID),
    said(
      "match-chat-long",
      LONGEST_NAMED,
      "our second army reaches the river at dusk, wait for it before you open the camp",
    ),
    said("match-chat-mention", ASKER, question),
    said(
      "match-chat-reply",
      ANSWERER,
      "I can send 1,200 knights",
      replyMetadata({ id: "match-chat-mention", playerId: ASKER.playerId, content: question }),
    ),
  ];
  return { ...game, chat: (zoneId) => (zoneId === GLOBAL_CHAT_CHANNEL_ID ? messages : []) };
};

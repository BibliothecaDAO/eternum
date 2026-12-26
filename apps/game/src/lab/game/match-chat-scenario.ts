import { aspectChatRoom, type WorldChatMessage } from "@bibliothecadao/types";

import { LAB_SESSION } from "@/shell/lab/app-lab-fixtures";
import { LAB_GAME, type LabScenario } from "@/testing/frontier/facts";
import { replyMetadata } from "@/ui/features/social/realtime-chat/model/reply";

import { farPlaceScenario } from "./far-place-scenario";

const LONGEST_NAMED = { playerId: "0x3a1", displayName: "Wilhelmina Northmark" };
const ASKER = { playerId: "0x3a2", displayName: "Dagny" };
const ANSWERER = { playerId: "0x3a3", displayName: "Corwin" };
const HOME = 7;

const said = (
  id: string,
  sender: WorldChatMessage["sender"],
  content: string,
  metadata?: WorldChatMessage["metadata"],
): Omit<WorldChatMessage, "zoneId"> => ({
  id,
  sender,
  content,
  metadata,
  createdAt: new Date().toISOString(),
});

export const matchChatScenario = (): LabScenario => {
  const game = farPlaceScenario();
  const { aspect } = game.store.require("HomeAspect", { game_id: LAB_GAME.gameId, home: HOME });
  const team = aspectChatRoom(LAB_GAME.chainId, LAB_GAME.gameId, aspect);
  const question = `@${LAB_SESSION.user.name} can you hold the pass until then?`;
  const messages = [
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
  ].map((message) => ({ ...message, zoneId: team }));
  return { ...game, chat: (zoneId) => (zoneId === team ? messages : game.chat!(zoneId)) };
};

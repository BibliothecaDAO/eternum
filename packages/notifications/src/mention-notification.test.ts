import { expect, it } from "vitest";
import { sharedWords } from "@bibliothecadao/types";

import { buildMentionNotification } from "./mention-notification";

const input = {
  messageId: "11111111-1111-4111-8111-111111111111",
  recipientOwner: "0x2",
  senderDisplayName: "Lady Ada",
  place: { kind: "global" },
  createdAt: 1_000,
};

it("names who mentioned the player and where, never the message, opening the app's chat", () => {
  expect(buildMentionNotification(input, 1_100)).toEqual({
    version: 1,
    id: `mention:${input.messageId}`,
    tag: "mention:global",
    owner: "0x2",
    title: sharedWords.alerts.pushes.mention("Lady Ada").title,
    body: sharedWords.alerts.pushes.mention("Lady Ada").line,
    target: "/chat",
    createdAt: 1_000,
    expiresAt: 3_601_000,
    kind: "mention",
  });
});

it("opens a Blitz lobby's mention in that lobby, one alert per lobby", () => {
  const lobby = buildMentionNotification({ ...input, place: { kind: "lobby", slot: "blitz-1630" } }, 1_100);
  expect(lobby).toMatchObject({
    tag: "mention:lobby:blitz-1630",
    target: "/blitz/slot-blitz-1630",
  });
});

it("names an unnamed sender plainly, and takes no message text, no other place and no invalid owner", () => {
  expect(buildMentionNotification({ ...input, senderDisplayName: undefined }, 1_100).title).toBe(
    sharedWords.alerts.pushes.mention(undefined).title,
  );
  expect(() => buildMentionNotification({ ...input, content: "secret" }, 1_100)).toThrow();
  expect(() => buildMentionNotification({ ...input, place: { kind: "game" } }, 1_100)).toThrow();
  expect(() => buildMentionNotification({ ...input, recipientOwner: "player-two" }, 1_100)).toThrow();
});

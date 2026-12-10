import { gamePath, parseNotificationPayload, type LocalNotificationPayload } from "./delivery";
import { pushGameName, type PushGame } from "./game-name";
import { kindTag } from "./notification-kinds";
import { sharedWords } from "@bibliothecadao/types";

/**
 * The armies a player left spent are all rested again: one alert each time, once the last of them is full, so a
 * player who stops playing gets no more. It lives while it is true, until the armies' day ends (`until`), and a newer
 * one in the same game replaces it on the phone.
 */
export function buildArmyRestedNotification(input: {
  chainId: string;
  gameId: number;
  /** When the last of the armies was full. */
  fullAt: number;
  /** When the armies' day ends: an army of an earlier day is no army any more. */
  until: number;
  armies: number;
  owner: string;
  game: PushGame | undefined;
  now: number;
}): LocalNotificationPayload | null {
  if (input.until <= input.now) return null;
  const target = gamePath({ chainId: input.chainId, gameId: input.gameId });
  const copy = sharedWords.alerts.pushes.armyRested(input.armies);
  return parseNotificationPayload(
    {
      version: 1,
      kind: "army-rested",
      id: `rested:v3:${input.chainId}:${input.gameId}:${input.owner}:${input.fullAt}`,
      owner: input.owner,
      title: copy.title,
      body: `${pushGameName(input.game)}: ${copy.line}`,
      tag: kindTag("army-rested", target),
      target,
      createdAt: input.fullAt,
      expiresAt: input.until,
    },
    input.now,
  );
}

import { gamePath, parseNotificationPayload, type LocalNotificationPayload } from "./delivery";
import { kindTag } from "./notification-kinds";
import { sharedWords } from "@bibliothecadao/types";

interface DeepPlace {
  chainId: string;
  gameId: number;
  col: number;
  row: number;
  day: number;
  owner: string;
  now: number;
  until: number;
}

export function buildSiteVulnerableNotification(
  input: DeepPlace & { kind: number; siteName: string },
): LocalNotificationPayload | null {
  const copy = sharedWords.alerts.pushes.siteVulnerable(input.siteName);
  return deepAlert(input, `site:v1:${input.chainId}:${input.gameId}:${input.owner}:${input.kind}:${input.day}`, {
    title: copy.title,
    body: copy.line,
  });
}

function deepAlert(
  place: DeepPlace,
  id: string,
  copy: { title: string; body: string },
): LocalNotificationPayload | null {
  if (place.until <= place.now) return null;
  const target = `${gamePath(place, "map")}?col=${place.col}&row=${place.row}`;
  return parseNotificationPayload(
    {
      version: 1,
      kind: "site-vulnerable",
      id,
      owner: place.owner,
      ...copy,
      tag: kindTag("site-vulnerable", target),
      target,
      createdAt: place.now,
      expiresAt: place.until,
    },
    place.now,
  );
}

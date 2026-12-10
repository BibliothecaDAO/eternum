import { sharedWords } from "@bibliothecadao/types";
import { gamePath, parseNotificationPayload, type LocalNotificationPayload } from "./delivery";
import { pushGameName, type PushGame } from "./game-name";
import { kindTag, lifetimeOf, type NotificationKind } from "./notification-kinds";

export type DeepAttackKind = Extract<
  NotificationKind,
  "guard-attacked" | "guard-fell" | "aspect-site-attacked" | "site-lost"
>;

export interface DeepAttackAlert {
  kind: DeepAttackKind;
  chainId: string;
  gameId: number;
  owner: string;
  siteId: string;
  siteName: string;
  col: number;
  row: number;
  wave: number;
  attacks: number;
  takerAspect: string | null;
  game: PushGame | undefined;
  at: number;
  now: number;
}

export function buildDeepAttackNotification(alert: DeepAttackAlert): LocalNotificationPayload | null {
  const expiresAt = alert.at + lifetimeOf(alert.kind);
  if (expiresAt <= alert.now) return null;
  const target = `${gamePath(alert, "map")}?col=${alert.col}&row=${alert.row}`;
  const copy = deepAttackCopy(alert);
  return parseNotificationPayload(
    {
      version: 1,
      kind: alert.kind,
      id: `deep:v1:${alert.kind}:${alert.chainId}:${alert.gameId}:${alert.siteId}:${alert.owner}:${alert.wave}:${alert.attacks}`,
      owner: alert.owner,
      title: copy.title,
      body: `${pushGameName(alert.game)}: ${copy.line}`,
      tag: kindTag(alert.kind, target),
      target,
      createdAt: alert.at,
      expiresAt,
    },
    alert.now,
  );
}

const deepAttackCopy = (alert: DeepAttackAlert): { title: string; line: string } => {
  const pushes = sharedWords.alerts.pushes;
  switch (alert.kind) {
    case "guard-attacked":
      return pushes.guardAttacked(alert.siteName, alert.attacks);
    case "guard-fell":
      return pushes.guardFell(alert.siteName);
    case "aspect-site-attacked":
      return pushes.aspectSiteAttacked(alert.siteName);
    case "site-lost":
      if (alert.takerAspect === null) throw new Error("A lost site names the Aspect that took it");
      return pushes.siteLost(alert.siteName, alert.takerAspect);
  }
};

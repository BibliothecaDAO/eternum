import { sharedWords } from "@bibliothecadao/types";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export type NotificationKind = keyof typeof sharedWords.alerts.settings;
export type NotificationGroup = keyof typeof sharedWords.alerts.groups;
export type StoryGameMode = "blitz" | "eternum" | "frontier" | null;

interface KindRule {
  group: NotificationGroup;
  on: boolean;
  lifetimeMs: number;
  mergeMs?: number;
  dailyCap?: number;
  modes?: readonly StoryGameMode[];
}

export const NOTIFICATION_CATALOG = {
  "guard-attacked": { group: "attacks", on: true, lifetimeMs: HOUR, mergeMs: 30 * MINUTE },
  "guard-fell": { group: "attacks", on: true, lifetimeMs: HOUR },
  "aspect-site-attacked": { group: "attacks", on: true, lifetimeMs: HOUR, mergeMs: 30 * MINUTE, dailyCap: 4 },
  "site-lost": { group: "attacks", on: true, lifetimeMs: HOUR },
  "day-open": { group: "day", on: true, lifetimeMs: 48 * HOUR },
  "army-rested": { group: "day", on: true, lifetimeMs: 48 * HOUR },
  "site-vulnerable": { group: "day", on: true, lifetimeMs: 48 * HOUR },
  deliveries: { group: "day", on: false, lifetimeMs: HOUR, modes: ["blitz", "eternum"] },
  "season-results": { group: "rewards", on: true, lifetimeMs: 24 * HOUR, modes: ["blitz", "eternum"] },
  "direct-message": { group: "chat", on: true, lifetimeMs: HOUR },
  mention: { group: "chat", on: true, lifetimeMs: HOUR },
} as const satisfies Record<NotificationKind, KindRule>;

export const NOTIFICATION_KINDS = Object.keys(NOTIFICATION_CATALOG) as NotificationKind[];

export const DAILY_ALERT_CAP = 8;

export const NOTICE_LIFETIME_MS = 2 * MINUTE;

export const WALLET_RECOVERY_KIND = "wallet-recovery";
export const WALLET_RECOVERY_NOTICE_MS = 7 * 24 * HOUR;

export type AlertKind = NotificationKind | typeof WALLET_RECOVERY_KIND;

export const isPlayersChoice = (kind: AlertKind | undefined): kind is NotificationKind =>
  kind !== undefined && kind !== WALLET_RECOVERY_KIND;

const rule = (kind: NotificationKind): KindRule => NOTIFICATION_CATALOG[kind];

export const listedKinds = (): NotificationKind[] =>
  NOTIFICATION_KINDS.filter((kind) => rule(kind).modes?.includes("frontier") ?? true);

export const pushedInMode = (kind: NotificationKind, mode: StoryGameMode): boolean =>
  rule(kind).modes?.includes(mode) ?? true;

export const countsTowardDailyCap = (kind: NotificationKind): boolean => rule(kind).group !== "chat";

export const lifetimeOf = (kind: AlertKind | undefined): number => {
  if (kind === undefined) return NOTICE_LIFETIME_MS;
  return kind === WALLET_RECOVERY_KIND ? WALLET_RECOVERY_NOTICE_MS : rule(kind).lifetimeMs;
};

export const mergeWindowOf = (kind: NotificationKind): number | undefined => rule(kind).mergeMs;
export const dailyCapOf = (kind: NotificationKind): number | undefined => rule(kind).dailyCap;
export const groupOf = (kind: NotificationKind): NotificationGroup => rule(kind).group;
export const isOnByDefault = (kind: NotificationKind): boolean => rule(kind).on;

export const kindTag = (kind: NotificationKind, target: string): string => `${kind}:${target}`;

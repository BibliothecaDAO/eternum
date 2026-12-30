import { message } from "@bibliothecadao/types";
/** The services the app reads; a failure names the one that did not answer. */
export type Service =
  | "directory"
  | "season"
  | "results"
  | "world"
  | "notifications"
  | "devices"
  | "identity"
  | "chat"
  | "ledger"
  | "market"
  | "purchases"
  | "gifts"
  | "friends";

/** One line per service, in the glossary's shape ("Season did not answer."). */
const FAILURE_LINES: Record<Service, string> = {
  get directory() {
    return message("unavailable.directory");
  },
  get season() {
    return message("kit.SEASON_ERROR");
  },
  get results() {
    return message("unavailable.results");
  },
  /** Entering a match: the shard, its world or its scene did not open. */
  get world() {
    return message("unavailable.world");
  },
  get notifications() {
    return message("unavailable.notifications");
  },
  get devices() {
    return message("unavailable.devices");
  },
  get identity() {
    return message("unavailable.identity");
  },
  get chat() {
    return message("kit.CHAT.unavailableLine");
  },
  /** The value ledger, or a ledger on another chain than this build's (the console names which). */
  get ledger() {
    return message("unavailable.ledger");
  },
  get market() {
    return message("unavailable.market");
  },
  get purchases() {
    return message("unavailable.purchases");
  },
  get gifts() {
    return message("unavailable.gifts");
  },
  get friends() {
    return message("unavailable.friends");
  },
};

/** A service's one line, for a surface that draws the failure in its own place (the doorway's plate). */
export const failureLine = (service: Service): string => FAILURE_LINES[service];

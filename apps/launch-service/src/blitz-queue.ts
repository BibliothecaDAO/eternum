import { PlayerRequestError } from "@realms-world/value-ledger/player-request";
import { blitzGameName } from "../../../packages/types/src/constants/seasons";
import type { BlitzWindow, D1BlitzStore, QueueRow, StoredMatch } from "./blitz-store";
import {
  MATCHMAKING,
  devWindowNow,
  matchPass,
  matchStartsAt,
  nextDevOpening,
  waitingGroups,
  type MatchPass,
} from "./matchmaking";
import { blitzMatchRequest } from "./schemas";
import type { LaunchEnv } from "./env";
import type { LaunchServiceStore } from "./store";

export interface BlitzQueueAnswer {
  window: { open: boolean; opensAt: string | null; closesAt: string | null };
  place: null | { joinedAt: string; found: number; noMatch: boolean };
  match: null | { chainId: string; gameId: number | null; startsAt: string };
}

interface BlitzQueueDependencies {
  environment: LaunchEnv["ENVIRONMENT"];
  blitz: D1BlitzStore;
  launches: LaunchServiceStore;
  chainId(): Promise<string | null>;
  testAccounts(chainId: string): Promise<string[]>;
  ratingOf(chainId: string, account: string): Promise<number>;
  matchLengthMs: number;
  wakeMatcher(at: number): Promise<void>;
  armRegistrar(at: number): Promise<void>;
}

const iso = (time: number) => new Date(time).toISOString();

export class BlitzQueue {
  constructor(private readonly dependencies: BlitzQueueDependencies) {}

  async answer(account: string, now: number): Promise<BlitzQueueAnswer> {
    const chainId = await this.officialChain();
    const [window, place, match] = await Promise.all([
      this.dependencies.blitz.window(),
      this.dependencies.blitz.place(chainId, account),
      this.dependencies.blitz.currentMatch(account, now),
    ]);
    return {
      window: this.windowAnswer(window, now),
      place: place && (await this.placeAnswer(chainId, place, now)),
      match: match && (await this.matchAnswer(match)),
    };
  }

  async join(account: string, now: number): Promise<BlitzQueueAnswer> {
    await this.enqueue(await this.openQueue(now), account, now);
    await this.dependencies.wakeMatcher(now);
    return this.answer(account, now);
  }

  async queueTestAccounts(now: number): Promise<void> {
    if (this.dependencies.environment !== "staging") throw new PlayerRequestError(404, "dev_only");
    const chainId = await this.openQueue(now);
    for (const account of await this.dependencies.testAccounts(chainId)) await this.enqueue(chainId, account, now);
    await this.dependencies.wakeMatcher(now);
  }

  async leave(account: string, now: number): Promise<BlitzQueueAnswer> {
    if (await this.dependencies.blitz.currentMatch(account, now)) throw new PlayerRequestError(409, "matched");
    await this.dependencies.blitz.leave(await this.officialChain(), account);
    return this.answer(account, now);
  }

  async openWindow(closesAt: number, now: number): Promise<void> {
    if (closesAt <= now) throw new PlayerRequestError(400, "closes_in_the_past");
    await this.dependencies.blitz.openWindow(closesAt, now);
    await this.dependencies.wakeMatcher(closesAt);
  }

  async closeWindow(now: number): Promise<void> {
    await this.dependencies.blitz.closeWindowAt(now);
    await this.dependencies.wakeMatcher(now);
  }

  async openDevWindow(now: number): Promise<void> {
    const today = this.dependencies.environment === "staging" ? devWindowNow(now) : null;
    if (!today) return;
    await this.dependencies.blitz.openWindowOnce(today.opensAt, today.closesAt, now);
    await this.dependencies.wakeMatcher(today.closesAt);
  }

  async runPass(now: number): Promise<number | null> {
    const chainId = await this.dependencies.chainId();
    if (!chainId) return null;
    const window = await this.dependencies.blitz.window();
    const closing = window !== null && !window.closed && now >= window.closesAt;
    const pass = matchPass(await this.dependencies.blitz.waiting(chainId), now, closing);
    await this.recordMatches(chainId, pass.matches, now);
    await this.dependencies.blitz.markNoMatch(chainId, pass.noMatch);
    if (closing) await this.dependencies.blitz.markWindowClosed();
    await this.scheduleLaunches(now);
    return nextPassAt(pass, closing ? null : window, now);
  }

  private async openQueue(now: number): Promise<string> {
    const chainId = await this.officialChain();
    if (!isOpen(await this.dependencies.blitz.window(), now)) throw new PlayerRequestError(409, "window_closed");
    return chainId;
  }

  private async enqueue(chainId: string, account: string, now: number) {
    if (await this.dependencies.blitz.currentMatch(account, now)) throw new PlayerRequestError(409, "in_match");
    const rating = await this.dependencies.ratingOf(chainId, account);
    await this.dependencies.blitz.join(chainId, { account, joinedAt: now, rating });
  }

  private async recordMatches(chainId: string, matches: MatchPass["matches"], now: number) {
    const startsAt = matchStartsAt(now);
    for (const [index, players] of matches.entries()) {
      await this.dependencies.blitz.recordMatch({
        chainId,
        gameName: blitzGameName(startsAt / 1_000, index + 1),
        startsAt,
        endsAt: startsAt + this.dependencies.matchLengthMs,
        players,
      });
    }
  }

  private async scheduleLaunches(now: number) {
    const unstarted = (await this.dependencies.blitz.liveMatches(now)).filter((match) => match.startsAt > now);
    const runs = await Promise.all(
      unstarted.map(async (match) =>
        this.dependencies.launches.schedule(
          blitzMatchRequest(match.gameName, match.startsAt, await this.dependencies.blitz.players(match.id)),
        ),
      ),
    );
    if (runs.some((run) => run.status === "queued")) await this.dependencies.armRegistrar(now);
  }

  private async gameIdOf(match: StoredMatch): Promise<number | null> {
    const run = await this.dependencies.launches.find("madara.blitz", match.gameName);
    return run?.summary?.gameId ?? null;
  }

  private windowAnswer(window: BlitzWindow | null, now: number): BlitzQueueAnswer["window"] {
    const open = isOpen(window, now);
    const opensDaily = this.dependencies.environment === "staging";
    return {
      open,
      opensAt: !open && opensDaily ? iso(nextDevOpening(now)) : null,
      closesAt: open ? iso(window!.closesAt) : null,
    };
  }

  private async placeAnswer(chainId: string, place: QueueRow, now: number): Promise<BlitzQueueAnswer["place"]> {
    const answer = { joinedAt: iso(place.joinedAt), noMatch: place.noMatch };
    if (place.noMatch) return { ...answer, found: 0 };
    const groups = waitingGroups(await this.dependencies.blitz.waiting(chainId), now);
    return { ...answer, found: groups.find((group) => group.includes(place.account))!.length };
  }

  private async matchAnswer(match: StoredMatch): Promise<BlitzQueueAnswer["match"]> {
    return { chainId: match.chainId, gameId: await this.gameIdOf(match), startsAt: iso(match.startsAt) };
  }

  private async officialChain(): Promise<string> {
    const chainId = await this.dependencies.chainId();
    if (!chainId) throw new PlayerRequestError(503, "no_official_chain");
    return chainId;
  }
}

const isOpen = (window: BlitzWindow | null, now: number) => window !== null && !window.closed && now < window.closesAt;

function nextPassAt(pass: MatchPass, openWindow: BlitzWindow | null, now: number): number | null {
  if (pass.waiting.length > 0) return now + MATCHMAKING.matcherEveryMs;
  if (openWindow && !openWindow.closed) return openWindow.closesAt;
  return null;
}

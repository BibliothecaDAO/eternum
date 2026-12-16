import type { QueuedPlayer } from "./matchmaking";

export interface QueueRow extends QueuedPlayer {
  noMatch: boolean;
}

export interface BlitzWindow {
  openedAt: number;
  closesAt: number;
  closed: boolean;
}

export interface StoredMatch {
  id: number;
  chainId: string;
  gameName: string;
  startsAt: number;
  endsAt: number;
}

export interface NewMatch {
  chainId: string;
  gameName: string;
  startsAt: number;
  endsAt: number;
  players: string[];
}

interface QueueRecord {
  account: string;
  joined_at: number;
  rating: number;
  no_match: number;
}
interface MatchRecord {
  id: number;
  chain_id: string;
  game_name: string;
  starts_at: number;
  ends_at: number;
}

const toMatch = (row: MatchRecord): StoredMatch => ({
  id: row.id,
  chainId: row.chain_id,
  gameName: row.game_name,
  startsAt: row.starts_at,
  endsAt: row.ends_at,
});

export class D1BlitzStore {
  constructor(private readonly db: D1Database) {}

  async window(): Promise<BlitzWindow | null> {
    const row = await this.db
      .prepare("SELECT opened_at, closes_at, closed FROM blitz_window WHERE id = 1")
      .first<{ opened_at: number; closes_at: number; closed: number }>();
    return row ? { openedAt: row.opened_at, closesAt: row.closes_at, closed: row.closed === 1 } : null;
  }

  async openWindow(closesAt: number, now: number): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO blitz_window (id, opened_at, closes_at, closed) VALUES (1, ?1, ?2, 0)
         ON CONFLICT (id) DO UPDATE SET closes_at = ?2, closed = 0,
           opened_at = CASE WHEN blitz_window.closed = 1 THEN ?1 ELSE blitz_window.opened_at END
         WHERE blitz_window.closes_at != ?2 OR blitz_window.closed = 1`,
      )
      .bind(now, closesAt)
      .run();
  }

  async openWindowOnce(opensAt: number, closesAt: number, now: number): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO blitz_window (id, opened_at, closes_at, closed) VALUES (1, ?1, ?2, 0)
         ON CONFLICT (id) DO UPDATE SET opened_at = ?1, closes_at = ?2, closed = 0
         WHERE blitz_window.opened_at < ?3`,
      )
      .bind(now, closesAt, opensAt)
      .run();
  }

  async closeWindowAt(now: number): Promise<void> {
    await this.db.prepare("UPDATE blitz_window SET closes_at = MIN(closes_at, ?) WHERE id = 1").bind(now).run();
  }

  async markWindowClosed(): Promise<void> {
    await this.db.prepare("UPDATE blitz_window SET closed = 1 WHERE id = 1").run();
  }

  async place(chainId: string, account: string): Promise<QueueRow | null> {
    const row = await this.db
      .prepare("SELECT account, joined_at, rating, no_match FROM blitz_queue WHERE chain_id = ? AND account = ?")
      .bind(chainId, account)
      .first<QueueRecord>();
    return row ? toQueueRow(row) : null;
  }

  async join(chainId: string, player: QueuedPlayer): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO blitz_queue (chain_id, account, joined_at, rating, no_match) VALUES (?1, ?2, ?3, ?4, 0)
         ON CONFLICT (chain_id, account) DO UPDATE SET joined_at = ?3, rating = ?4, no_match = 0
         WHERE blitz_queue.no_match = 1`,
      )
      .bind(chainId, player.account, player.joinedAt, player.rating)
      .run();
  }

  async leave(chainId: string, account: string): Promise<void> {
    await this.db.prepare("DELETE FROM blitz_queue WHERE chain_id = ? AND account = ?").bind(chainId, account).run();
  }

  async waiting(chainId: string): Promise<QueuedPlayer[]> {
    const { results } = await this.db
      .prepare("SELECT account, joined_at, rating, no_match FROM blitz_queue WHERE chain_id = ? AND no_match = 0")
      .bind(chainId)
      .all<QueueRecord>();
    return results.map(toQueueRow);
  }

  async markNoMatch(chainId: string, accounts: readonly string[]): Promise<void> {
    if (accounts.length === 0) return;
    await this.db.batch(
      accounts.map((account) =>
        this.db
          .prepare("UPDATE blitz_queue SET no_match = 1 WHERE chain_id = ? AND account = ?")
          .bind(chainId, account),
      ),
    );
  }

  async currentMatch(account: string, now: number): Promise<StoredMatch | null> {
    const row = await this.db
      .prepare(
        `SELECT m.* FROM blitz_matches m JOIN blitz_match_seats s ON s.match_id = m.id
         WHERE s.account = ? AND m.ends_at > ? ORDER BY m.starts_at DESC LIMIT 1`,
      )
      .bind(account, now)
      .first<MatchRecord>();
    return row ? toMatch(row) : null;
  }

  async liveMatches(now: number): Promise<StoredMatch[]> {
    const { results } = await this.db
      .prepare("SELECT * FROM blitz_matches WHERE ends_at > ? ORDER BY id")
      .bind(now)
      .all<MatchRecord>();
    return results.map(toMatch);
  }

  async players(matchId: number): Promise<string[]> {
    const { results } = await this.db
      .prepare("SELECT account FROM blitz_match_seats WHERE match_id = ? ORDER BY rowid")
      .bind(matchId)
      .all<{ account: string }>();
    return results.map((row) => row.account);
  }

  async recordMatch(match: NewMatch): Promise<void> {
    await this.db.batch([
      this.db
        .prepare("INSERT INTO blitz_matches (chain_id, game_name, starts_at, ends_at) VALUES (?, ?, ?, ?)")
        .bind(match.chainId, match.gameName, match.startsAt, match.endsAt),
      ...match.players.map((account) =>
        this.db
          .prepare(
            `INSERT INTO blitz_match_seats (match_id, account)
             SELECT id, ?2 FROM blitz_matches WHERE game_name = ?1`,
          )
          .bind(match.gameName, account),
      ),
      ...match.players.map((account) =>
        this.db.prepare("DELETE FROM blitz_queue WHERE chain_id = ? AND account = ?").bind(match.chainId, account),
      ),
    ]);
  }
}

const toQueueRow = (row: QueueRecord): QueueRow => ({
  account: row.account,
  joinedAt: row.joined_at,
  rating: row.rating,
  noMatch: row.no_match === 1,
});

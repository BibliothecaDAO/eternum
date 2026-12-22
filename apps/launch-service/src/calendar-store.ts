import {
  assertFrontierSeason,
  CalendarConflict,
  PHASE_END_ERROR,
  type AnnouncedPhase,
  type CalendarStore,
  type SeasonPhase,
  type SeasonPhaseName,
} from "./calendar";
import { seasonGameName } from "../../../packages/types/src/constants/seasons";
import type { IsSeasonOver, LaunchedSeason } from "./season-game";

interface PhaseRow {
  phase: SeasonPhaseName;
  season: number;
  starts_at: number;
  ends_at: number;
  announced_at: number;
}

const iso = (time: number) => new Date(time).toISOString();
const toPhase = (row: PhaseRow): AnnouncedPhase => ({
  phase: row.phase,
  season: row.season,
  startsAt: iso(row.starts_at),
  endsAt: iso(row.ends_at),
  announcedAt: iso(row.announced_at),
});

const gameNameOf = (startsAt: number) => seasonGameName(startsAt / 1_000);

export class D1CalendarStore implements CalendarStore {
  constructor(
    private readonly db: D1Database,
    private readonly isSeasonOver: IsSeasonOver,
  ) {}

  async list(): Promise<AnnouncedPhase[]> {
    const { results } = await this.db.prepare("SELECT * FROM season_phases ORDER BY starts_at, phase").all<PhaseRow>();
    return results.map(toPhase);
  }

  async launched(gameName: string): Promise<LaunchedSeason | null> {
    const run = await this.db
      .prepare(
        `SELECT chain_id FROM launch_runs WHERE kind = 'game' AND environment = 'madara.frontier' AND name = ?
         ORDER BY created_at DESC LIMIT 1`,
      )
      .bind(gameName)
      .first<{ chain_id: string }>();
    return run && { chainId: run.chain_id, name: gameName };
  }

  async set(phase: SeasonPhase, now: number): Promise<SeasonPhase> {
    const startsAt = Date.parse(phase.startsAt);
    const endsAt = Date.parse(phase.endsAt);
    const current = await this.db
      .prepare("SELECT * FROM season_phases WHERE phase = ?")
      .bind(phase.phase)
      .first<PhaseRow>();
    const next = { ...phase, startsAt: iso(startsAt), endsAt: iso(endsAt) };
    const changed = current !== null && !isSamePhase(toPhase(current), next);
    const played = changed && (await this.assertPlayedSeasonIsOver(current, next, now));
    assertFrontierSeason(startsAt, endsAt);
    if (!(endsAt > now)) throw new CalendarConflict(PHASE_END_ERROR);
    return this.writePhase(next, current, played, now);
  }

  private async assertPlayedSeasonIsOver(current: PhaseRow, next: SeasonPhase, now: number): Promise<boolean> {
    const launched = await this.launched(gameNameOf(current.starts_at));
    if (!launched) return false;
    if (current.ends_at > now && !(await this.isSeasonOver(launched, now)))
      throw new CalendarConflict("A running season keeps its number and dates");
    if (next.season < current.season)
      throw new CalendarConflict(`Season ${current.season} was played; an earlier season cannot follow it`);
    return true;
  }

  private async writePhase(phase: SeasonPhase, current: PhaseRow | null, played: boolean, now: number) {
    const startsAt = Date.parse(phase.startsAt);
    const endsAt = Date.parse(phase.endsAt);
    // Once queued, a season may already exist onchain even if its launch has failed.
    // Check both the launch queue and the row as read in this write, so neither can race an edit.
    const written = await this.db
      .prepare(
        `INSERT INTO season_phases (phase, starts_at, ends_at, updated_at, season, announced_at)
         SELECT ?1, ?2, ?3, ?4, ?7, ?4 WHERE
           NOT EXISTS (
             SELECT 1 FROM launch_runs WHERE kind = 'game' AND environment = 'madara.frontier'
               AND (name = ?8 OR (?11 = 0 AND name = ?10))
           ) OR (?2 = ?5 AND ?3 = ?6 AND ?7 = ?9)
         ON CONFLICT (phase) DO UPDATE SET starts_at = ?2, ends_at = ?3, updated_at = ?4, season = ?7,
           announced_at = CASE WHEN season_phases.season = ?7 THEN season_phases.announced_at ELSE ?4 END
         WHERE season_phases.starts_at = ?5 AND season_phases.ends_at = ?6 AND season_phases.season = ?9`,
      )
      .bind(
        phase.phase,
        startsAt,
        endsAt,
        now,
        current?.starts_at ?? null,
        current?.ends_at ?? null,
        phase.season,
        gameNameOf(startsAt),
        current?.season ?? null,
        current && gameNameOf(current.starts_at),
        played ? 1 : 0,
      )
      .run();
    if (written.meta.changes !== 1)
      throw new CalendarConflict("The calendar changed; reload and edit again (a queued Frontier season is fixed)");
    return phase;
  }
}

const isSamePhase = (current: SeasonPhase, next: SeasonPhase) =>
  current.season === next.season && current.startsAt === next.startsAt && current.endsAt === next.endsAt;

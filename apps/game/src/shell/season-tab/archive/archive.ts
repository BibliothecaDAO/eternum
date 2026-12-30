import type { GameRef } from "@bibliothecadao/eternum/shard";
import type {
  HeraldFrontierLeaderboard,
  HeraldGameClock,
  HeraldGameDirectoryEntry,
} from "@bibliothecadao/eternum/game-sync";

import { words } from "@/ui/design-system/kit/words";

import type { DirectoryGame } from "../../herald";
import { SEASON_ONE } from "./season-one";
// The archive lives in packages/core, so the identity side reads the same board (apps/realms/scripts/comeback-email.ts).
import playtest from "../../../../../../packages/core/src/sync/season-archives/playtest.json";
import seasonZero from "../../../../../../packages/core/src/sync/season-archives/season-zero.json";

/**
 * A season whose shard is gone, kept as its Herald served it after the end: the game's directory entry and its final
 * board, read once at a confirmed block. Its season reads like any ended one; only the shard behind it is missing.
 */
interface SeasonArchive {
  version: 1;
  herald: string;
  chain_id: string;
  confirmed_block: number;
  read_at: string;
  game: ArchivedGameEntry;
  leaderboard: ArchivedLeaderboard;
}

type ArchivedGameEntry = Omit<HeraldGameDirectoryEntry, "clock_scale" | "clock"> & {
  clock_scale?: number;
  clock: Omit<HeraldGameClock, "scheduled_end_at"> & { scheduled_end_at?: number };
};

type BoardEntry = HeraldFrontierLeaderboard["entries"][number];
type ArchivedBoardEntry = Omit<BoardEntry, "sites_cleared"> & {
  sites_cleared: Omit<BoardEntry["sites_cleared"], keyof typeof BOSSES_OF_NO_ARCHIVED_SEASON>;
};
type ArchivedLeaderboard = Omit<HeraldFrontierLeaderboard, "entries"> & { entries: ArchivedBoardEntry[] };

const REAL_SPEED = 1;
const BOSSES_OF_NO_ARCHIVED_SEASON = { veil_bosses: 0, deep_shadows: 0 } as const;

const boardOf = (archived: ArchivedLeaderboard): HeraldFrontierLeaderboard => ({
  ...archived,
  entries: archived.entries.map((entry) => ({
    ...entry,
    sites_cleared: { ...entry.sites_cleared, ...BOSSES_OF_NO_ARCHIVED_SEASON },
  })),
});

/**
 * Prod's October season, the Playtest, torn down with release 4's shard on Nov 2. It goes by its name, never a number
 * (owner, 2 November 2026: "its not season 1 its playtest tbh, and devcon season is s0").
 */
const ARCHIVES: readonly { file: SeasonArchive; board: HeraldFrontierLeaderboard; name?: string }[] = [
  {
    file: playtest as SeasonArchive,
    board: boardOf(playtest.leaderboard as ArchivedLeaderboard),
    get name() {
      return words.season.playtest;
    },
  },
  { file: seasonZero as SeasonArchive, board: boardOf(seasonZero.leaderboard as ArchivedLeaderboard) },
];

const sameGame = (archive: SeasonArchive, game: GameRef) =>
  archive.chain_id === game.chainId.toLowerCase() && archive.game.game_id === game.gameId;

const listed = (file: SeasonArchive): DirectoryGame => ({
  ...file.game,
  clock_scale: file.game.clock_scale ?? REAL_SPEED,
  clock: { ...file.game.clock, scheduled_end_at: file.game.clock.scheduled_end_at ?? file.game.clock.end_at },
  chainId: file.chain_id,
});

export const SEASON_ZERO: DirectoryGame = listed(seasonZero as SeasonArchive);

/** The archived seasons as the directory would list them. */
export const ARCHIVED_SEASONS: readonly DirectoryGame[] = [...ARCHIVES.map(({ file }) => listed(file)), SEASON_ONE];

/**
 * An archived season's final board and the name it goes by in place of its number ("Playtest"); undefined for a game on
 * a shard.
 */
export const archivedSeason = (game: GameRef) => {
  const archive = ARCHIVES.find(({ file }) => sameGame(file, game));
  return archive && { board: archive.board, name: archive.name };
};

export const seasonZeroStanding = (row: number): { rank: number | null; lords: string } => {
  const entry = (seasonZero as SeasonArchive).leaderboard.entries[row - 1];
  if (!entry) throw new Error(`Season 0 has no row ${row}`);
  return { rank: entry.sites_cleared.total > 0 ? entry.rank : null, lords: entry.rewards.lords };
};

const canonicalAddress = (address: string): string | null => {
  try {
    return `0x${BigInt(address).toString(16)}`;
  } catch {
    return null;
  }
};

const SEASON_ZERO_PLAYERS = new Set(
  (seasonZero as SeasonArchive).leaderboard.entries
    .map((entry) => canonicalAddress(entry.address))
    .filter((address): address is string => address !== null),
);

export const isSeasonZeroPlayer = (address: string | null | undefined): boolean => {
  if (!address) return false;
  const canonical = canonicalAddress(address);
  return canonical !== null && SEASON_ZERO_PLAYERS.has(canonical);
};

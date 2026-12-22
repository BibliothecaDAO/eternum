import { FRONTIER_POOL_KEYS, FRONTIER_POOLS, type FrontierPoolKey } from "@/audio/config/playlists";
import { type FrontierMoment, frontierArea, frontierPool } from "./frontier-pool";

/**
 * Frontier's music, decided in one place: what starts, stops or keeps playing, for every event. In four parts: what may
 * start and from where; what may keep playing; the day's turn; and no song playing.
 */

/** A song that no longer belongs where the player is plays on at most this long. */
const OUT_OF_PLACE_MS = 8_000;
const NO_FAILURES: ReadonlySet<string> = new Set();

/** The song playing: its track, the day it belongs to when it is an hour pool's, and the turn its stream reports by. */
interface FrontierSong {
  track: string;
  day: number | undefined;
  turn: number;
  startSeconds: number;
}

/** Where a rotation stopped: the track and the second it reached, or that track finished; an hour pool's, in its day. */
interface RotationPlace {
  track: string;
  seconds: number;
  finished: boolean;
  day: number | undefined;
}

export interface FrontierMusic {
  moment: FrontierMoment;
  nowMs: number;
  canPlay: boolean;
  song: FrontierSong | null;
  /** Counts every track started. */
  turns: number;
  failedTracks: ReadonlySet<string>;
  /** The browser would not start the song asked for until the page is used: it never played, and none plays until then. */
  refused: boolean;
  places: Partial<Record<FrontierPoolKey, RotationPlace>>;
  /** When the song playing stopped belonging where the player is. */
  outOfPlaceSince: number | undefined;
}

export type FrontierMusicEvent =
  | { kind: "moment changes" }
  | { kind: "can play"; canPlay: boolean }
  | { kind: "song ends" | "song fails" | "song refused"; turn: number }
  | { kind: "time passes" }
  | { kind: "page acts again" };

/** When an event happens: the clock, where the player is then, and how far the song playing has got, by its turn. */
export interface MusicInstant {
  nowMs: number;
  moment: FrontierMoment;
  played: { turn: number; seconds: number } | null;
}

/** A pool a track starts from, and the day it belongs to when it is an hour pool. */
interface Source {
  pool: FrontierPoolKey;
  day: number | undefined;
}

// The pools as rotations.

const poolOfTrack = (track: string): FrontierPoolKey => {
  const pool = FRONTIER_POOL_KEYS.find((key) => FRONTIER_POOLS[key].tracks.includes(track));
  if (pool === undefined) throw new Error(`${track} is in no Frontier music pool`);
  return pool;
};

/** The rotation a pool keeps its place in: its own, or the one it plays on from. */
const rotationOf = (pool: FrontierPoolKey): FrontierPoolKey => FRONTIER_POOLS[pool].after ?? pool;

const rotationTracks = (pool: FrontierPoolKey): readonly string[] => {
  const { after, tracks } = FRONTIER_POOLS[pool];
  return after === undefined ? tracks : [...FRONTIER_POOLS[after].tracks, ...tracks];
};

const dayOfPool = (pool: FrontierPoolKey, day: number | undefined) =>
  FRONTIER_POOLS[pool].hour === undefined ? undefined : day;

// What may start, and from where.

/** Where a pool's rotation resumes: where it stopped in the same day, the next track if that one finished, else its first. */
const resumePoint = (music: FrontierMusic, { pool, day }: Source): { index: number; seconds: number } => {
  const tracks = rotationTracks(pool);
  const place = music.places[rotationOf(pool)];
  const at = place !== undefined && place.day === day ? tracks.indexOf(place.track) : -1;
  if (place === undefined || at < 0) return { index: 0, seconds: 0 };
  return place.finished ? { index: (at + 1) % tracks.length, seconds: 0 } : { index: at, seconds: place.seconds };
};

const needsActivity = (music: FrontierMusic, tracks: readonly string[]) =>
  music.refused || tracks.every((track) => music.failedTracks.has(track));

/** A failed recording identifies its rotation even when a pause has cleared the current song. */
const startFrom = (music: FrontierMusic, source: Source): FrontierMusic => {
  const tracks = rotationTracks(source.pool);
  if (needsActivity(music, tracks)) return { ...music, song: null, outOfPlaceSince: undefined };
  const failed = music.failedTracks.values().next().value;
  const sameRotation = failed !== undefined && rotationOf(poolOfTrack(failed)) === rotationOf(source.pool);
  const failedTracks = sameRotation ? music.failedTracks : NO_FAILURES;
  const { index, seconds } = resumePoint(music, source);
  const turns = music.turns + 1;
  const song = { track: tracks[index], day: source.day, turn: turns, startSeconds: seconds };
  return { ...music, failedTracks, turns, song, outOfPlaceSince: undefined };
};

/** The song playing leaves its rotation's place behind: the second it reached, or that it finished. */
const keepPlace = (music: FrontierMusic, finished: boolean, instant: MusicInstant): FrontierMusic => {
  const { song } = music;
  if (song === null) return music;
  const seconds = instant.played?.turn === song.turn ? instant.played.seconds : song.startSeconds;
  const place = { track: song.track, seconds: finished ? 0 : seconds, finished, day: song.day };
  return { ...music, places: { ...music.places, [rotationOf(poolOfTrack(song.track))]: place } };
};

const sourceNow = (music: FrontierMusic): Source => {
  const pool = frontierPool(music.moment);
  return { pool, day: dayOfPool(pool, music.moment.day) };
};

// What may keep playing.

/** A song belongs where its pool plays at this hour; an hour pool's song only in the day it started in. */
const belongs = (song: FrontierSong, moment: FrontierMoment) => {
  const here = frontierPool(moment);
  const songPool = poolOfTrack(song.track);
  const inPool = songPool === here || FRONTIER_POOLS[here].after === songPool;
  return inPool && song.day === dayOfPool(songPool, moment.day);
};

/**
 * A song that no longer belongs stops at once when the view changes between the Realm board and the map to another
 * pool, when it is an hour pool's song and the player has left that pool's areas.
 */
const stopsAtOnce = (song: FrontierSong, before: FrontierMoment, now: FrontierMoment) => {
  const songPool = poolOfTrack(song.track);
  const viewChangedPool = before.onMap !== now.onMap && frontierPool(before) !== frontierPool(now);
  const leftHourAreas =
    FRONTIER_POOLS[songPool].hour !== undefined && !FRONTIER_POOLS[songPool].areas.includes(frontierArea(now));
  return viewChangedPool || leftHourAreas;
};

const switchSong = (music: FrontierMusic, instant: MusicInstant) =>
  startFrom(keepPlace(music, false, instant), sourceNow(music));

/** Start a song if none plays; keep, wait on, or switch one that plays. */
const placeSong = (music: FrontierMusic, before: FrontierMoment, instant: MusicInstant) => {
  const { song, moment, nowMs } = music;
  if (song === null) return music.canPlay ? startFrom(music, sourceNow(music)) : music;
  if (belongs(song, moment)) return { ...music, outOfPlaceSince: undefined };
  const since = music.outOfPlaceSince ?? nowMs;
  if (stopsAtOnce(song, before, moment) || nowMs >= since + OUT_OF_PLACE_MS) return switchSong(music, instant);
  return { ...music, outOfPlaceSince: since };
};

/** A numbered day resets every pool. A recap within one day leaves the rotation at its current second. */
const dayChanged = (before: FrontierMoment, now: FrontierMoment) =>
  before.day !== undefined && now.day !== undefined && before.day !== now.day;

// The decision.

/** A completed song breaks the failure streak. A failed file advances it before choosing the next rotation. */
const followSong = (music: FrontierMusic, failed: boolean, instant: MusicInstant): FrontierMusic => {
  const finished = keepPlace(music, true, instant);
  const failedTracks = failed && music.song ? new Set(music.failedTracks).add(music.song.track) : NO_FAILURES;
  return startFrom({ ...finished, failedTracks }, sourceNow(music));
};

/** The browser refused the song: it counts as never started, its rotation's place untouched, until the page is used. */
const refuseSong = (music: FrontierMusic): FrontierMusic => ({
  ...music,
  song: null,
  refused: true,
  outOfPlaceSince: undefined,
});

const isCurrentSong = (music: FrontierMusic, turn: number) => music.song?.turn === turn;

/** Silent until the page is used: the browser refused the song, or a run of failures tried every track. */
export const waitsForPage = (music: FrontierMusic) =>
  music.song === null && needsActivity(music, rotationTracks(frontierPool(music.moment)));

/** Every event that can start, stop or keep a track comes here. */
export const decideFrontierMusic = (
  music: FrontierMusic,
  event: FrontierMusicEvent,
  instant: MusicInstant,
): FrontierMusic => {
  const before = music.moment;
  const retried = event.kind === "page acts again" ? { ...music, failedTracks: NO_FAILURES, refused: false } : music;
  const observed = {
    ...retried,
    nowMs: instant.nowMs,
    moment: instant.moment,
    canPlay: event.kind === "can play" ? event.canPlay : music.canPlay,
  };
  const changed = dayChanged(before, observed.moment);
  const current = changed
    ? { ...observed, song: null, places: {}, failedTracks: NO_FAILURES, outOfPlaceSince: undefined }
    : observed;
  if (current.moment.sound !== "day") {
    const paused = keepPlace(current, false, instant);
    return { ...paused, song: null, outOfPlaceSince: undefined };
  }
  if (event.kind === "song ends" && isCurrentSong(current, event.turn)) return followSong(current, false, instant);
  if (event.kind === "song fails" && isCurrentSong(current, event.turn)) return followSong(current, true, instant);
  if (event.kind === "song refused" && isCurrentSong(current, event.turn)) return refuseSong(current);
  return placeSong(current, before, instant);
};

export const beginFrontierMusic = (moment: FrontierMoment, nowMs: number): FrontierMusic => ({
  moment,
  nowMs,
  canPlay: false,
  song: null,
  turns: 0,
  failedTracks: NO_FAILURES,
  refused: false,
  places: {},
  outOfPlaceSince: undefined,
});

/** Only a song that stopped belonging to its area needs a timer. */
export const nextDecisionAt = (music: FrontierMusic): number | undefined =>
  music.outOfPlaceSince === undefined ? undefined : music.outOfPlaceSince + OUT_OF_PLACE_MS;

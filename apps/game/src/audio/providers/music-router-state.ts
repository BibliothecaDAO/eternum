import { type PlaylistKey, PLAYLISTS } from "../config/playlists";

type IndexPicker = (length: number) => number;

export const TRACK_FADE_MS = 3_000;

export interface MusicRouterState {
  key: PlaylistKey;
  index: number;
  /** Counts every track started, so a stream's end or failure is matched to the track it belongs to. */
  turn: number;
  failures: number;
  /** The browser would not start the track until the page is used. */
  refused: boolean;
}

const pickRandomIndex: IndexPicker = (length) => Math.floor(Math.random() * length);

const firstIndex = (key: PlaylistKey, pickIndex: IndexPicker) =>
  PLAYLISTS[key].order === "shuffle" ? pickIndex(PLAYLISTS[key].tracks.length) : 0;

const followingIndex = (key: PlaylistKey, index: number, pickIndex: IndexPicker) => {
  const { order, tracks } = PLAYLISTS[key];
  const count = tracks.length;
  if (order === "sequence" || count < 2) return (index + 1) % count;
  const picked = pickIndex(count);
  return picked === index ? (picked + 1) % count : picked;
};

export const currentTrack = (state: MusicRouterState): string => PLAYLISTS[state.key].tracks[state.index];

export const startPlaylist = (key: PlaylistKey, pickIndex: IndexPicker = pickRandomIndex): MusicRouterState => ({
  key,
  index: firstIndex(key, pickIndex),
  turn: 0,
  failures: 0,
  refused: false,
});

/** Another playlist is wanted: it plays at once, from its start. */
export const wantPlaylist = (
  state: MusicRouterState,
  key: PlaylistKey,
  pickIndex: IndexPicker = pickRandomIndex,
): MusicRouterState => (key === state.key ? state : { ...startPlaylist(key, pickIndex), turn: state.turn + 1 });

export const nextTrack = (state: MusicRouterState, pickIndex: IndexPicker = pickRandomIndex): MusicRouterState => ({
  ...state,
  index: followingIndex(state.key, state.index, pickIndex),
  turn: state.turn + 1,
  failures: 0,
  refused: false,
});

export const skipFailedTrack = (
  state: MusicRouterState,
  pickIndex: IndexPicker = pickRandomIndex,
): MusicRouterState => ({
  ...nextTrack(state, pickIndex),
  failures: state.failures + 1,
});

/** The browser would not start the track: it waits, unstarted, for the page to be used. */
export const refuseTrack = (state: MusicRouterState): MusicRouterState => ({ ...state, refused: true });

export const retryTrack = (state: MusicRouterState): MusicRouterState => ({
  ...state,
  turn: state.turn + 1,
  failures: 0,
  refused: false,
});

const hasFailedEveryTrack = (state: MusicRouterState) => state.failures >= PLAYLISTS[state.key].tracks.length;

/** Silent until the page is used: the browser refused the track, or every track failed. */
export const waitsForPage = (state: MusicRouterState) => state.refused || hasFailedEveryTrack(state);

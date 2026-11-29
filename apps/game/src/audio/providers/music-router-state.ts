import { isSamePlace, PLAYLISTS, type Playlist, type PlaylistKey } from "../config/playlists";

type IndexPicker = (length: number) => number;

export const TRACK_FADE_MS = 3_000;
const PLACE_FADE_MS = 3_000;
const MOOD_FADE_MS = 4_000;

export interface MusicRouterState {
  key: PlaylistKey;
  wanted: PlaylistKey;
  index: number;
  turn: number;
  failures: number;
  fadeMs: number;
}

const pickRandomIndex: IndexPicker = (length) => Math.floor(Math.random() * length);

const firstIndex = (playlist: Playlist, pickIndex: IndexPicker) =>
  playlist.order === "shuffle" ? pickIndex(playlist.tracks.length) : 0;

const followingIndex = (playlist: Playlist, index: number, pickIndex: IndexPicker) => {
  const count = playlist.tracks.length;
  if (playlist.order === "sequence" || count < 2) return (index + 1) % count;
  const picked = pickIndex(count);
  return picked === index ? (picked + 1) % count : picked;
};

export const startPlaylist = (
  key: PlaylistKey,
  pickIndex: IndexPicker = pickRandomIndex,
  fadeMs: number = PLACE_FADE_MS,
): MusicRouterState => ({
  key,
  wanted: key,
  index: firstIndex(PLAYLISTS[key], pickIndex),
  turn: 0,
  failures: 0,
  fadeMs,
});

export const wantPlaylist = (state: MusicRouterState, key: PlaylistKey): MusicRouterState => {
  if (key === state.wanted) return state;
  return isSamePlace(key, state.key) ? { ...state, wanted: key } : startPlaylist(key);
};

const hasMoodWaiting = (state: MusicRouterState) => state.wanted !== state.key;

export const switchToWanted = (state: MusicRouterState, pickIndex: IndexPicker = pickRandomIndex): MusicRouterState =>
  hasMoodWaiting(state) ? startPlaylist(state.wanted, pickIndex, MOOD_FADE_MS) : state;

export const nextTrack = (state: MusicRouterState, pickIndex: IndexPicker = pickRandomIndex): MusicRouterState =>
  hasMoodWaiting(state)
    ? switchToWanted(state, pickIndex)
    : {
        ...state,
        index: followingIndex(PLAYLISTS[state.key], state.index, pickIndex),
        turn: state.turn + 1,
        failures: 0,
        fadeMs: TRACK_FADE_MS,
      };

export const skipFailedTrack = (
  state: MusicRouterState,
  pickIndex: IndexPicker = pickRandomIndex,
): MusicRouterState => ({
  ...nextTrack(state, pickIndex),
  failures: state.failures + 1,
});

export const retryTrack = (state: MusicRouterState): MusicRouterState => ({
  ...state,
  turn: state.turn + 1,
  failures: 0,
});

export const hasFailedEveryTrack = (state: MusicRouterState) => state.failures >= PLAYLISTS[state.key].tracks.length;

export const currentTrack = (state: MusicRouterState): string => PLAYLISTS[state.key].tracks[state.index];

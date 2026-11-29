import { PLAYLISTS, type Playlist, type PlaylistKey } from "../config/playlists";

type IndexPicker = (length: number) => number;

export interface MusicRouterState {
  key: PlaylistKey;
  index: number;
  turn: number;
  failures: number;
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

export const startPlaylist = (key: PlaylistKey, pickIndex: IndexPicker = pickRandomIndex): MusicRouterState => ({
  key,
  index: firstIndex(PLAYLISTS[key], pickIndex),
  turn: 0,
  failures: 0,
});

export const nextTrack = (state: MusicRouterState, pickIndex: IndexPicker = pickRandomIndex): MusicRouterState => ({
  ...state,
  index: followingIndex(PLAYLISTS[state.key], state.index, pickIndex),
  turn: state.turn + 1,
  failures: 0,
});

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

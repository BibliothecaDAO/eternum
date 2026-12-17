import { useCallback, useEffect, useMemo, useReducer } from "react";
import { useWorldInteractive } from "@/game-entry/world-interactive";
import { whenPageActsAgain } from "../core/page-activity";
import type { PlaylistKey } from "../config/playlists";
import { useAudio } from "../hooks/useAudio";
import {
  currentTrack,
  type MusicRouterState,
  nextTrack,
  refuseTrack,
  retryTrack,
  skipFailedTrack,
  startPlaylist,
  TRACK_FADE_MS,
  waitsForPage,
  wantPlaylist,
} from "./music-router-state";
import { type TrackToStream, useMusicStream } from "./use-music-stream";

type MusicRouterAction =
  | { type: "want"; key: PlaylistKey }
  | { type: "retry" }
  | { type: "ended" | "failed" | "refused"; turn: number };

const musicRouterReducer = (state: MusicRouterState, action: MusicRouterAction): MusicRouterState => {
  if (action.type === "want") return wantPlaylist(state, action.key);
  if (action.type === "retry") return waitsForPage(state) ? retryTrack(state) : state;
  if (action.turn !== state.turn) return state;
  if (action.type === "refused") return refuseTrack(state);
  return action.type === "ended" ? nextTrack(state) : skipFailedTrack(state);
};

const trackToStream = (state: MusicRouterState): TrackToStream | null =>
  waitsForPage(state) ? null : { track: currentTrack(state), startSeconds: 0, fadeMs: TRACK_FADE_MS, turn: state.turn };

/** Plays a playlist in its order, switching at once, from its start, when another is wanted. */
export const MusicRouter = ({
  playlist,
  waitsForWorld = false,
}: {
  playlist: PlaylistKey;
  waitsForWorld?: boolean;
}) => {
  const { isReady, audioState, streamMusic } = useAudio();
  const worldInteractive = useWorldInteractive();
  const [state, dispatch] = useReducer(musicRouterReducer, playlist, (key) => startPlaylist(key));
  const canPlay = isReady && !audioState?.muted && (!waitsForWorld || worldInteractive);
  const next = useMemo(() => trackToStream(state), [state]);
  const onEnded = useCallback((turn: number) => dispatch({ type: "ended", turn }), []);
  const onFailed = useCallback((turn: number) => dispatch({ type: "failed", turn }), []);
  const onRefused = useCallback((turn: number) => dispatch({ type: "refused", turn }), []);
  useMusicStream({ next, canPlay, streamMusic, onEnded, onFailed, onRefused });

  useEffect(() => {
    dispatch({ type: "want", key: playlist });
  }, [playlist]);

  useEffect(() => {
    if (!waitsForPage(state)) return;
    return whenPageActsAgain(() => dispatch({ type: "retry" }));
  }, [state]);

  return null;
};

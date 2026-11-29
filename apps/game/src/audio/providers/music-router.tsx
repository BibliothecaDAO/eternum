import { useEffect, useReducer, useRef } from "react";
import { useWorldInteractive } from "@/game-entry/world-interactive";
import { whenPageActsAgain } from "../core/page-activity";
import type { PlaylistKey } from "../config/playlists";
import { useAudio } from "../hooks/useAudio";
import type { MusicStream } from "../types";
import {
  currentTrack,
  hasFailedEveryTrack,
  type MusicRouterState,
  nextTrack,
  retryTrack,
  skipFailedTrack,
  startPlaylist,
  switchToWanted,
  TRACK_FADE_MS,
  wantPlaylist,
} from "./music-router-state";

const LEAVE_FADE_MS = 800;
const MOOD_WAIT_MS = 60_000;

type MusicRouterAction =
  | { type: "want"; key: PlaylistKey }
  | { type: "mood-due" }
  | { type: "retry" }
  | { type: "ended" | "failed"; key: PlaylistKey; turn: number };

const musicRouterReducer = (state: MusicRouterState, action: MusicRouterAction): MusicRouterState => {
  if (action.type === "want") return wantPlaylist(state, action.key);
  if (action.type === "mood-due") return switchToWanted(state);
  if (action.type === "retry") return hasFailedEveryTrack(state) ? retryTrack(state) : state;
  const isCurrentTurn = action.key === state.key && action.turn === state.turn;
  if (!isCurrentTurn) return state;
  return action.type === "ended" ? nextTrack(state) : skipFailedTrack(state);
};

interface PlayingTrack {
  stream: MusicStream;
  key: PlaylistKey;
  turn: number;
}

const isPlayingTurn = (playing: PlayingTrack | null, state: MusicRouterState) =>
  playing !== null && playing.key === state.key && playing.turn === state.turn;

export const MusicRouter = ({
  playlist,
  waitsForWorld = false,
}: {
  playlist: PlaylistKey;
  waitsForWorld?: boolean;
}) => {
  const { isReady, audioState, streamMusic } = useAudio();
  const worldInteractive = useWorldInteractive();
  const [state, dispatch] = useReducer(musicRouterReducer, playlist, startPlaylist);
  const playingRef = useRef<PlayingTrack | null>(null);
  const canPlay = isReady && !audioState?.muted && (!waitsForWorld || worldInteractive);

  useEffect(() => {
    dispatch({ type: "want", key: playlist });
  }, [playlist]);

  useEffect(() => {
    if (state.wanted === state.key) return;
    const timer = setTimeout(() => dispatch({ type: "mood-due" }), MOOD_WAIT_MS);
    return () => clearTimeout(timer);
  }, [state.key, state.wanted]);

  useEffect(() => {
    if (!canPlay || hasFailedEveryTrack(state) || isPlayingTurn(playingRef.current, state)) return;
    void playingRef.current?.stream.fadeOut(state.fadeMs);
    const { key, turn } = state;
    const stream = streamMusic(currentTrack(state), {
      fadeInMs: state.fadeMs,
      endingMs: TRACK_FADE_MS,
      onEnded: () => dispatch({ type: "ended", key, turn }),
      onFailed: () => dispatch({ type: "failed", key, turn }),
    });
    playingRef.current = stream ? { stream, key, turn } : null;
  }, [canPlay, state, streamMusic]);

  useEffect(() => {
    if (!hasFailedEveryTrack(state)) return;
    return whenPageActsAgain(() => dispatch({ type: "retry" }));
  }, [state]);

  useEffect(() => {
    return () => {
      void playingRef.current?.stream.fadeOut(LEAVE_FADE_MS);
      playingRef.current = null;
    };
  }, []);

  return null;
};

import { useCallback, useEffect, useRef } from "react";
import type { MusicStream, MusicStreamOptions } from "../types";
import { TRACK_FADE_MS } from "./music-router-state";

const LEAVE_FADE_MS = 800;

/** A track to stream: which, from what second, faded in over how long, and the turn its end and failure report. */
export interface TrackToStream {
  track: string;
  startSeconds: number;
  fadeMs: number;
  turn: number;
}

interface StreamingTrack {
  stream: MusicStream;
  turn: number;
}

type StreamMusic = (track: string, options: MusicStreamOptions) => MusicStream | null;

/**
 * Streams the track asked for whenever its turn changes and it can play, fading the last one out; reports each track's
 * crossfade, failure and refusal by the browser by its turn. Returns how far the track streaming has got, by its turn.
 */
export const useMusicStream = ({
  next,
  canPlay,
  streamMusic,
  onEnded,
  onFailed,
  onRefused,
}: {
  next: TrackToStream | null;
  canPlay: boolean;
  streamMusic: StreamMusic;
  onEnded: (turn: number) => void;
  onFailed: (turn: number) => void;
  onRefused: (turn: number) => void;
}) => {
  const streamingRef = useRef<StreamingTrack | null>(null);

  useEffect(() => {
    if (next === null) {
      void streamingRef.current?.stream.fadeOut(TRACK_FADE_MS);
      streamingRef.current = null;
      return;
    }
    if (!canPlay || streamingRef.current?.turn === next.turn) return;
    void streamingRef.current?.stream.fadeOut(next.fadeMs);
    const { turn } = next;
    const stream = streamMusic(next.track, {
      fadeInMs: next.fadeMs,
      startSeconds: next.startSeconds,
      endingMs: TRACK_FADE_MS,
      onEnded: () => onEnded(turn),
      onFailed: () => onFailed(turn),
      onRefused: () => onRefused(turn),
    });
    streamingRef.current = stream ? { stream, turn } : null;
  }, [canPlay, next, streamMusic, onEnded, onFailed, onRefused]);

  useEffect(() => {
    return () => {
      void streamingRef.current?.stream.fadeOut(LEAVE_FADE_MS);
      streamingRef.current = null;
    };
  }, []);

  return useCallback((): { turn: number; seconds: number } | null => {
    const streaming = streamingRef.current;
    return streaming && { turn: streaming.turn, seconds: streaming.stream.playedSeconds() };
  }, []);
};

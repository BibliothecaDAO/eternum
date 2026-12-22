import { useCallback, useEffect, useMemo, useReducer, useSyncExternalStore } from "react";
import { AudioManager } from "@/audio/core/AudioManager";
import { whenPageActsAgain } from "@/audio/core/page-activity";
import { useAudio } from "@/audio/hooks/useAudio";
import { TRACK_FADE_MS } from "@/audio/providers/music-router-state";
import { type TrackToStream, useMusicStream } from "@/audio/providers/use-music-stream";
import { useWorldInteractive } from "@/game-entry/world-interactive";
import {
  beginFrontierMusic,
  decideFrontierMusic,
  type FrontierMusic,
  type FrontierMusicEvent,
  type MusicInstant,
  nextDecisionAt,
  waitsForPage,
} from "./frontier-music-rule";
import type { FrontierMoment } from "./frontier-pool";

/** An event to decide, and when; where the player is comes from the render that decides it. */
interface Decision extends Omit<MusicInstant, "moment"> {
  event: FrontierMusicEvent;
}

/**
 * Plays Frontier's music: every event is decided by the music rule, and the track it names is streamed. Each event is
 * decided in the render that applies it, at that render's moment, so a song ending in the same update as a move is
 * followed from where the player now is.
 */
export const FrontierPoolMusic = ({ moment }: { moment: FrontierMoment }) => {
  const { isReady, streamMusic } = useAudio();
  const manager = AudioManager.getInstance();
  const muted = useSyncExternalStore(manager.subscribeMute, manager.isMuted);
  const worldInteractive = useWorldInteractive();
  const canPlay = isReady && !muted && worldInteractive;
  const [music, dispatch] = useReducer(
    (current: FrontierMusic, { event, nowMs, played }: Decision) =>
      decideFrontierMusic(current, event, { nowMs, moment, played }),
    moment,
    (first) => beginFrontierMusic(first, Date.now()),
  );
  const { song } = music;
  const next = useMemo((): TrackToStream | null => song && { ...song, fadeMs: TRACK_FADE_MS }, [song]);
  const onEnded = useCallback(
    (turn: number) => dispatch({ event: { kind: "song ends", turn }, nowMs: Date.now(), played: null }),
    [],
  );
  const onFailed = useCallback(
    (turn: number) => dispatch({ event: { kind: "song fails", turn }, nowMs: Date.now(), played: null }),
    [],
  );
  const onRefused = useCallback(
    (turn: number) => dispatch({ event: { kind: "song refused", turn }, nowMs: Date.now(), played: null }),
    [],
  );
  const played = useMusicStream({ next, canPlay, streamMusic, onEnded, onFailed, onRefused });
  const send = useCallback(
    (event: FrontierMusicEvent) => dispatch({ event, nowMs: Date.now(), played: played() }),
    [played],
  );

  useEffect(() => {
    send({ kind: "moment changes" });
  }, [moment, send]);
  useEffect(() => {
    send({ kind: "can play", canPlay });
  }, [canPlay, send]);

  const decideAgainAt = nextDecisionAt(music);
  useEffect(() => {
    if (decideAgainAt === undefined) return;
    const timer = setTimeout(() => send({ kind: "time passes" }), Math.max(0, decideAgainAt - Date.now()));
    return () => clearTimeout(timer);
  }, [decideAgainAt, send]);

  const silent = waitsForPage(music);
  useEffect(() => {
    if (!silent) return;
    return whenPageActsAgain(() => send({ kind: "page acts again" }));
  }, [silent, send]);

  return null;
};

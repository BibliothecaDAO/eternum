import type { SoundId } from "@/audio/config/registry";
import { AudioManager } from "@/audio/core/AudioManager";
import { whenPageActsAgain } from "@/audio/core/page-activity";
import { DAY_END_TIMING } from "@/hooks/store/use-day-end-store";
import type { BedPlayback, FrontierSoundPhase } from "@/audio/types";
import { isWorldInteractive } from "@/game-entry/world-interactive";
import {
  BED_FADE_SECONDS,
  type AmbiencePlace,
  type AmbienceWeather,
  type BedLevels,
  frontierBeds,
  SILENCE,
  stepBedLevels,
} from "./frontier-ambience-rule";

/** A bed started: no playback while it loads, or after a failed load until the page acts again; its level last set. */
interface StartedBed {
  playback: BedPlayback | null;
  level: number;
  /** After a failed load: stops waiting for the page to act again before the bed is tried once more. */
  cancelRetry: (() => void) | null;
}

/**
 * Frontier's ambience. The music's moment gives the place, the HUD scene's frame gives the weather, and the rule
 * (frontier-ambience-rule.ts) names the beds and moves their levels; this loops each bed while it sounds.
 */
class FrontierAmbience {
  private phase: FrontierSoundPhase = "day";
  setPhase(phase: FrontierSoundPhase): void {
    if (this.phase === phase) return;
    if (phase === "dayEnd" || this.phase === "dark") this.stop(true);
    this.phase = phase;
  }

  private place: AmbiencePlace | null = null;
  private levels: BedLevels = new Map();
  private readonly started = new Map<SoundId, StartedBed>();
  /** Beds let go and still ramping out, kept until their source ends, so a quiet season end can stop them too. */
  private readonly ending = new Set<BedPlayback>();

  /** Where the player is; null once Frontier's music is gone, and every bed fades out. */
  setPlace(place: AmbiencePlace | null): void {
    this.place = place;
  }

  /** One strike per burst. A roll follows the strike in the same landscape. */
  thunder(): void {
    if (!this.place || (this.phase !== "day" && this.phase !== "closing")) return;
    const deep = this.place.area === "deep";
    const audio = AudioManager.getInstance();
    void audio.play(deep ? "weather.thunder.deep_strike" : "weather.thunder.strike", {
      onComplete: () => {
        void audio.play(deep ? "weather.thunder.deep_roll" : "weather.thunder.roll");
      },
    });
  }

  /** One frame of the living world: the levels move toward the beds the place and the weather want. */
  update(deltaSeconds: number, weather: AmbienceWeather): void {
    if (this.phase === "dayEnd") this.advance(deltaSeconds, new Map([["ambient.frontier.deep", 1]]));
    else if (this.phase === "dark") this.fadeOut((deltaSeconds * BED_FADE_SECONDS) / DAY_END_TIMING.nightfall);
    else if (this.phase !== "day") this.fadeOut(deltaSeconds);
    else this.advance(deltaSeconds, frontierBeds(this.place, weather));
  }

  /**
   * One frame after the season's end, the world standing still: every bed fades out over 3 s and stops. While the audio
   * is quiet (muted, or the page hidden) no fade would be heard, so every bed stops at once and none is heard again.
   */
  fadeOut(deltaSeconds: number): void {
    if (AudioManager.getInstance().isInitialized()) this.advance(deltaSeconds, SILENCE);
    else this.stop();
  }

  /**
   * Stops every bed, those still ramping out among them: the renderer whose frames moved them is gone, or the season
   * ended unheard and every bed stops at once.
   */
  stop(immediate = false): void {
    this.ending.forEach((playback) => playback.stop(immediate));
    [...this.started.keys()].forEach((bed) => this.release(bed, immediate));
    this.levels = new Map();
  }

  /** Once the audio runs and the first view is up, the levels move, and each bed sounds at its own. */
  private advance(deltaSeconds: number, wanted: BedLevels): void {
    const audio = AudioManager.getInstance();
    if (!audio.isInitialized() || !isWorldInteractive()) return;
    this.forgetUnheardLeavers(wanted);
    this.levels = stepBedLevels(this.levels, wanted, deltaSeconds);
    [...this.started.keys()].filter((bed) => !this.levels.has(bed)).forEach((bed) => this.release(bed));
    this.levels.forEach((level, bed) => this.sound(audio, bed, level));
  }

  /**
   * A bed no longer wanted that has not been heard (still loading, waiting to load again, or loaded but given no level
   * yet) goes at once with its load and its wait: only a bed already heard fades out.
   */
  private forgetUnheardLeavers(wanted: BedLevels): void {
    const unheard = [...this.levels.keys()].filter((bed) => !wanted.has(bed) && !this.isHeard(bed));
    if (unheard.length === 0) return;
    unheard.forEach((bed) => this.release(bed));
    this.levels = new Map([...this.levels].filter(([bed]) => !unheard.includes(bed)));
  }

  /** A bed has been heard once its playback has been given a level above silence. */
  private isHeard(bed: SoundId): boolean {
    return (this.started.get(bed)?.level ?? 0) > 0;
  }

  private sound(audio: AudioManager, bed: SoundId, level: number): void {
    const started = this.started.get(bed);
    if (!started) {
      this.start(audio, bed);
      return;
    }
    if (!started.playback || started.level === level) return;
    started.level = level;
    started.playback.setLevel(level);
  }

  /**
   * A bed that fails to load stays started and silent, so it is not fetched again each frame, until the page acts
   * again (a press, a key, the network back), as the music recovers: then the next frame tries it once more.
   */
  private start(audio: AudioManager, bed: SoundId): void {
    const started: StartedBed = { playback: null, level: 0, cancelRetry: null };
    this.started.set(bed, started);
    audio.loopBed(bed).then(
      (playback) => {
        if (this.started.get(bed) !== started) playback?.stop();
        else if (playback) started.playback = playback;
        else this.started.delete(bed);
      },
      (error: unknown) => {
        console.warn(`Ambience ${bed} could not play`, error);
        if (this.started.get(bed) !== started) return;
        started.cancelRetry = whenPageActsAgain(() => {
          if (this.started.get(bed) === started) this.started.delete(bed);
        });
      },
    );
  }

  private release(bed: SoundId, immediate = false): void {
    const started = this.started.get(bed);
    started?.cancelRetry?.();
    this.started.delete(bed);
    if (started?.playback) this.letGo(started.playback, immediate);
  }

  /** A playback let go stays reachable until its source ends. */
  private letGo(playback: BedPlayback, immediate: boolean): void {
    this.ending.add(playback);
    void playback.ended.then(() => this.ending.delete(playback));
    playback.stop(immediate || this.phase === "dark");
  }
}

export const frontierAmbience = new FrontierAmbience();

import { AudioManager } from "@/audio/core/AudioManager";
import type { FrontierSoundPhase } from "@/audio/types";
import { useDayEndStore } from "@/hooks/store/use-day-end-store";
import { frontierAmbience } from "../ambience/frontier-ambience";

interface Reading {
  head: number;
  endsAt: number | undefined;
  final: boolean;
  over: boolean;
  player: boolean;
  aspect: number | null;
  winner: number | null;
}

interface Boundary {
  end: number;
  at: number;
  final: boolean;
  finish: "day.ended" | "season.ends" | "season.victory";
  scheduled: boolean;
}

const WINDOW = 29.1427;
const PRELOAD = 40;
const CLOSING = 3;
const WAIT_FOR_VEIL = 5;

/** Anchor each chain second once. Only the audio clock advances between heads. */
export class FrontierDayEndSound {
  private readonly audio = AudioManager.getInstance();
  private reading?: Reading;
  private boundary?: Boundary;
  private through = 0;
  private phase: FrontierSoundPhase = "day";
  private timer?: ReturnType<typeof setTimeout>;
  private waiting = false;

  constructor(private readonly publish: (phase: FrontierSoundPhase, through: number) => void) {}

  listen() {
    const stopClock = this.audio.subscribeClock(this.clockChanged);
    const stopScreen = useDayEndStore.subscribe((screen, before) => {
      if (screen.phase !== before.phase) this.screenChanged();
    });
    this.screenChanged();
    return () => {
      stopClock();
      stopScreen();
      this.cancel();
      this.reading = undefined;
      this.waiting = false;
      this.phase = "day";
      frontierAmbience.setPhase("day");
    };
  }

  private enter(phase: FrontierSoundPhase) {
    this.phase = phase;
    this.audio.setFrontierPhase(phase);
    frontierAmbience.setPhase(phase);
    this.publish(phase, this.through);
  }

  private cancel() {
    clearTimeout(this.timer);
    this.boundary = undefined;
    this.audio.stopCue("boundary");
  }

  private readonly clockChanged = () => {
    if (this.audio.audioTime === null) {
      if (this.boundary) this.cancel();
    } else if (this.reading && !this.boundary) this.schedule(this.reading);
  };

  private screenChanged() {
    if (this.phase === "seasonOver") return;
    const { phase, endedAt } = useDayEndStore.getState();
    if (phase === "nightfall" || phase === "black") {
      this.cancel();
      this.enter("dark");
    } else if (phase === "summary" || phase === "veil") {
      if (this.boundary && this.boundary.end === endedAt) this.finish(this.boundary);
      if (this.phase === "dayEnd") {
        clearTimeout(this.timer);
      } else {
        this.cancel();
        this.enter("dayEnd");
      }
      this.waiting = false;
    } else if (phase === "dawn" || this.phase === "dark" || this.phase === "dayEnd") {
      this.resume();
    }
  }

  private resume() {
    this.waiting = false;
    this.enter("day");
    if (this.reading) this.schedule(this.reading);
  }

  private ending(reading: Reading) {
    return reading.player && reading.winner !== null && reading.aspect === reading.winner
      ? "season.victory"
      : "season.ends";
  }

  observe(reading: Reading) {
    if (this.phase === "seasonOver") return;
    const previous = this.reading;
    this.reading = reading;
    if (reading.over || reading.winner !== null) {
      clearTimeout(this.timer);
      const finish = this.ending(reading);
      const now = this.audio.audioTime;
      if (previous && now !== null) {
        if (!this.boundary?.scheduled || this.boundary.finish !== finish || now < this.boundary.at)
          void this.audio.playCue("boundary", [{ id: finish }]);
      } else this.cancel();
      this.boundary = undefined;
      this.enter("seasonOver");
      return;
    }
    if (this.boundary && reading.head >= this.boundary.end) this.finish(this.boundary);
    if (this.audio.audioTime === null && previous?.endsAt !== undefined && reading.head >= previous.endsAt) {
      this.through = previous.endsAt;
      if (this.phase === "closing") this.enter("day");
    }
    if (previous?.head !== reading.head || previous.endsAt !== reading.endsAt) this.schedule(reading);
  }

  private schedule(reading: Reading) {
    const now = this.audio.audioTime;
    const end = reading.endsAt;
    if (
      now === null ||
      end === undefined ||
      end <= this.through ||
      this.phase === "dayEnd" ||
      this.phase === "dark" ||
      this.phase === "seasonOver"
    )
      return;
    const at = now + (end - reading.head);
    const current = this.boundary;
    if (current && current.end === end && (Math.abs(current.at - at) <= 0.1 || now >= current.at - WINDOW)) return;
    clearTimeout(this.timer);
    if (current?.scheduled && at - now > PRELOAD) this.audio.stopCue("boundary");
    this.boundary = {
      end,
      at,
      final: reading.final,
      finish: reading.final ? this.ending(reading) : "day.ended",
      scheduled: false,
    };
    this.tick();
  }

  private readonly tick = () => {
    const now = this.audio.audioTime;
    const boundary = this.boundary;
    if (!boundary || now === null) return;
    const left = boundary.at - now;
    if (left <= 0) {
      this.finish(boundary);
      return;
    }
    if (left <= PRELOAD && !boundary.scheduled) {
      boundary.scheduled = true;
      void this.audio.playCue("boundary", [{ id: "day.ending" }, { id: boundary.finish }], boundary.at);
    }
    const closing = left <= CLOSING;
    if (closing && this.phase !== "closing") this.enter("closing");
    const next = left > PRELOAD ? PRELOAD : closing ? 0 : CLOSING;
    this.timer = setTimeout(this.tick, Math.min(2_000_000_000, Math.ceil((left - next) * 1000)));
  };

  private finish(boundary: Boundary) {
    clearTimeout(this.timer);
    this.boundary = undefined;
    this.through = boundary.end;
    const now = this.audio.audioTime;
    if (now !== null && (!boundary.scheduled || now < boundary.at)) {
      void this.audio.playCue("boundary", [{ id: boundary.finish }]);
    }
    if (boundary.final) this.enter("seasonOver");
    else if (this.reading?.player) {
      this.enter("dayEnd");
      this.waiting = true;
      this.timer = setTimeout(() => {
        if (this.waiting) this.resume();
      }, WAIT_FOR_VEIL * 1000);
    } else this.resume();
  }
}

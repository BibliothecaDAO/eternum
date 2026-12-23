import type { TravelLook } from "@/three/ui/ui-travel";

import { eased, type Pose, poseBetween } from "./camera-pose";

export interface Offset {
  distance: number;
  turn: number;
  tilt: number;
}

export interface Opening {
  pose: Pose;
  seconds: number;
}

type Stage = "rests" | "leaves" | "covered" | "arrives" | "opens";

const CLOSING = 0.2;
const OPENING = 0.225;
const ARRIVING = 0.3;
const OLD_WORDS_GONE = 0.1;
const NEW_WORDS = { from: 0.1, to: 0.28 } as const;
const WAITING_WORDS = 0.15;
const FADING = 0.16;
const FADED_WORDS = { from: 0.07, to: 0.2 } as const;
const LONGEST_FRAME = 0.05;

const NO_OFFSET: Offset = { distance: 1, turn: 0, tilt: 0 };
const FROM_AFAR: Offset = { distance: 1.3, turn: -4, tilt: -2 };
const GOING_IN: Offset = { distance: 0.72, turn: 2, tilt: 0 };

export const NO_TRAVEL: TravelLook = { mist: 0, still: 0, darkness: 0, words: 1, wordsStay: false, drift: 0 };

const clamped = (share: number): number => Math.min(1, Math.max(0, share));
const smooth = (share: number): number => share * share * (3 - 2 * share);
const between = (from: number, to: number, share: number): number => from + (to - from) * share;
const shareOf = ({ from, to }: { from: number; to: number }, seconds: number): number =>
  clamped((seconds - from) / (to - from));

export class Travel {
  private stage: Stage = "covered";
  private seconds = 0;
  private drift = 0;
  private closed = 1;
  private words = 0;
  private leftFrom: { offset: Offset; words: number } = { offset: NO_OFFSET, words: 0 };
  private arrivesFrom = NO_OFFSET;
  private opening: Opening | null = null;
  private isHurried = false;
  private fades = false;
  private readonly waiting = new Set<() => void>();

  constructor(private readonly motionIsReduced: () => boolean) {}

  get rests(): boolean {
    return this.stage === "rests";
  }

  get isCovered(): boolean {
    return this.stage === "covered";
  }

  get look(): TravelLook {
    const { closed, drift, words, fades, stage } = this;
    return {
      mist: fades ? 0 : smooth(closed),
      still: fades ? closed : 0,
      darkness: stage === "covered" ? clamped(this.seconds / WAITING_WORDS) : 0,
      words,
      wordsStay: stage === "leaves",
      drift,
    };
  }

  leave(): Promise<void> {
    this.isHurried = false;
    if (this.stage === "covered") return Promise.resolve();
    if (this.stage !== "leaves") {
      this.leftFrom = { offset: this.offset, words: this.words };
      this.fades = this.motionIsReduced();
      this.enter("leaves");
      if (this.fades) this.cover();
    }
    return this.stage === "leaves" ? new Promise((covered) => void this.waiting.add(covered)) : Promise.resolve();
  }

  cover(): void {
    this.closed = 1;
    this.words = 0;
    this.enter("covered");
    this.waiting.forEach((covered) => covered());
    this.waiting.clear();
  }

  arrive(from: Offset = FROM_AFAR): void {
    this.arrivesFrom = this.fades ? NO_OFFSET : from;
    this.words = 0;
    this.enter("arrives");
    if (this.isHurried) this.settle();
  }

  open(opening: Opening): void {
    this.opening = opening;
    this.closed = 0;
    this.words = 1;
    this.enter("opens");
    if (this.motionIsReduced()) this.settle();
  }

  cut(): void {
    if (this.stage === "leaves") {
      this.isHurried = true;
      this.cover();
    } else if (this.stage === "arrives" || this.stage === "opens") this.settle();
  }

  advance(seconds: number): void {
    const step = Math.min(seconds, LONGEST_FRAME);
    this.seconds += step;
    this.drift += step;
    if (this.stage === "leaves") this.close(step);
    else if (this.stage === "covered") this.words = clamped(this.seconds / WAITING_WORDS);
    else if (this.stage === "arrives") this.uncover(step);
    else if (this.stage === "opens" && this.seconds >= this.opening!.seconds) this.settle();
  }

  poseFrom(rest: Pose): Pose {
    if (this.stage === "opens") {
      const { pose, seconds } = this.opening!;
      return poseBetween(pose, rest, eased(clamped(this.seconds / seconds)));
    }
    const { distance, turn, tilt } = this.offset;
    return { ...rest, distance: rest.distance * distance, turn: rest.turn + turn, tilt: rest.tilt + tilt };
  }

  private get offset(): Offset {
    if (this.stage === "leaves") {
      const { offset } = this.leftFrom;
      const share = clamped(this.seconds / CLOSING) ** 2;
      return {
        distance: offset.distance * between(1, GOING_IN.distance, share),
        turn: offset.turn + GOING_IN.turn * share,
        tilt: offset.tilt,
      };
    }
    if (this.stage !== "arrives") return NO_OFFSET;
    const { distance, turn, tilt } = this.arrivesFrom;
    const left = (1 - clamped(this.seconds / ARRIVING)) ** 3;
    return { distance: between(1, distance, left), turn: turn * left, tilt: tilt * left };
  }

  private close(step: number): void {
    this.closed += step / CLOSING;
    this.words = this.leftFrom.words * (1 - clamped(this.seconds / OLD_WORDS_GONE));
    if (this.closed >= 1) this.cover();
  }

  private uncover(step: number): void {
    this.closed = Math.max(0, this.closed - step / (this.fades ? FADING : OPENING));
    this.words = shareOf(this.fades ? FADED_WORDS : NEW_WORDS, this.seconds);
    if (this.closed === 0 && this.words === 1 && this.seconds >= ARRIVING) this.settle();
  }

  private settle(): void {
    this.closed = 0;
    this.words = 1;
    this.isHurried = false;
    this.opening = null;
    this.enter("rests");
  }

  private enter(stage: Stage): void {
    this.stage = stage;
    this.seconds = 0;
  }
}

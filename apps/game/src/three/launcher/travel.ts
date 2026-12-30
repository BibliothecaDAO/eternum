import type { TravelLook } from "@/three/ui/ui-travel";

import type { CameraFlight } from "./camera-flight";
import type { Pose } from "./camera-pose";

export interface Offset {
  distance: number;
  turn: number;
  tilt: number;
}

type Stage = "rests" | "leaves" | "covered" | "arrives" | "opens" | "flies" | "goesIn" | "dives";

export interface Arrival {
  offset: Offset;
  seconds: number;
}

const CLOSING = 0.2;
const OPENING = 0.225;
const ARRIVING = 0.3;
const OLD_WORDS_GONE = 0.1;
const NEW_WORDS = { from: 0.1, to: 0.28 } as const;
const WAITING_WORDS = 0.15;
const FADING = 0.16;
const CHANGING = 0.4;
const DIVING = 0.5;
const FADED_WORDS = { from: 0.07, to: 0.2 } as const;
const OPENING_MOVE = { from: 0.12, to: 1.82 } as const;
const OPENING_WORDS = { from: 1.05, to: 1.45 } as const;
const OPENS_FROM = 0.86;
const GOING_IN_WORDS = { from: 0.35, to: 0.75 } as const;
const LONGEST_FRAME = 0.15;

const NO_OFFSET: Offset = { distance: 1, turn: 0, tilt: 0 };
const AT_REST: Arrival = { offset: NO_OFFSET, seconds: ARRIVING };
const FROM_AFAR: Arrival = { offset: { distance: 1.3, turn: -4, tilt: -2 }, seconds: ARRIVING };
const GOING_IN: Offset = { distance: 0.72, turn: 2, tilt: 0 };

const clamped = (share: number): number => Math.min(1, Math.max(0, share));
const smooth = (share: number): number => share * share * (3 - 2 * share);
const between = (from: number, to: number, share: number): number => from + (to - from) * share;
const shareOf = ({ from, to }: { from: number; to: number }, seconds: number): number =>
  clamped((seconds - from) / (to - from));

export class Travel {
  private stage: Stage = "rests";
  private seconds = 0;
  private drift = 0;
  private closed = 0;
  private words = 1;
  private leftFrom: { offset: Offset; words: number } = { offset: NO_OFFSET, words: 0 };
  private leftBehind = 0;
  private arrival = AT_REST;
  private divesTo = NO_OFFSET;
  private flight: CameraFlight | null = null;
  private isHurried = false;
  private readonly waiting = new Set<() => void>();

  constructor(private readonly motionIsReduced: () => boolean) {}

  private get fades(): boolean {
    return this.motionIsReduced();
  }

  get rests(): boolean {
    return this.stage === "rests";
  }

  get isOpen(): boolean {
    return this.stage !== "leaves" && this.stage !== "covered";
  }

  get canFly(): boolean {
    return !this.fades && this.isOpen;
  }

  get goesIn(): boolean {
    return this.stage === "goesIn";
  }

  get dives(): boolean {
    return this.stage === "dives";
  }

  get flownTo(): string | null {
    return this.stage === "flies" ? this.flight!.to : null;
  }

  get isCovered(): boolean {
    return this.stage === "covered";
  }

  get look(): TravelLook {
    return this.withCover(0);
  }

  withCover(share: number): TravelLook {
    const { closed, drift, words, fades, stage } = this;
    const cover = Math.max(smooth(closed), share);
    return {
      mist: fades ? 0 : cover,
      fade: fades ? cover : 0,
      words,
      wordsStay: stage === "leaves" || stage === "goesIn",
      drift,
      leftBehind: smooth(this.leftBehind),
    };
  }

  leave(): Promise<void> {
    this.isHurried = false;
    if (this.stage === "covered") return Promise.resolve();
    if (this.stage !== "leaves") {
      this.leftFrom = { offset: this.offset, words: this.words };
      this.enter("leaves");
    }
    return this.stage === "leaves" ? new Promise((covered) => void this.waiting.add(covered)) : Promise.resolve();
  }

  covered(): Promise<void> {
    return this.stage === "leaves" ? this.leave() : Promise.resolve();
  }

  fly(flightFrom: (current: CameraFlight | null) => CameraFlight): void {
    const flight = flightFrom(this.stage === "flies" ? this.flight : null);
    const { offset, closed, words } = this;
    this.settle();
    this.flight = flight;
    this.closed = closed;
    this.words = words;
    this.leftFrom = { offset, words };
    this.enter("flies");
  }

  goIn(): void {
    const { offset, words } = this;
    this.settle();
    this.leftFrom = { offset, words };
    this.enter("goesIn");
  }

  dive(to: Offset): Promise<void> {
    const { offset } = this;
    this.settle();
    this.leftFrom = { offset, words: 1 };
    this.divesTo = to;
    this.enter("dives");
    return new Promise((dived) => void this.waiting.add(dived));
  }

  turnBack(): void {
    this.tellWhoWaits();
    this.comeFrom({ offset: this.offset, seconds: ARRIVING });
  }

  change(arrival: Arrival = AT_REST): void {
    this.settle();
    this.leftBehind = 1;
    this.comeFrom(this.fades ? AT_REST : arrival);
  }

  cover(): void {
    this.landFlight();
    this.closed = 1;
    this.words = 0;
    this.leftBehind = 0;
    this.enter("covered");
    this.tellWhoWaits();
  }

  arrive(): void {
    this.words = 0;
    this.comeFrom(this.fades || this.goesIn ? AT_REST : FROM_AFAR);
    if (this.isHurried) this.settle();
  }

  open(): void {
    this.closed = 0;
    this.words = 0;
    this.enter("opens");
    if (this.fades) this.settle();
  }

  cut(): void {
    if (this.stage === "leaves") {
      this.isHurried = true;
      this.cover();
    } else if (this.stage === "flies") {
      this.flight!.hurry();
      if (this.flight!.hasLanded) this.settle();
    } else if (this.stage === "dives") this.tellWhoWaits();
    else if (this.stage === "arrives" || this.stage === "opens") this.settle();
  }

  stop(): void {
    if (this.stage === "flies") this.settle();
    else this.cut();
    this.leftBehind = 0;
  }

  advanceOver(seconds: number): void {
    if (this.isCovered) this.arrive();
    this.advance(seconds);
  }

  advance(seconds: number): void {
    const step = Math.min(seconds, LONGEST_FRAME);
    this.seconds += step;
    this.leftBehind = Math.max(0, this.leftBehind - step / CHANGING);
    if (!this.fades) this.drift += step;
    if (this.stage === "leaves") this.close(step);
    else if (this.stage === "covered") this.words = clamped(this.seconds / WAITING_WORDS);
    else if (this.stage === "arrives") this.uncover(step);
    else if (this.stage === "opens") this.words = shareOf(OPENING_WORDS, this.seconds);
    else if (this.stage === "flies") this.flyOn(step);
    else if (this.stage === "dives" && this.seconds >= DIVING) this.tellWhoWaits();
    else if (this.stage === "goesIn") this.words = this.leftFrom.words * (1 - shareOf(GOING_IN_WORDS, this.seconds));
    if (this.stage === "opens" && this.seconds >= OPENING_MOVE.to) this.settle();
  }

  poseFrom(rest: Pose): Pose {
    const { distance, turn, tilt } = this.offset;
    const from = this.flight?.pose ?? rest;
    return { ...from, distance: from.distance * distance, turn: from.turn + turn, tilt: from.tilt + tilt };
  }

  private get offset(): Offset {
    if (this.stage === "leaves") {
      const { offset } = this.leftFrom;
      const share = this.fades ? 0 : clamped(this.seconds / CLOSING) ** 2;
      return {
        distance: offset.distance * between(1, GOING_IN.distance, share),
        turn: offset.turn + GOING_IN.turn * share,
        tilt: offset.tilt,
      };
    }
    if (this.stage === "opens") {
      const left = (1 - shareOf(OPENING_MOVE, this.seconds)) ** 3;
      return { ...NO_OFFSET, distance: between(1, OPENS_FROM, left) };
    }
    if (this.stage === "dives") {
      const { leftFrom, divesTo } = this;
      const share = clamped(this.seconds / DIVING) ** 2;
      return {
        distance: between(leftFrom.offset.distance, divesTo.distance, share),
        turn: between(leftFrom.offset.turn, divesTo.turn, share),
        tilt: between(leftFrom.offset.tilt, divesTo.tilt, share),
      };
    }
    if (this.stage !== "arrives" && this.stage !== "flies" && this.stage !== "goesIn") return NO_OFFSET;
    const { offset, seconds } =
      this.stage === "arrives" ? this.arrival : { offset: this.leftFrom.offset, seconds: ARRIVING };
    const { distance, turn, tilt } = offset;
    const left = (1 - clamped(this.seconds / seconds)) ** 3;
    return { distance: between(1, distance, left), turn: turn * left, tilt: tilt * left };
  }

  private close(step: number): void {
    this.closed += step / (this.fades ? FADING : CLOSING);
    this.words = this.leftFrom.words * (1 - clamped(this.seconds / OLD_WORDS_GONE));
    if (this.closed >= 1) this.cover();
  }

  private uncover(step: number): void {
    this.closed = Math.max(0, this.closed - step / (this.fades ? FADING : OPENING));
    this.words = Math.max(this.words, shareOf(this.fades ? FADED_WORDS : NEW_WORDS, this.seconds));
    if (this.closed === 0 && this.words === 1 && this.seconds >= this.arrival.seconds) this.settle();
  }

  private comeFrom(arrival: Arrival): void {
    this.arrival = arrival;
    this.enter("arrives");
  }

  private tellWhoWaits(): void {
    this.waiting.forEach((told) => told());
    this.waiting.clear();
  }

  private flyOn(step: number): void {
    this.closed = Math.max(0, this.closed - step / OPENING);
    this.words = Math.min(1, this.words + step / ARRIVING);
    this.flight!.advance(step);
    if (this.flight!.hasLanded) this.settle();
  }

  private landFlight(): void {
    this.flight?.land();
    this.flight = null;
  }

  private settle(): void {
    this.landFlight();
    this.closed = 0;
    this.words = 1;
    this.isHurried = false;
    this.enter("rests");
  }

  private enter(stage: Stage): void {
    this.stage = stage;
    this.seconds = 0;
  }
}

import { TURN_SECONDS, type WalkUp } from "./walk-up";

export type Reach = "melee" | "bow" | "spell";
type FightSide = "attacker" | "defender";

const STRIKE_WINDUP_SECONDS = 0.6;
const STRIKE_SHOWN_SECONDS = 0.55;
const CONTACT_BEAT_SECONDS = 0.05;
const HIT_BEAT_SECONDS = 0.25;
const HIT_SECONDS = 0.8;
const OWN_BLOW_BEAT_SECONDS = 0.15;
const FALL_CLIP_SHOWN = 0.75;
const FALL_SECONDS = 0.55;
const ARROW_SECONDS = 0.25;
const ARROW_AT_ARMS_LENGTH_SECONDS = 0.1;

interface StrikeClip {
  clip: string;
  blowAt: number;
  seconds: number;
}

export interface FighterTiming {
  reach: Reach;
  walksUp: WalkUp | null;
  strikes: readonly StrikeClip[];
  hitSeconds: number;
  fallLiesAt: number;
}

interface FightOutcome {
  ambush: boolean;
  attackerStruck: boolean;
  defenderStruck: boolean;
  attackerFalls: boolean;
  defenderFalls: boolean;
}

interface PlayedClip {
  at: number;
  rate: number;
  endsAt: number;
}

interface PlayedStrike extends PlayedClip {
  clip: string;
  blowLandsAt: number;
  isGreat: boolean;
  foeCameUp: number;
  arrowSeconds: number;
}

export interface PlayedFall extends PlayedClip {
  from: number;
}

interface PlayedWalk {
  at: number;
  endsAt: number;
  walk: WalkUp;
}

export type LandedStrike = Pick<PlayedStrike, "isGreat" | "foeCameUp">;
export type LoosedArrow = Pick<PlayedStrike, "foeCameUp" | "arrowSeconds">;

interface SideBeats {
  walkUp: PlayedWalk | null;
  strike: PlayedStrike | null;
  blowTaken: PlayedStrike | null;
  hit: PlayedClip | null;
  fall: PlayedFall | null;
  walkHome: PlayedWalk | null;
  freeAt: number;
}

export type FightPlan = Record<FightSide, SideBeats> & { endsAt: number };

const FOE: Record<FightSide, FightSide> = { attacker: "defender", defender: "attacker" };

function planFight(
  timing: Record<FightSide, FighterTiming>,
  outcome: FightOutcome,
  random: () => number = Math.random,
): FightPlan {
  const order = strikeOrder(timing, outcome);
  const walker = whoWalksUp(timing, order);
  const shotFirst = walker === "defender" && order[0] === "attacker" && timing.attacker.reach !== "melee";
  const strikes = new Map<FightSide, PlayedStrike>();
  let walkUp = walker && !shotFirst ? walkFrom(0, timing[walker].walksUp!) : null;
  order.forEach((side, index) => {
    const { clip, blowAt, seconds, rate } = quickStrike(timing[side].strikes, random);
    const foeCameUp = walkUp && side !== walker ? walkUp.walk.way : 0;
    const arrowSeconds = arrowFlight(timing[side].reach, foeCameUp > 0);
    const windup = blowAt / rate + arrowSeconds;
    const answered = index === 0 ? null : strikes.get(order[index - 1])!.blowLandsAt + HIT_BEAT_SECONDS;
    if (answered !== null && side === walker && !walkUp) walkUp = walkFrom(answered, timing[side].walksUp!);
    const arrives = walkUp?.endsAt ?? 0;
    const at = side === walker ? Math.max(arrives, answered ?? 0) : (answered ?? foeArrives(arrives, windup));
    strikes.set(side, {
      clip,
      at,
      rate,
      blowLandsAt: at + windup,
      endsAt: at + seconds / rate,
      isGreat: index === 0 || (side === "attacker" ? outcome.defenderFalls : outcome.attackerFalls),
      foeCameUp,
      arrowSeconds,
    });
  });
  const beats = (side: FightSide): SideBeats => {
    const falls = side === "attacker" ? outcome.attackerFalls : outcome.defenderFalls;
    return sideBeats({
      timing: timing[side],
      falls,
      strike: strikes.get(side) ?? null,
      blowTaken: strikes.get(FOE[side]) ?? null,
      walkUp: side === walker ? walkUp : null,
    });
  };
  const attacker = beats("attacker");
  const defender = beats("defender");
  return { attacker, defender, endsAt: Math.max(attacker.freeAt, defender.freeAt) };
}

function sideBeats({
  timing,
  falls,
  strike,
  blowTaken,
  walkUp,
}: Pick<SideBeats, "strike" | "blowTaken" | "walkUp"> & { timing: FighterTiming; falls: boolean }): SideBeats {
  const hit = blowTaken && played(blowTaken.blowLandsAt, timing.hitSeconds, HIT_SECONDS);
  if (falls) {
    const fallsAt = Math.max(
      hit ? hit.at + HIT_BEAT_SECONDS : 0,
      strike ? strike.blowLandsAt + OWN_BLOW_BEAT_SECONDS : 0,
    );
    const from = Math.max(0, timing.fallLiesAt - FALL_CLIP_SHOWN);
    const fall = { ...played(fallsAt, timing.fallLiesAt - from, FALL_SECONDS), from };
    return { walkUp, strike, blowTaken, hit, fall, walkHome: null, freeAt: fall.endsAt };
  }
  const strikeShown = strike ? Math.min(strike.endsAt, strike.blowLandsAt + STRIKE_SHOWN_SECONDS) : 0;
  const stands = Math.max(walkUp?.endsAt ?? 0, strikeShown, hit?.endsAt ?? 0);
  const walkHome = walkUp && walkFrom(stands, walkUp.walk);
  const freeAt = walkHome ? walkHome.endsAt + TURN_SECONDS : Math.max(stands, strike?.endsAt ?? 0);
  return { walkUp, strike, blowTaken, hit, fall: null, walkHome, freeAt };
}

const walkFrom = (at: number, walk: WalkUp): PlayedWalk => ({
  at,
  endsAt: at + TURN_SECONDS + walk.seconds,
  walk,
});

const arrowFlight = (reach: Reach, atArmsLength: boolean): number => {
  if (reach !== "bow") return 0;
  return atArmsLength ? ARROW_AT_ARMS_LENGTH_SECONDS : ARROW_SECONDS;
};

const foeArrives = (arrives: number, windup: number): number =>
  Math.max(TURN_SECONDS, arrives + CONTACT_BEAT_SECONDS - windup);

const played = (at: number, seconds: number, within: number): PlayedClip => {
  const rate = Math.max(1, seconds / within);
  return { at, rate, endsAt: at + seconds / rate };
};

function whoWalksUp(timing: Record<FightSide, FighterTiming>, order: readonly FightSide[]): FightSide | null {
  if (timing.attacker.walksUp) return "attacker";
  const meets = order.includes("defender") || timing.attacker.reach === "melee";
  return timing.defender.walksUp && meets ? "defender" : null;
}

function strikeOrder(timing: Record<FightSide, FighterTiming>, outcome: FightOutcome): FightSide[] {
  const { ambush, attackerStruck, defenderStruck, attackerFalls, defenderFalls } = outcome;
  if (!defenderStruck) return ["attacker"];
  if (!attackerStruck) return ["defender"];
  const bothMelee = timing.attacker.reach === "melee" && timing.defender.reach === "melee";
  const rangedDefends = timing.defender.reach !== "melee" && timing.attacker.reach === "melee";
  const lastBlowFells = bothMelee && defenderFalls && !attackerFalls;
  return !ambush && (rangedDefends || lastBlowFells) ? ["defender", "attacker"] : ["attacker", "defender"];
}

function quickStrike(strikes: readonly StrikeClip[], random: () => number): StrikeClip & { rate: number } {
  if (strikes.length === 0) return { clip: "", blowAt: 0, seconds: 0, rate: 1 };
  const quick = strikes.filter(({ blowAt }) => blowAt <= STRIKE_WINDUP_SECONDS);
  if (quick.length > 0) return { ...quick[Math.min(quick.length - 1, Math.floor(random() * quick.length))], rate: 1 };
  const quickest = strikes.reduce((best, strike) => (strike.blowAt < best.blowAt ? strike : best));
  return { ...quickest, rate: quickest.blowAt / STRIKE_WINDUP_SECONDS };
}

export interface BattleSideCount {
  before: number;
  after: number;
}

export function fightOutcome(attacker: BattleSideCount, defender: BattleSideCount, ambush = false): FightOutcome {
  return {
    ambush,
    attackerStruck: defender.after < defender.before,
    defenderStruck: attacker.after < attacker.before,
    attackerFalls: attacker.after === 0,
    defenderFalls: defender.after === 0,
  };
}

export interface Fighter {
  timing: () => FighterTiming;
  faces(): void;
  walkUp(walk: WalkUp): void;
  strike(clip: string, rate: number): void;
  looses?(arrow: LoosedArrow): void;
  strikeLands?(strike: LandedStrike): void;
  struck(isGreat: boolean): void;
  flinch(rate: number): void;
  fall(fall: Pick<PlayedFall, "rate" | "from">): void;
  walkHome(walk: WalkUp): void;
  standAtHome(): void;
  fightOver?(): void;
}

interface Beat {
  at: number;
  play: () => void;
  endsTheFight?: true;
}

export class FightPlayer {
  readonly plan: FightPlan;
  private readonly beats: Beat[];
  private elapsed = 0;

  constructor(
    private readonly fighters: Record<FightSide, Fighter>,
    outcome: FightOutcome,
    random: () => number = Math.random,
  ) {
    this.plan = planFight(
      { attacker: fighters.attacker.timing(), defender: fighters.defender.timing() },
      outcome,
      random,
    );
    this.beats = (["attacker", "defender"] as const)
      .flatMap((side) => beatsOf(this.plan[side], fighters[side]))
      .sort((a, b) => a.at - b.at);
  }

  get seconds(): number {
    return this.elapsed;
  }

  get isOver(): boolean {
    return this.elapsed >= this.plan.endsAt;
  }

  holds(side: FightSide): boolean {
    return this.elapsed < this.plan[side].freeAt;
  }

  private isAfoot(side: FightSide): boolean {
    const { fall } = this.plan[side];
    return this.elapsed > 0 && this.holds(side) && (!fall || this.elapsed < fall.at);
  }

  update(deltaSeconds: number): void {
    this.elapsed += deltaSeconds;
    while (this.beats.length > 0 && this.beats[0].at <= this.elapsed) this.beats.shift()!.play();
  }

  breakOff(): void {
    for (const side of ["attacker", "defender"] as const) if (this.isAfoot(side)) this.fighters[side].standAtHome();
    for (const beat of this.beats.splice(0)) if (beat.endsTheFight) beat.play();
    this.elapsed = this.plan.endsAt;
  }
}

function beatsOf({ walkUp, strike, blowTaken, hit, fall, walkHome, freeAt }: SideBeats, fighter: Fighter): Beat[] {
  return [
    { at: 0, play: () => fighter.faces() },
    ...(walkUp ? [{ at: walkUp.at, play: () => fighter.walkUp(walkUp.walk) }] : []),
    ...(blowTaken ? [{ at: blowTaken.blowLandsAt, play: () => fighter.struck(blowTaken.isGreat) }] : []),
    ...(hit ? [{ at: hit.at, play: () => fighter.flinch(hit.rate) }] : []),
    ...(strike
      ? [
          { at: strike.at, play: () => fighter.strike(strike.clip, strike.rate) },
          ...(strike.arrowSeconds > 0
            ? [{ at: strike.blowLandsAt - strike.arrowSeconds, play: () => fighter.looses?.(strike) }]
            : []),
          { at: strike.blowLandsAt, play: () => fighter.strikeLands?.(strike) },
        ]
      : []),
    ...(fall ? [{ at: fall.at, play: () => fighter.fall(fall) }] : []),
    ...(walkHome ? [{ at: walkHome.at, play: () => fighter.walkHome(walkHome.walk) }] : []),
    { at: freeAt, play: () => fighter.fightOver?.(), endsTheFight: true },
  ];
}

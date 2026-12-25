export type Reach = "melee" | "ranged";
type FightSide = "attacker" | "defender";

const STRIKE_WINDUP_SECONDS = 0.9;
const ANSWER_BEAT_SECONDS = 0.3;
const FIGHT_SECONDS = 2;
export const FALL_SHOWN_WITHIN_SECONDS = 3;

interface StrikeClip {
  clip: string;
  blowAt: number;
  seconds: number;
}

export interface FighterTiming {
  reach: Reach;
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
}

interface PlayedStrike extends PlayedClip {
  clip: string;
  blowLandsAt: number;
  endsAt: number;
  isGreat: boolean;
  stepsIn: StepIn | null;
  foeStandsNear: boolean;
}

export interface StepIn {
  meetsIn: number;
  leavesIn: number;
}

export type LandedStrike = Pick<PlayedStrike, "isGreat" | "foeStandsNear">;

interface SideBeats {
  strike: PlayedStrike | null;
  blowTaken: PlayedStrike | null;
  hit: (PlayedClip & { endsAt: number }) | null;
  fall: (PlayedClip & { liesAt: number }) | null;
}

export type FightPlan = Record<FightSide, SideBeats> & { endsAt: number };

const FOE: Record<FightSide, FightSide> = { attacker: "defender", defender: "attacker" };

function planFight(
  timing: Record<FightSide, FighterTiming>,
  outcome: FightOutcome,
  random: () => number = Math.random,
): FightPlan {
  const order = strikeOrder(timing, outcome);
  const strikes = new Map<FightSide, PlayedStrike>();
  order.forEach((side, index) => {
    const { clip, blowAt, seconds, rate: windup } = quickStrike(timing[side].strikes, random);
    const previous = index === 0 ? undefined : strikes.get(order[index - 1]);
    const opens = previous === undefined;
    const blowLandsAt = opens
      ? blowAt / Math.max(windup, seconds / FIGHT_SECONDS)
      : Math.max(previous.blowLandsAt + ANSWER_BEAT_SECONDS, blowAt / windup);
    const rate = opens
      ? Math.max(windup, seconds / FIGHT_SECONDS)
      : Math.max(windup, (seconds - blowAt) / Math.max(FIGHT_SECONDS - blowLandsAt, Number.EPSILON));
    const at = opens ? 0 : blowLandsAt - blowAt / rate;
    const fells = side === "attacker" ? outcome.defenderFalls : outcome.attackerFalls;
    strikes.set(side, {
      clip,
      at,
      rate,
      blowLandsAt,
      endsAt: at + seconds / rate,
      isGreat: opens || fells,
      stepsIn: null,
      foeStandsNear: false,
    });
  });
  bringTogether(timing, order, strikes);
  const beats = (side: FightSide): SideBeats => {
    const strike = strikes.get(side) ?? null;
    const blowTaken = strikes.get(FOE[side]) ?? null;
    const struckAt = blowTaken?.blowLandsAt ?? null;
    const falls = side === "attacker" ? outcome.attackerFalls : outcome.defenderFalls;
    const answersLater = strike !== null && struckAt !== null && strike.blowLandsAt > struckAt;
    if (falls) {
      const at = answersLater ? strike.blowLandsAt : (struckAt ?? 0);
      return { strike, blowTaken, hit: null, fall: fallFrom(at, timing[side].fallLiesAt) };
    }
    const hit = struckAt === null || answersLater ? null : playedBy(struckAt, timing[side].hitSeconds);
    return { strike, blowTaken, hit, fall: null };
  };
  const attacker = beats("attacker");
  const defender = beats("defender");
  return { attacker, defender, endsAt: Math.max(endOf(attacker), endOf(defender)) };
}

function bringTogether(
  timing: Record<FightSide, FighterTiming>,
  [opener, answerer]: FightSide[],
  strikes: Map<FightSide, PlayedStrike>,
): void {
  const opening = strikes.get(opener)!;
  const answer = answerer && strikes.get(answerer)!;
  if (timing[opener].reach === "melee") {
    const meetsIn = opening.blowLandsAt - opening.at;
    opening.stepsIn = { meetsIn, leavesIn: answer ? answer.blowLandsAt - opening.at : meetsIn };
    if (answer) answer.foeStandsNear = true;
  } else if (answer && timing[answerer].reach === "melee") {
    const meetsIn = answer.blowLandsAt - answer.at;
    answer.stepsIn = { meetsIn, leavesIn: meetsIn };
  }
}

function strikeOrder(timing: Record<FightSide, FighterTiming>, outcome: FightOutcome): FightSide[] {
  const struck: FightSide[] = [];
  if (outcome.attackerStruck) struck.push("attacker");
  if (outcome.defenderStruck) struck.push("defender");
  if (struck.length === 0) return ["attacker"];
  const rangedDefends = !outcome.ambush && timing.defender.reach === "ranged" && timing.attacker.reach === "melee";
  return struck.length === 2 && rangedDefends ? ["defender", "attacker"] : struck;
}

function quickStrike(strikes: readonly StrikeClip[], random: () => number): StrikeClip & { rate: number } {
  if (strikes.length === 0) return { clip: "", blowAt: 0, seconds: 0, rate: 1 };
  const quick = strikes.filter(({ blowAt }) => blowAt <= STRIKE_WINDUP_SECONDS);
  if (quick.length > 0) return { ...quick[Math.min(quick.length - 1, Math.floor(random() * quick.length))], rate: 1 };
  const quickest = strikes.reduce((best, strike) => (strike.blowAt < best.blowAt ? strike : best));
  return { ...quickest, rate: quickest.blowAt / STRIKE_WINDUP_SECONDS };
}

function playedBy(at: number, seconds: number): PlayedClip & { endsAt: number } {
  const rate = Math.max(1, seconds / Math.max(FIGHT_SECONDS - at, Number.EPSILON));
  return { at, rate, endsAt: at + seconds / rate };
}

function fallFrom(at: number, liesAt: number): PlayedClip & { liesAt: number } {
  const rate = Math.max(1, liesAt / Math.max(FIGHT_SECONDS - at, Number.EPSILON));
  return { at, rate, liesAt: at + liesAt / rate };
}

function endOf({ strike, hit, fall }: SideBeats): number {
  const strikeEnds = Math.min(strike?.endsAt ?? 0, hit?.at ?? Infinity, fall?.at ?? Infinity);
  return Math.max(strikeEnds, hit?.endsAt ?? 0, fall?.liesAt ?? 0);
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
  readonly timing: FighterTiming;
  strike(clip: string, rate: number, stepsIn: StepIn | null): void;
  strikeLands?(strike: LandedStrike): void;
  struck(isGreat: boolean): void;
  flinch(rate: number): void;
  fall(rate: number): void;
  fightOver?(): void;
}

export class FightPlayer {
  readonly plan: FightPlan;
  private readonly beats: { at: number; play: () => void }[];
  private elapsed = 0;

  constructor(fighters: Record<FightSide, Fighter>, outcome: FightOutcome, random: () => number = Math.random) {
    this.plan = planFight({ attacker: fighters.attacker.timing, defender: fighters.defender.timing }, outcome, random);
    this.beats = (["attacker", "defender"] as const)
      .flatMap((side) => beatsOf(this.plan[side], fighters[side]))
      .sort((a, b) => a.at - b.at);
  }

  get seconds(): number {
    return this.elapsed;
  }

  update(deltaSeconds: number): void {
    this.elapsed += deltaSeconds;
    while (this.beats.length > 0 && this.beats[0].at <= this.elapsed) this.beats.shift()!.play();
  }
}

function beatsOf({ strike, blowTaken, hit, fall }: SideBeats, fighter: Fighter): { at: number; play: () => void }[] {
  return [
    ...(strike
      ? [
          { at: strike.at, play: () => fighter.strike(strike.clip, strike.rate, strike.stepsIn) },
          { at: strike.blowLandsAt, play: () => fighter.strikeLands?.(strike) },
        ]
      : []),
    ...(blowTaken ? [{ at: blowTaken.blowLandsAt, play: () => fighter.struck(blowTaken.isGreat) }] : []),
    ...(hit ? [{ at: hit.at, play: () => fighter.flinch(hit.rate) }] : []),
    ...(fall ? [{ at: fall.at, play: () => fighter.fall(fall.rate) }] : []),
  ];
}

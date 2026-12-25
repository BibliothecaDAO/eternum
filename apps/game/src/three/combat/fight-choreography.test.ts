import { describe, expect, it } from "vitest";

import { nonEmpty } from "@/testing/non-empty";

import { FightPlayer, fightOutcome, type Fighter, type FighterTiming } from "./fight-choreography";
import { TURN_SECONDS } from "./walk-up";

const ARRIVES = TURN_SECONDS + 0.8;
const HIT_BEAT = 0.25;

const knight: FighterTiming = {
  reach: "melee",
  walksUp: { clip: "walk", rate: 1.27, way: 0.85, seconds: 0.8 },
  strikes: [
    { clip: "attack", blowAt: 0.32, seconds: 0.97 },
    { clip: "attack_2", blowAt: 1.12, seconds: 2.33 },
  ],
  hitSeconds: 0.97,
  fallLiesAt: 1.57,
};
const archer: FighterTiming = {
  reach: "bow",
  walksUp: null,
  strikes: [
    { clip: "attack", blowAt: 1.35, seconds: 1.87 },
    { clip: "attack_2", blowAt: 0.32, seconds: 1 },
  ],
  hitSeconds: 1.27,
  fallLiesAt: 1.63,
};
const orc: FighterTiming = {
  reach: "melee",
  walksUp: null,
  strikes: [{ clip: "attack", blowAt: 0.97, seconds: 2.3 }],
  hitSeconds: 1.53,
  fallLiesAt: 1.7,
};
const longBeast: FighterTiming = {
  reach: "melee",
  walksUp: null,
  strikes: [{ clip: "attack", blowAt: 0.8, seconds: 3.5 }],
  hitSeconds: 1.2,
  fallLiesAt: 2.3,
};
const first = () => 0;

const silent = (timing: FighterTiming): Fighter => ({
  timing: () => timing,
  faces: () => {},
  walkUp: () => {},
  walkHome: () => {},
  standAtHome: () => {},
  strike: () => {},
  struck: () => {},
  flinch: () => {},
  fall: () => {},
});
const planFight = (
  timing: { attacker: FighterTiming; defender: FighterTiming },
  outcome: ReturnType<typeof fightOutcome>,
  random: () => number,
) => new FightPlayer({ attacker: silent(timing.attacker), defender: silent(timing.defender) }, outcome, random).plan;

const outcome = (attackerAfter: number, defenderAfter: number, before = 100) =>
  fightOutcome({ before, after: attackerAfter }, { before, after: defenderAfter });
const DRAW = outcome(60, 50);
const UNANSWERED_KILL = fightOutcome({ before: 100, after: 100 }, { before: 40, after: 0 });
const ANSWERED_KILL = outcome(70, 0);
const REPELLED = outcome(0, 80);
const BOTH_DESTROYED = outcome(0, 0);

describe("a fight's choreography", () => {
  it("reads who struck and who fell from the troops each side had before and after the battle", () => {
    expect(DRAW).toEqual({
      ambush: false,
      attackerStruck: true,
      defenderStruck: true,
      attackerFalls: false,
      defenderFalls: false,
    });
    expect(UNANSWERED_KILL).toEqual({
      ambush: false,
      attackerStruck: true,
      defenderStruck: false,
      attackerFalls: false,
      defenderFalls: true,
    });
  });

  it("walks the attacker up, strikes, has the foe take the hit and answer, and walks the attacker home", () => {
    const { attacker, defender } = planFight({ attacker: knight, defender: orc }, DRAW, first);
    expect(attacker.walkUp).toMatchObject({ at: 0, endsAt: ARRIVES });
    expect(attacker.strike).toMatchObject({ clip: "attack", at: ARRIVES, rate: 1, foeCameUp: 0 });
    expect(attacker.strike!.blowLandsAt).toBeCloseTo(ARRIVES + 0.32);
    expect(defender.hit!.at).toBe(attacker.strike!.blowLandsAt);
    expect(defender.strike!.at).toBeCloseTo(defender.hit!.at + HIT_BEAT);
    expect([defender.walkUp, defender.strike!.foeCameUp]).toEqual([null, 0.85]);
    expect(attacker.hit!.at).toBe(defender.strike!.blowLandsAt);
    expect(attacker.walkHome!.at).toBeGreaterThanOrEqual(attacker.hit!.endsAt);
    expect(attacker.freeAt).toBeCloseTo(attacker.walkHome!.at + 0.8 + 2 * TURN_SECONDS);
  });

  it("fells a foe that dies unanswered by the blow, through its hit", () => {
    const { attacker, defender } = planFight({ attacker: knight, defender: orc }, UNANSWERED_KILL, first);
    expect(defender.strike).toBeNull();
    expect(defender.hit!.at).toBe(attacker.strike!.blowLandsAt);
    expect(defender.fall!.at).toBeCloseTo(defender.hit!.at + HIT_BEAT);
    expect(defender.fall!.endsAt).toBeCloseTo(defender.hit!.at + 0.8);
    expect(defender.fall!.from).toBeCloseTo(orc.fallLiesAt - 0.75);
    expect(attacker.hit).toBeNull();
  });

  it("gives the last blow to the one who fells its foe, hand to hand", () => {
    const won = planFight({ attacker: knight, defender: orc }, ANSWERED_KILL, first);
    expect(won.defender.strike!.blowLandsAt).toBeGreaterThan(ARRIVES);
    expect(won.attacker.strike!.at).toBeGreaterThan(won.defender.strike!.blowLandsAt);
    expect(won.defender.fall!.at).toBeCloseTo(won.attacker.strike!.blowLandsAt + HIT_BEAT);

    const lost = planFight({ attacker: knight, defender: orc }, REPELLED, first);
    expect(lost.defender.strike!.at).toBeGreaterThan(lost.attacker.strike!.blowLandsAt);
    expect(lost.attacker.fall!.at).toBeCloseTo(lost.defender.strike!.blowLandsAt + HIT_BEAT);
    expect(lost.attacker.walkHome).toBeNull();
  });

  it("shoots from its place, and has a dying foe answer before it falls", () => {
    const { attacker, defender } = planFight({ attacker: archer, defender: orc }, ANSWERED_KILL, first);
    expect([attacker.walkUp, defender.walkUp]).toEqual([null, null]);
    expect(attacker.strike).toMatchObject({ clip: "attack_2", at: TURN_SECONDS });
    expect(attacker.strike!.blowLandsAt).toBeCloseTo(TURN_SECONDS + 0.32 + 0.25);
    expect(defender.hit!.at).toBe(attacker.strike!.blowLandsAt);
    expect(defender.strike!.blowLandsAt).toBeGreaterThan(defender.hit!.at);
    expect(defender.fall!.at).toBeGreaterThan(defender.strike!.blowLandsAt);
  });

  it("brings a troop that can walk to the Archers that shot it", () => {
    const { attacker, defender } = planFight({ attacker: archer, defender: knight }, DRAW, first);
    expect(defender.walkUp!.at).toBeCloseTo(attacker.strike!.blowLandsAt + HIT_BEAT);
    expect(defender.strike!.at).toBe(defender.walkUp!.endsAt);
    expect(attacker.strike!.foeCameUp).toBe(0);
  });

  it("has Archers under attack shoot first, as the attacker arrives", () => {
    const { attacker, defender } = planFight({ attacker: knight, defender: archer }, DRAW, first);
    expect(defender.strike!.blowLandsAt).toBeGreaterThanOrEqual(attacker.walkUp!.endsAt);
    expect(attacker.strike!.at).toBeCloseTo(defender.strike!.blowLandsAt + HIT_BEAT);
  });

  it("walks our army up to a beast that ambushes it, which strikes first from its place", () => {
    const ambushed = fightOutcome({ before: 100, after: 60 }, { before: 100, after: 50 }, true);
    const { attacker, defender } = planFight({ attacker: orc, defender: knight }, ambushed, first);
    expect([attacker.walkUp, defender.walkUp?.at]).toEqual([null, 0]);
    expect(attacker.strike!.blowLandsAt).toBeGreaterThan(defender.walkUp!.endsAt);
    expect(defender.strike!.at).toBeCloseTo(attacker.strike!.blowLandsAt + HIT_BEAT);
  });

  const FIGHTERS = { knight, archer, orc, longBeast };
  const FIGHTS = { DRAW, UNANSWERED_KILL, ANSWERED_KILL, REPELLED, BOTH_DESTROYED };
  const PAIRS = Object.entries(FIGHTERS).flatMap(([a, attacker]) =>
    Object.entries(FIGHTERS).map(([d, defender]) => ({ name: `${a} against ${d}`, attacker, defender })),
  );

  it.each(PAIRS)("skips no walk, hit or fall in any outcome: $name", ({ attacker, defender }) => {
    for (const [name, fight] of nonEmpty(Object.entries(FIGHTS))) {
      const plan = planFight({ attacker, defender }, fight, first);
      const sides = [
        { mine: plan.attacker, timing: attacker, falls: fight.attackerFalls },
        { mine: plan.defender, timing: defender, falls: fight.defenderFalls },
      ];
      for (const { mine, timing, falls } of nonEmpty(sides)) {
        if (mine.strike && timing.walksUp) {
          const near = plan.attacker.walkUp ?? plan.defender.walkUp;
          expect(mine.strike.blowLandsAt, name).toBeGreaterThanOrEqual(near!.endsAt);
        }
        if (mine.blowTaken) expect(mine.hit?.at, name).toBe(mine.blowTaken.blowLandsAt);
        expect(mine.fall !== null, name).toBe(falls);
        if (mine.fall && mine.hit) expect(mine.fall.at, name).toBeGreaterThan(mine.hit.at);
        expect(mine.walkHome !== null, name).toBe(mine.walkUp !== null && !falls);
      }
      expect(plan.endsAt, name).toBeLessThan(4.5);
    }
  });

  it("plays each side's beats on its fighter in their order as the fight's clock runs, and lets each go in its turn", () => {
    const played: string[] = [];
    const fighter = (name: string, timing: FighterTiming): Fighter => ({
      timing: () => timing,
      faces: () => played.push(`${name} faces`),
      walkUp: () => played.push(`${name} walks up`),
      walkHome: () => played.push(`${name} walks home`),
      standAtHome: () => played.push(`${name} stands at home`),
      strike: (clip) => played.push(`${name} ${clip}`),
      struck: (isGreat) => played.push(`${name} ${isGreat ? "knocked back" : "struck"}`),
      flinch: () => played.push(`${name} hit`),
      fall: () => played.push(`${name} death`),
      fightOver: () => played.push(`${name} is free`),
    });
    const player = new FightPlayer(
      { attacker: fighter("knight", knight), defender: fighter("orc", orc) },
      ANSWERED_KILL,
      first,
    );
    player.update(0);
    expect(played).toEqual(["knight faces", "knight walks up", "orc faces"]);
    expect(player.holds("attacker")).toBe(true);
    for (let frame = 0; frame < 300; frame += 1) player.update(1 / 60);
    expect(played.slice(3)).toEqual([
      "orc attack",
      "knight knocked back",
      "knight hit",
      "knight attack",
      "orc knocked back",
      "orc hit",
      "orc death",
      "knight walks home",
      "orc is free",
      "knight is free",
    ]);
    expect([player.isOver, player.holds("attacker")]).toEqual([true, false]);
  });

  it("puts whoever still stands back in its place when the fight is broken off, and lets both go once", () => {
    const told: string[] = [];
    const fighter = (name: string, timing: FighterTiming): Fighter => ({
      ...silent(timing),
      standAtHome: () => told.push(`${name} stands at home`),
      fightOver: () => told.push(`${name} is free`),
    });
    const begun = () =>
      new FightPlayer({ attacker: fighter("knight", knight), defender: fighter("orc", orc) }, ANSWERED_KILL, first);
    const brokenOffAfter = (seconds: number) => {
      told.length = 0;
      const player = begun();
      player.update(seconds);
      player.breakOff();
      player.update(9);
      return [...told].sort();
    };
    const orcFalls = begun().plan.defender.fall!.at;
    const bothFree = ["knight is free", "orc is free"];
    expect(brokenOffAfter(0)).toEqual(bothFree);
    expect(brokenOffAfter(0.3)).toEqual([
      "knight is free",
      "knight stands at home",
      "orc is free",
      "orc stands at home",
    ]);
    expect(brokenOffAfter(orcFalls + 0.01)).toEqual(["knight is free", "knight stands at home", "orc is free"]);
    expect(brokenOffAfter(30)).toEqual(bothFree);
  });
});

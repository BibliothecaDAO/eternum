import { describe, expect, it } from "vitest";

import { FightPlayer, fightOutcome, type Fighter, type FighterTiming } from "./fight-choreography";

const ANSWER_BEAT_SECONDS = 0.3;
const FIGHT_SECONDS = 2;

const knight: FighterTiming = {
  reach: "melee",
  strikes: [
    { clip: "attack", blowAt: 0.32, seconds: 0.97 },
    { clip: "attack_2", blowAt: 1.12, seconds: 2.33 },
  ],
  hitSeconds: 0.97,
  fallLiesAt: 1.57,
};
const archer: FighterTiming = {
  reach: "ranged",
  strikes: [
    { clip: "attack", blowAt: 1.35, seconds: 1.87 },
    { clip: "attack_2", blowAt: 0.32, seconds: 1 },
  ],
  hitSeconds: 1.27,
  fallLiesAt: 1.63,
};
const orc: FighterTiming = {
  reach: "melee",
  strikes: [{ clip: "attack", blowAt: 0.97, seconds: 2.3 }],
  hitSeconds: 1.53,
  fallLiesAt: 1.7,
};
const longBeast: FighterTiming = {
  reach: "melee",
  strikes: [{ clip: "attack", blowAt: 0.8, seconds: 3.5 }],
  hitSeconds: 1.2,
  fallLiesAt: 2.3,
};
const first = () => 0;

const silent = (timing: FighterTiming): Fighter => ({
  timing,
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

  it("in a draw, the attacker strikes at once, the defender's blow lands a beat behind, and each takes the other's", () => {
    const plan = planFight({ attacker: knight, defender: knight }, DRAW, first);
    expect(plan.attacker.strike).toMatchObject({ clip: "attack", at: 0, rate: 1, blowLandsAt: 0.32 });
    expect(plan.defender.strike?.blowLandsAt).toBeCloseTo(0.32 + ANSWER_BEAT_SECONDS);
    expect(plan.defender.strike?.at).toBeCloseTo(ANSWER_BEAT_SECONDS);
    expect(plan.attacker.hit?.at).toBeCloseTo(0.62);
    expect(plan.defender.hit).toBeNull();
    expect([plan.attacker.fall, plan.defender.fall]).toEqual([null, null]);
  });

  it("brings a melee opener to its foe until the answer sends it home, the one who answers staying in its place", () => {
    const { attacker, defender } = planFight({ attacker: knight, defender: orc }, DRAW, first);
    expect(attacker.strike!.stepsIn!.meetsIn).toBeCloseTo(0.32);
    expect(attacker.strike!.stepsIn!.leavesIn).toBeCloseTo(defender.strike!.blowLandsAt);
    expect([defender.strike!.stepsIn, defender.strike!.foeStandsNear]).toEqual([null, true]);

    const unanswered = planFight({ attacker: knight, defender: orc }, UNANSWERED_KILL, first).attacker.strike!;
    expect(unanswered.stepsIn!.leavesIn).toBe(unanswered.stepsIn!.meetsIn);

    const shotAtFirst = planFight({ attacker: knight, defender: archer }, DRAW, first);
    expect(shotAtFirst.defender.strike!.stepsIn).toBeNull();
    expect(shotAtFirst.attacker.strike!.stepsIn!.meetsIn).toBeCloseTo(0.32);
  });

  it("lets a ranged defender fire first at a melee attacker, which answers a beat behind", () => {
    const plan = planFight({ attacker: knight, defender: archer }, DRAW, first);
    expect(plan.defender.strike).toMatchObject({ clip: "attack_2", at: 0, blowLandsAt: 0.32 });
    expect(plan.attacker.strike?.blowLandsAt).toBeCloseTo(0.62);
    expect(plan.defender.hit?.at).toBeCloseTo(0.62);
  });

  it("has a foe that ambushes strike first, even one that ambushes archers", () => {
    const ambushed = fightOutcome({ before: 100, after: 60 }, { before: 100, after: 50 }, true);
    const plan = planFight({ attacker: knight, defender: archer }, ambushed, first);
    expect(plan.attacker.strike).toMatchObject({ clip: "attack", at: 0, blowLandsAt: 0.32 });
    expect(plan.defender.strike?.blowLandsAt).toBeCloseTo(0.62);
  });

  it("drops a defender that deals nothing where the attacker's blow lands, without a swing of its own", () => {
    const plan = planFight({ attacker: knight, defender: knight }, UNANSWERED_KILL, first);
    expect(plan.defender.strike).toBeNull();
    expect(plan.defender.fall?.at).toBeCloseTo(0.32);
    expect(plan.attacker.hit).toBeNull();
  });

  it("lets a defender that dies answer first, and fall as its own blow lands", () => {
    const plan = planFight({ attacker: knight, defender: knight }, ANSWERED_KILL, first);
    expect(plan.defender.strike?.blowLandsAt).toBeCloseTo(0.62);
    expect(plan.defender.fall?.at).toBeCloseTo(0.62);
    expect(plan.attacker.hit?.at).toBeCloseTo(0.62);
  });

  it("drops an attacker the defender kills when the answer lands, and both when both die", () => {
    const repelled = planFight({ attacker: knight, defender: knight }, REPELLED, first);
    expect(repelled.attacker.fall?.at).toBeCloseTo(0.62);
    expect(repelled.defender.fall).toBeNull();
    const both = planFight({ attacker: knight, defender: knight }, BOTH_DESTROYED, first);
    expect([both.attacker.fall?.at, both.defender.fall?.at].map((at) => at?.toFixed(2))).toEqual(["0.62", "0.62"]);
  });

  it("drops an attacker that dies dealing nothing to a ranged defender as the arrow lands, unswung", () => {
    const plan = planFight(
      { attacker: knight, defender: archer },
      fightOutcome({ before: 40, after: 0 }, { before: 100, after: 100 }),
      first,
    );
    expect(plan.attacker.strike).toBeNull();
    expect(plan.attacker.fall?.at).toBeCloseTo(0.32);
  });

  it("starts the opening strike at once however long its clip, playing it faster to end within the fight", () => {
    const plan = planFight({ attacker: longBeast, defender: knight }, DRAW, first);
    expect(plan.attacker.strike?.at).toBe(0);
    expect(plan.attacker.strike?.endsAt).toBeCloseTo(FIGHT_SECONDS);
    expect(plan.endsAt).toBeLessThanOrEqual(FIGHT_SECONDS + 1e-9);
  });

  it("speeds a strike that winds up too long, and ends every fight, deaths included, within its length", () => {
    const plan = planFight({ attacker: knight, defender: orc }, ANSWERED_KILL, first);
    expect(plan.defender.strike?.rate).toBeGreaterThan(1);
    for (const fight of [DRAW, UNANSWERED_KILL, ANSWERED_KILL, REPELLED, BOTH_DESTROYED]) {
      for (const [attacker, defender] of [
        [knight, knight],
        [knight, archer],
        [archer, knight],
        [archer, orc],
        [longBeast, knight],
      ]) {
        expect(planFight({ attacker, defender }, fight, first).endsAt).toBeLessThanOrEqual(FIGHT_SECONDS + 1e-9);
      }
    }
  });

  it("plays each side's beats on its fighter at their moment as the fight's clock runs", () => {
    const played: string[] = [];
    const fighter = (name: string, timing: FighterTiming): Fighter => ({
      timing,
      strike: (clip) => played.push(`${name} ${clip}`),
      struck: (isGreat) => played.push(`${name} ${isGreat ? "knocked back" : "struck"}`),
      flinch: () => played.push(`${name} hit`),
      fall: () => played.push(`${name} death`),
    });
    const player = new FightPlayer(
      { attacker: fighter("attacker", knight), defender: fighter("defender", knight) },
      REPELLED,
      first,
    );
    player.update(0);
    expect(played).toEqual(["attacker attack"]);
    player.update(0.31);
    expect(played).toEqual(["attacker attack", "defender attack"]);
    player.update(0.32);
    expect(played).toEqual([
      "attacker attack",
      "defender attack",
      "defender knocked back",
      "attacker knocked back",
      "attacker death",
    ]);
  });
});

import type { Object3D } from "three";

import type { StepIn } from "./fight-choreography";

export const STEP_IN = 0.85;
const STEPS_IN_WITHIN = 0.25;
const STEPS_BACK_WITHIN = 0.35;
const CONTACT_HELD_FOR = 0.06;
const PUSHED_BACK = 0.17;
const PUSHED_FOR = 0.06;
const RECOVERS_FOR = 0.24;

export class FightMotion {
  private readonly parts: { part: Object3D; restsAt: number }[];
  private step: (StepIn & { age: number }) | null = null;
  private pushAge: number | null = null;
  private heldFor = 0;
  private standsForward = 0;

  constructor(private readonly figure: Object3D) {
    this.parts = figure.children.map((part) => ({ part, restsAt: part.position.z }));
  }

  get forward(): number {
    return this.standsForward;
  }

  stepIn(step: StepIn): void {
    this.step = { ...step, age: 0 };
  }

  struck(isGreat: boolean): void {
    this.heldFor = CONTACT_HELD_FOR;
    if (isGreat) this.pushAge = 0;
  }

  update(deltaSeconds: number): number {
    const held = Math.min(this.heldFor, deltaSeconds);
    this.heldFor -= held;
    const runs = deltaSeconds - held;
    if (!this.step && this.pushAge === null) return runs;
    this.standsForward = STEP_IN * this.stepped(runs) - PUSHED_BACK * this.pushed(runs);
    const inFigure = this.standsForward / this.figure.scale.z;
    for (const { part, restsAt } of this.parts) part.position.z = restsAt + inFigure;
    return runs;
  }

  private stepped(seconds: number): number {
    if (!this.step) return 0;
    const { age, meetsIn, leavesIn } = this.step;
    const now = age + seconds;
    this.step.age = now;
    if (age < meetsIn && now >= meetsIn) this.heldFor = CONTACT_HELD_FOR;
    if (now <= leavesIn) return eased(1 - (meetsIn - now) / Math.min(STEPS_IN_WITHIN, meetsIn));
    const back = eased((now - leavesIn) / STEPS_BACK_WITHIN);
    if (back === 1) this.step = null;
    return 1 - back;
  }

  private pushed(seconds: number): number {
    if (this.pushAge === null) return 0;
    this.pushAge += seconds;
    if (this.pushAge <= PUSHED_FOR) return this.pushAge / PUSHED_FOR;
    const recovered = eased((this.pushAge - PUSHED_FOR) / RECOVERS_FOR);
    if (recovered === 1) this.pushAge = null;
    return 1 - recovered;
  }
}

const eased = (share: number): number => {
  const kept = Math.min(1, Math.max(0, share));
  return kept * kept * (3 - 2 * kept);
};

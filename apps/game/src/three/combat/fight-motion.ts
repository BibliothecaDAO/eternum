import { type Object3D, Quaternion, Vector3 } from "three";

const CONTACT_HELD_FOR = 0.06;
const PUSHED_BACK = 0.17;
const PUSHED_FOR = 0.06;
const RECOVERS_FOR = 0.24;
const LEAVES_WITHIN = 0.25;

interface Step {
  forward?: number;
  heading?: number;
  seconds: number;
}

export class FightMotion {
  private readonly parts: { part: Object3D; place: Vector3; turn: Quaternion }[];
  private readonly steps: (Step & { then?: () => void })[] = [];
  private pushAge: number | null = null;
  private heldFor = 0;
  private walked = 0;
  private heading = 0;
  private push = 0;

  constructor(private readonly figure: Object3D) {
    this.parts = figure.children.map((part) => ({
      part,
      place: part.position.clone(),
      turn: part.quaternion.clone(),
    }));
  }

  get forward(): number {
    return this.walked - this.push;
  }

  go(steps: readonly Step[], then?: () => void): void {
    steps.forEach((step, index) => this.steps.push({ ...step, then: index === steps.length - 1 ? then : undefined }));
  }

  turnFrom(heading: number, seconds: number): void {
    this.heading = shortestTurn(heading + this.heading);
    this.place();
    this.go([{ heading: 0, seconds }]);
  }

  leave(): void {
    if (this.walked === 0 && this.heading === 0 && this.steps.length === 0) return;
    this.heading = shortestTurn(this.heading);
    this.steps.length = 0;
    this.go([{ forward: 0, heading: 0, seconds: LEAVES_WITHIN }]);
  }

  standAtHome(): void {
    this.steps.length = 0;
    this.pushAge = null;
    this.heldFor = this.walked = this.heading = this.push = 0;
    this.place();
  }

  meets(): void {
    this.heldFor = CONTACT_HELD_FOR;
  }

  struck(isGreat: boolean): void {
    this.heldFor = CONTACT_HELD_FOR;
    if (isGreat) this.pushAge = 0;
  }

  update(deltaSeconds: number): number {
    const held = Math.min(this.heldFor, deltaSeconds);
    this.heldFor -= held;
    const runs = deltaSeconds - held;
    if (this.steps.length === 0 && this.pushAge === null) return runs;
    this.takeSteps(runs);
    this.push = PUSHED_BACK * this.pushed(runs);
    this.place();
    return runs;
  }

  private takeSteps(seconds: number): void {
    let left = seconds;
    while (this.steps.length > 0) {
      const step = this.steps[0];
      const share = step.seconds > left ? left / step.seconds : 1;
      if (step.forward !== undefined) this.walked += (step.forward - this.walked) * share;
      if (step.heading !== undefined) this.heading += (step.heading - this.heading) * share;
      if (share < 1) {
        step.seconds -= left;
        return;
      }
      left -= step.seconds;
      this.steps.shift();
      step.then?.();
    }
  }

  private place(): void {
    TURN.setFromAxisAngle(UP, this.heading);
    const inFigure = this.forward / this.figure.scale.z;
    for (const { part, place, turn } of this.parts) {
      part.position.copy(place).applyQuaternion(TURN);
      part.position.z += inFigure;
      part.quaternion.copy(turn).premultiply(TURN);
    }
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

const UP = new Vector3(0, 1, 0);
const TURN = new Quaternion();

const shortestTurn = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

const eased = (share: number): number => {
  const kept = Math.min(1, Math.max(0, share));
  return kept * kept * (3 - 2 * kept);
};

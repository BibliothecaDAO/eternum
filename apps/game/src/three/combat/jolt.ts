import type { Object3D } from "three";

import { useWorldAppearanceStore } from "@/hooks/store/use-world-appearance-store";

const JOLT_BACK = 0.18;
const PUSHED_FOR = 0.05;
const RETURNS_FOR = 0.2;

export class Jolt {
  private readonly parts: { part: Object3D; restsAt: number }[];
  private age = Infinity;

  constructor(private readonly figure: Object3D) {
    this.parts = figure.children.map((part) => ({ part, restsAt: part.position.z }));
  }

  start(): void {
    if (!useWorldAppearanceStore.getState().reducedMotion) this.age = 0;
  }

  update(deltaSeconds: number): void {
    if (this.age > PUSHED_FOR + RETURNS_FOR) return;
    this.age += deltaSeconds;
    const back = (JOLT_BACK * pushedShare(this.age)) / this.figure.scale.z;
    for (const { part, restsAt } of this.parts) part.position.z = restsAt - back;
  }
}

const pushedShare = (age: number): number =>
  age < PUSHED_FOR ? age / PUSHED_FOR : Math.max(0, 1 - (age - PUSHED_FOR) / RETURNS_FOR);

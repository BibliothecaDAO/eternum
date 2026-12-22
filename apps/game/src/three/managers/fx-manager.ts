import { formatExact } from "@bibliothecadao/types";
import { type Camera, Vector3 } from "three";

import type { HudLook } from "../ui/hud-look";
import { fainter, row, text, type UiBox } from "../ui/ui-node";
import { WorldWords } from "../world-words";

const RISES_FOR = 1.5;
const FADES_FOR = 0.5;
const APPEARS_BY = 0.15;
const EDGE = 6;
const RISE = new Vector3(1.2, 2, 0);
const DRIFT = new Vector3(0.3, 0.5, 0);

interface TroopChange {
  diff: number;
  from: Vector3;
  age: number;
}

const goneShare = (age: number): number => Math.max(age - RISES_FOR, 0) / FADES_FOR;

const strengthAt = (age: number): number => Math.min(1, age / APPEARS_BY, 1 - goneShare(age));

const placeAt = ({ from, age }: TroopChange): Vector3 =>
  from
    .clone()
    .addScaledVector(RISE, Math.min(age / RISES_FOR, 1))
    .addScaledVector(DRIFT, goneShare(age));

const troopChangeFace =
  ({ diff, age }: TroopChange) =>
  ({ type, tone }: HudLook): UiBox => {
    const words = diff > 0 ? `+${formatExact(diff)}` : `-${formatExact(-diff)}`;
    const strength = strengthAt(age);
    const edge = { color: fainter(tone.ground, strength), radius: EDGE };
    const letters = { ...type.hero, glow: [edge, edge] };
    return row([text(words, letters, fainter(diff > 0 ? tone.good : tone.bad, strength))], {
      element: { tag: "span", attributes: { "data-troop-change": "" } },
    });
  };

export class FXManager {
  private readonly words = new WorldWords();
  private readonly changes = new Map<string, TroopChange>();
  private visible = true;
  private played = 0;

  public setVisible(visible: boolean): void {
    this.visible = visible;
    if (!visible) this.words.clear();
  }

  public update(deltaTime: number, camera: Camera): void {
    for (const [key, change] of this.changes) {
      change.age += deltaTime;
      if (goneShare(change.age) >= 1) this.end(key);
      else if (this.visible) this.words.say(key, placeAt(change), troopChangeFace(change));
    }
    this.words.follow(camera);
  }

  public playTroopDiffFx(diff: number, x: number, y: number, z: number): void {
    if (diff === 0) return;
    this.played += 1;
    this.changes.set(`troops:${this.played}`, { diff, from: new Vector3(x, y, z), age: 0 });
  }

  public clear(): void {
    this.changes.clear();
    this.words.clear();
  }

  public destroy(): void {
    this.changes.clear();
    this.words.dispose();
  }

  private end(key: string): void {
    this.changes.delete(key);
    this.words.drop(key);
  }
}

import { formatExact, type ID } from "@bibliothecadao/types";
import { type Camera, Vector3 } from "three";

import { lookNow } from "../game-ui/look-now";
import type { HudLook } from "../ui/hud-look";
import { kitOf } from "../ui/ui-kit";
import { sizeWithin } from "../ui/ui-layout";
import type { UiBox } from "../ui/ui-node";
import { WorldWords } from "../world-words";

const RISES_FOR = 1.5;
const FADES_FOR = 0.5;
const APPEARS_BY = 0.15;
const OVER_TOKEN = 76;
const CLIMB = 14;

export interface TroopNumberPlace {
  mine: boolean;
  at: Vector3;
}

interface TroopChange extends TroopNumberPlace {
  diff: number;
  age: number;
}

export interface FightLoss {
  blow(): void;
  over(): void;
}

const goneShare = (age: number): number => Math.max(age - RISES_FOR, 0) / FADES_FOR;

const strengthAt = (age: number): number => Math.min(1, age / APPEARS_BY, 1 - goneShare(age));

const liftAt = (age: number): number => OVER_TOKEN + CLIMB * Math.min(age / RISES_FOR, 1);

const tintOf = ({ diff, mine }: TroopChange) => (!mine ? "ink" : diff > 0 ? "good" : "bad");

const troopChangeFace =
  (change: TroopChange) =>
  (look: HudLook): UiBox => {
    const { diff, age } = change;
    const words = diff > 0 ? `+${formatExact(diff)}` : `-${formatExact(-diff)}`;
    return {
      ...kitOf(look).floating(words, tintOf(change), { strength: strengthAt(age) }),
      element: { tag: "span", attributes: { "data-troop-change": "" } },
    };
  };

export const troopChangeReach = (): number =>
  liftAt(RISES_FOR) + sizeWithin(kitOf(lookNow()).floating("0", "bad"), Infinity).height / 2;

export class FXManager {
  private readonly words = new WorldWords();
  private readonly changes = new Map<string, TroopChange>();
  private readonly toldByFights = new Map<ID, { fights: number; loss: number }>();
  private visible = true;

  public setVisible(visible: boolean): void {
    this.visible = visible;
    if (!visible) this.words.clear();
  }

  public update(deltaTime: number, camera: Camera): void {
    for (const [key, change] of this.changes) {
      change.age += deltaTime;
      if (goneShare(change.age) >= 1) this.end(key);
      else if (this.visible) this.words.say(key, change.at, troopChangeFace(change), liftAt(change.age));
    }
    this.words.follow(camera);
  }

  public playTroopDiffFx(entityId: ID, diff: number, place: TroopNumberPlace): void {
    this.raise(entityId, diff + this.takeFromFights(entityId, -diff), place);
  }

  public fightTells(entityId: ID, loss: number, place: TroopNumberPlace): FightLoss {
    const told = this.toldByFights.get(entityId) ?? { fights: 0, loss: 0 };
    this.toldByFights.set(entityId, told);
    told.fights += 1;
    told.loss += loss;
    return {
      blow: () => this.raise(entityId, -loss, place),
      over: () => {
        told.fights -= 1;
        if (told.fights === 0) this.toldByFights.delete(entityId);
      },
    };
  }

  public clear(): void {
    this.toldByFights.clear();
    this.changes.clear();
    this.words.clear();
  }

  public destroy(): void {
    this.changes.clear();
    this.words.dispose();
  }

  private takeFromFights(entityId: ID, lost: number): number {
    const told = this.toldByFights.get(entityId);
    if (!told || lost <= 0) return 0;
    const taken = Math.min(told.loss, lost);
    told.loss -= taken;
    return taken;
  }

  private raise(entityId: ID, diff: number, { mine, at }: TroopNumberPlace): void {
    if (diff === 0) return;
    const key = `troops:${entityId}`;
    const shown = this.changes.get(key);
    const sameMoment = shown?.age === 0 ? shown.diff : 0;
    this.changes.set(key, { diff: sameMoment + diff, mine, at: at.clone(), age: 0 });
  }

  private end(key: string): void {
    this.changes.delete(key);
    this.words.drop(key);
  }
}

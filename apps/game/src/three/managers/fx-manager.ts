import { formatExact, type ID } from "@bibliothecadao/types";
import { type Camera, Vector3 } from "three";

import type { Rect } from "../map-plates/map-plate-layout";
import type { HudLook } from "../ui/hud-look";
import { kitOf } from "../ui/ui-kit";
import type { UiBox } from "../ui/ui-node";
import { WorldWords } from "../world-words";

const RISES_FOR = 1.5;
const FADES_FOR = 0.5;
const APPEARS_BY = 0.15;
const CLIMB = 14;

export interface TroopNumberPlace {
  mine: boolean;
  at: Vector3;
}

interface TroopChange extends TroopNumberPlace {
  diff: number;
  age: number;
}

export interface FoughtTroops {
  before: number;
  after: number;
}

interface FightsOfOne {
  fights: number;
  loss: number;
  awaitedBlows: FoughtTroops[];
}

export interface FightLoss {
  blow(step: Readonly<Vector3>): void;
  over(): void;
}

const goneShare = (age: number): number => Math.max(age - RISES_FOR, 0) / FADES_FOR;

const strengthAt = (age: number): number => Math.min(1, age / APPEARS_BY, 1 - goneShare(age));

const liftAt = (age: number): number => CLIMB * Math.min(age / RISES_FOR, 1);

const tintOf = ({ diff, mine }: TroopChange) => (mine && diff > 0 ? "good" : "ink");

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

export class FXManager {
  private readonly words: WorldWords;
  private readonly changes = new Map<string, TroopChange>();
  private readonly toldByFights = new Map<ID, FightsOfOne>();
  private visible = true;

  constructor(platesOnScreen: () => readonly Rect[] = () => []) {
    this.words = new WorldWords("losses", platesOnScreen);
  }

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

  public troopsBeforeBlow(entityId: ID): FoughtTroops | undefined {
    return this.toldByFights.get(entityId)?.awaitedBlows[0];
  }

  public fightTells(entityId: ID, troops: FoughtTroops, place: TroopNumberPlace): FightLoss {
    const loss = troops.before - troops.after;
    const told = this.toldByFights.get(entityId) ?? { fights: 0, loss: 0, awaitedBlows: [] };
    this.toldByFights.set(entityId, told);
    told.fights += 1;
    told.loss += loss;
    told.awaitedBlows.push(troops);
    const blowLanded = () => {
      told.awaitedBlows = told.awaitedBlows.filter((awaited) => awaited !== troops);
    };
    return {
      blow: (step) => {
        blowLanded();
        this.raise(entityId, -loss, { ...place, at: place.at.clone().add(step) });
      },
      over: () => {
        blowLanded();
        if (troops.after === 0) this.end(`troops:${entityId}`);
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

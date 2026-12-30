import { formatExact, type ID } from "@bibliothecadao/types";
import { type Camera, Vector3 } from "three";

import type { Rect } from "../map-plates/map-plate-layout";
import { lossTint, type HudLook } from "../ui/hud-look";
import { kitOf } from "../ui/ui-kit";
import type { UiBox } from "../ui/ui-node";
import { type WordMotion, WorldWords } from "../world-words";

const RISES_FOR = 1.5;
const FADES_FOR = 0.5;
const IMPACT_SECONDS = 0.3;
const HEAVY_LOSS = 2_000;

export interface TroopNumberPlace {
  mine: boolean;
  at: Vector3;
}

interface TroopChange extends TroopNumberPlace {
  startingCounts: Map<number | undefined, number>;
  diff: number;
  age: number;
  impact: number;
  motion: WordMotion;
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

function moveNumber({ age, motion, impact }: TroopChange, still: boolean): void {
  motion.strength = 1 - goneShare(age);
  if (still) {
    motion.lift = 0;
    motion.scale = 1;
    return;
  }
  const time = Math.min(1, age / RISES_FOR);
  const strike = Math.min(1, age / IMPACT_SECONDS);
  motion.lift = (14 + 20 * impact) * time * (2 - time);
  motion.scale = 1 + (0.2 + 0.2 * impact) * (1 - strike) ** 2 * Math.cos(2 * Math.PI * strike);
}

function troopTint(look: HudLook, { diff, mine, startingCounts }: TroopChange) {
  if (diff > 0) return mine ? look.tone.good : look.tone.ink;
  let before = 0;
  for (const count of startingCounts.values()) before += count;
  return lossTint(-diff / before);
}

const troopChangeFace =
  (change: TroopChange) =>
  (look: HudLook): UiBox => {
    const { diff, impact } = change;
    const words = diff > 0 ? `+${formatExact(diff)}` : `-${formatExact(-diff)}`;
    const tint = troopTint(look, change);
    const size = Math.round(16 + impact * (look.phone ? 12 : 16));
    return {
      ...kitOf(look).floating(words, tint, { size }),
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

  public update(deltaTime: number, camera: Camera, reducedMotion: boolean): void {
    for (const [key, change] of this.changes) {
      change.age += deltaTime;
      if (goneShare(change.age) >= 1) this.end(key);
      else if (this.visible) {
        moveNumber(change, reducedMotion);
        if (!this.words.has(key)) this.words.say(key, change.at, troopChangeFace(change), change.motion);
      }
    }
    this.words.follow(camera);
  }

  public playTroopDiffFx(
    entityId: ID,
    { before, after, slot }: FoughtTroops & { slot?: number },
    place: TroopNumberPlace,
  ): void {
    const diff = after - before;
    const told = this.takeFromFights(entityId, -diff);
    this.raise(entityId, diff + told, before - told, place, slot);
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
        this.raise(entityId, -loss, troops.before, { ...place, at: place.at.clone().add(step) });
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

  private raise(entityId: ID, diff: number, before: number, { at, mine }: TroopNumberPlace, slot?: number): void {
    if (diff === 0) return;
    const key = `troops:${entityId}`;
    const shown = this.changes.get(key);
    const sameMoment = shown?.age === 0 ? shown : undefined;
    const total = (sameMoment?.diff ?? 0) + diff;
    this.end(key);
    if (!total) return;
    const startingCounts = sameMoment?.startingCounts ?? new Map<number | undefined, number>();
    if (!startingCounts.has(slot)) startingCounts.set(slot, before);
    this.changes.set(key, {
      diff: total,
      startingCounts,
      mine,
      at: at.clone(),
      age: 0,
      impact: Math.sqrt(Math.min(1, Math.max(0, -total) / HEAVY_LOSS)),
      motion: { lift: 0, scale: 1, strength: 1 },
    });
  }

  private end(key: string): void {
    this.changes.delete(key);
    this.words.drop(key);
  }
}

import { gameLayers, openGameView } from "@/three/game-ui/game-layers";
import { sizeWithin } from "@/three/ui/ui-layout";
import { image, stack, type UiBox, type UiMove } from "@/three/ui/ui-node";
import type { UiViewStyle } from "@/three/ui/ui-view";
import { FELT_CENTER } from "@bibliothecadao/eternum";
import type { HexPosition, ID } from "@bibliothecadao/types";
import { Camera, type Ray, Vector3 } from "three";

import { hasFallen, letAllFallenGo, letFallenGo, tellFallen } from "../combat/fallen-fighters";
import { areFightFiguresHeld, useFightHoldStore } from "../combat/fight-hold";
import { ARMY_MODEL_TOP, ARMY_PLATE_HEIGHT } from "../constants/army-constants";
import { FOE_POINTERS } from "../constants/kit-pictures";
import { HEX_SIZE } from "../constants/scene-constants";
import { PLATE_CLEARANCE } from "../managers/structure-visible-presentation";
import { getWorldPositionForHex } from "../utils";
import { hudColumnPartRects, hudColumnRects, openMapArea } from "../utils/labels/hud-clearance";
import { useFoeBlockStore, type FoeBlock } from "./foe-block";
import { placeFoeBlock, type FoeBlockPlace, type StandingUnit } from "./foe-block-place";
import { placeAtArmy, placeAtPlace, type KeyWay } from "./map-key-place";
import { useMapKeyStore, type MapKey } from "./map-keys";
import {
  placePlates,
  type OrderLineAsk,
  type PlateSpot,
  type PlateThing,
  type Rect,
  type Size,
} from "./map-plate-layout";
import { isLastToFall, type MapPlate, plateAtZero, standsAtFeet } from "./map-plate-model";

/**
 * What a manager hands the layer for one of its things: where its token stands in the world (its label point, right
 * above it), and what its plate says.
 */
export interface MapPlateInput {
  entityId: ID;
  position: Vector3;
  plate: MapPlate;
}

/** One manager's view of the layer: its own things, keyed by entity id. */
export interface MapPlateScope {
  setLabel(input: MapPlateInput): void;
  /** Moves a thing's label as it stands, saying the same: a marching army each frame. A thing with none has none. */
  setPosition(entityId: ID, position: Vector3): void;
  setPlaceWithoutLabel(entityId: ID, position: Vector3): void;
  removeLabel(entityId: ID): void;
  removeMany(entityIds: Iterable<ID>): void;
  /** Keeps only the plates whose thing is still placed: the reconcile that hides a model hides its plate too. */
  retainOnly(entityIds: Iterable<ID>): void;
  clear(): void;
  /** Opens this thing's plate: the pointer is on its tile. */
  setHover(entityId: ID): void;
  clearHover(): void;
  dispose(): void;
}

export type LabelView = "token" | "number" | "dot" | "open";

export interface MapLabelDrawing {
  style: UiViewStyle;
  faceOf(plate: MapPlate, view: LabelView, selected: boolean): UiBox;
  isHidden(): boolean;
  hasDetailsOpen(): boolean;
}

interface LabelFace {
  face: UiBox;
  size: Size;
}

interface PlateEntry {
  key: string;
  entityId: ID;
  plate: MapPlate;
  says: string;
  position: Vector3;
  faces: Map<string, LabelFace>;
  afterBlow?: MapPlate | "gone";
}

interface Standing {
  position: Vector3;
  plate: Pick<MapPlate, "kind">;
}

interface UnitOnScreen {
  entry: PlateEntry;
  rect: Rect;
}

interface WholeUnitOnScreen extends UnitOnScreen {
  label: Rect;
}

/** How much a thing's place is worth: yours, then what threatens you. */
const RELATION_PRIORITY = { own: 60, enemy: 40, ally: 30, neutral: 10 } as const;
const KIND_PRIORITY = { army: 8, structure: 5 } as const;

const RELAYOUT_MS = 500;
const UNIT_REACH = 0.42;
const UNIT_HALF_WIDTH = { army: 0.42, structure: 0.84 } as const;
type CountView = Exclude<LabelView, "open">;
const COUNT_VIEWS: readonly { view: CountView; fromTileWidth: number }[] = [
  { view: "token", fromTileWidth: 104 },
  { view: "number", fromTileWidth: 50 },
  { view: "dot", fromTileWidth: 0 },
];
const TILE_WIDTH_TO_COME_BACK = 2;
const NEXT_ROW = 1.5;
const TILE_SIDE_END = 0.5;
const ROOM_IN_TILE = 2;
const ROOM_TO_COME_BACK = 4;
const FREE_FROM = { army: 0.3, structure: 0.55 } as const satisfies Record<MapPlate["kind"], number>;
const LEAST_TOP_WITH_A_FACE = 1;
const FIGHT_MARGIN = 12;
const POINTER = { width: 16, height: 8 } as const;
const FIGHT_PIECES = ["ownTag", "line", "tag", "key"] as const;
/** The HUD's bar across the top of the screen: the order line stays under it. */
const SCREEN_TOP = 56;
/** The float error of a ray aimed exactly at a model's edge: that edge still holds. */
const ROUNDING = 1e-9;
/**
 * A thing's outline as the pointer meets it: half its breadth, and how far its label point stands over the model's top.
 * An army is half a tile wide, up to the tallest army as drawn; a structure stands across its tile, up to its roof. The
 * ground seen between a model's top and its token is the tile behind, and the token takes no pointer (owner,
 * 2026-10-20: "we click the tile and that's it"), so neither belongs to the thing (owner, 2026-10-27: "right clicking
 * here I'd expect the army to move").
 */
interface Outline {
  halfWidth: number;
  overTop: number;
}
const OUTLINES: Record<MapPlate["kind"], Outline> = {
  army: { halfWidth: 0.5, overTop: ARMY_PLATE_HEIGHT - ARMY_MODEL_TOP },
  structure: { halfWidth: (HEX_SIZE * Math.sqrt(3)) / 2, overTop: PLATE_CLEARANCE },
};

interface PlaceInTile {
  foot: { x: number; y: number };
  highest: number;
  isNarrower: boolean;
}

export class MapPlateLayer {
  private readonly shown: ReturnType<typeof openGameView>;
  private readonly entries = new Map<string, PlateEntry>();
  private readonly placesWithoutLabel = new Map<string, Vector3>();
  private spots = new Map<string, PlateSpot>();
  private hovered: string | null = null;
  private selected: ID | null = null;
  /** The hovered thing as it was selected: it rests until the pointer leaves it, and opens on the next hover. */
  private restingHover: string | null = null;
  /** A thing hovered whose plate the layout could not open clear of the others: it stays its token. */
  private closed = new Set<string>();
  private orderLineAsk: OrderLineAsk | null = null;
  private orderLineAt: { x: number; y: number } | null = null;
  private drawnSize: { width: number; height: number } | null = null;
  private readonly drawn = new Camera();
  private visible = true;
  private hidden = false;
  private detailsOpen = false;
  private contentDirty = true;
  private layoutDirty = true;
  private lastViewport = "";
  private lastLayoutAt = -Infinity;
  private readonly point = new Vector3();
  private readonly look = new Vector3();
  private countView: CountView = "token";
  private takenTiles: ReadonlySet<string> = new Set();
  private countViews: ReadonlyMap<string, CountView> = new Map();
  private readonly fightShown: ReturnType<typeof openGameView>;
  private fight: FoeBlock | null = null;
  private fightAt: (FoeBlockPlace & { of: string }) | null = null;
  private fightTaken: readonly Rect[] = [];
  private readonly keyShown: ReturnType<typeof openGameView>;
  private readonly keyWays = new Map<string, KeyWay>();
  private isBusy: (entityId: ID) => boolean = () => false;
  private isKeyAwaited = false;
  private isKeyStanding = false;
  private readonly stopFollowingKey: () => void;
  private readonly stopFollowingFight: () => void;
  private readonly stopFollowingHolds: () => void;

  constructor(private readonly drawing: MapLabelDrawing) {
    this.shown = openGameView("labels", drawing.style);
    this.fightShown = openGameView("labels", drawing.style);
    this.keyShown = openGameView("labels", drawing.style);
    this.stopFollowingKey = useMapKeyStore.subscribe(() => this.invalidate());
    this.fight = useFoeBlockStore.getState().block;
    this.stopFollowingFight = useFoeBlockStore.subscribe(({ block }) => {
      this.fight = block;
      this.invalidate();
    });
    this.stopFollowingHolds = useFightHoldStore.subscribe(() => {
      this.tellWhatBlowsDid();
      this.invalidate();
    });
  }

  public setVisible(visible: boolean): void {
    if (this.visible === visible) return;
    this.visible = visible;
    this.layoutDirty = true;
    this.show();
    if (visible) return;
    this.clearFight();
    this.clearKey();
  }

  public followMoves(isBusy: (entityId: ID) => boolean): void {
    this.isBusy = isBusy;
  }

  public createScope(namespace: string): MapPlateScope {
    const keyOf = (entityId: ID) => `${namespace}:${entityId}`;
    const ownKeys = () =>
      [...this.entries.keys(), ...this.placesWithoutLabel.keys()].filter((key) => key.startsWith(`${namespace}:`));
    return {
      setLabel: (input) => this.setEntry(keyOf(input.entityId), input),
      setPosition: (entityId, position) => this.moveEntry(keyOf(entityId), position),
      setPlaceWithoutLabel: (entityId, position) => {
        this.placesWithoutLabel.set(keyOf(entityId), position.clone());
        this.layoutDirty = true;
      },
      removeLabel: (entityId) => this.leave([keyOf(entityId)]),
      removeMany: (entityIds) => this.leave([...entityIds].map(keyOf)),
      retainOnly: (entityIds) => {
        const keep = new Set([...entityIds].map(keyOf));
        this.leave(ownKeys().filter((key) => !keep.has(key)));
      },
      clear: () => this.removeEntries(ownKeys()),
      setHover: (entityId) => this.setHovered(keyOf(entityId)),
      clearHover: () => {
        if (this.hovered?.startsWith(`${namespace}:`)) this.setHovered(null);
      },
      dispose: () => this.removeEntries(ownKeys()),
    };
  }

  /**
   * Where the map's order line goes for the tile under the pointer (`ask.at`, on screen): beside the tile, clear of the
   * opened plates; the tokens under it step aside until it goes (null). Null when no frame was laid out yet.
   */
  public placeOrderLine(ask: OrderLineAsk | null): { x: number; y: number } | null {
    this.orderLineAsk = ask;
    this.layoutDirty = true;
    if (this.drawnSize) this.layout(this.drawnSize.width, this.drawnSize.height);
    return ask && this.orderLineAt;
  }

  /**
   * The selected thing's token is ringed in gold, and goes back to rest: its detail is the HUD's panel, so its plate
   * opens only while it is hovered, as any thing's (owner, 20 October 2026: "on select it goes back to the rest state
   * and we just open up a detail panel"). Selected under the pointer, it rests too, until the pointer leaves it.
   */
  public setSelected(entityId: ID | null): void {
    if (this.selected === entityId) return;
    this.selected = entityId;
    const hovered = this.hovered === null ? undefined : this.entries.get(this.hovered);
    if (entityId !== null && hovered?.entityId === entityId) this.restingHover = this.hovered;
    this.invalidate();
  }

  public update(camera: Camera, width: number, height: number): void {
    const hidden = this.drawing.isHidden();
    const detailsOpen = this.drawing.hasDetailsOpen();
    if (hidden !== this.hidden || detailsOpen !== this.detailsOpen) {
      this.hidden = hidden;
      this.detailsOpen = detailsOpen;
      this.contentDirty = true;
    }
    const viewport = `${width}x${height}`;
    const now = performance.now();
    camera.updateMatrixWorld();
    if (
      !this.contentDirty &&
      !this.layoutDirty &&
      !this.isKeyAwaited &&
      viewport === this.lastViewport &&
      this.drawn.matrixWorld.equals(camera.matrixWorld) &&
      this.drawn.projectionMatrix.equals(camera.projectionMatrix) &&
      now - this.lastLayoutAt < RELAYOUT_MS
    )
      return;
    this.lastViewport = viewport;
    this.drawn.matrixWorld.copy(camera.matrixWorld);
    this.drawn.matrixWorldInverse.copy(camera.matrixWorldInverse);
    this.drawn.projectionMatrix.copy(camera.projectionMatrix);
    this.lastLayoutAt = now;
    this.drawnSize = { width, height };
    this.layout(width, height);
  }

  public platesOnScreen(): Rect[] {
    return [...this.entries.values()].flatMap((entry) => {
      const spot = this.drawnSpotOf(entry);
      return spot ? [{ ...spot, ...this.faceOf(entry, this.viewOf(entry)).size }] : [];
    });
  }

  private drawnSpotOf(entry: PlateEntry): { x: number; y: number } | null {
    const spot = this.spots.get(entry.key);
    if (!spot || spot.shape === "none" || (spot.shape === "token" && spot.yields)) return null;
    return this.stepsAsideForFight(entry, spot) ? null : { x: spot.x, y: spot.y };
  }

  public unitsOnScreen(): Rect[] {
    if (!this.drawnSize) return [];
    const { width: pageWidth, height: pageHeight } = this.drawnSize;
    return this.unitsOnScreenOf(pageWidth, pageHeight).map(({ rect }) => rect);
  }

  private unitsOnScreenOf(pageWidth: number, pageHeight: number): UnitOnScreen[] {
    return this.onScreen(pageWidth, pageHeight).map(({ entry, x, y }) => {
      const { width, height } = this.faceOf(entry, this.restViewOf(entry)).size;
      if (!standsAtFeet(entry.plate)) return { entry, rect: { x: x - width / 2, y: y - height, width, height } };
      const { foot, halfWidth, above } = this.standingOn(entry, pageWidth, pageHeight);
      const left = Math.min(x - width / 2, foot.x - halfWidth);
      const top = foot.y - above;
      return { entry, rect: { x: left, y: top, width: Math.max(width, halfWidth * 2), height: y - top } };
    });
  }

  public armyTokenHeight(entityId: ID): number | null {
    const entry = this.entries.get(`army:${entityId}`);
    return entry ? this.faceOf(entry, this.restViewOf(entry)).size.height : null;
  }

  /**
   * The label point of the thing the ray meets first (map labels, owner 2026-10-27: "at a certain zoom level I cant get
   * the hover modal"): the pointer on a model is on its thing at every zoom, not on the tile behind the model, and the
   * pointer over the model, on the ground it shows there, is on that ground's tile (`OUTLINES`). Null where the ray
   * meets none.
   */
  public thingHitBy(ray: Ray): Vector3 | null {
    let nearest: { distance: number; position: Vector3 } | null = null;
    for (const { position, plate } of this.entries.values()) {
      const distance = outlineHit(ray, position, OUTLINES[plate.kind]);
      if (distance !== null && (nearest === null || distance < nearest.distance)) nearest = { distance, position };
    }
    return nearest?.position ?? null;
  }

  public dispose(): void {
    letAllFallenGo();
    this.entries.clear();
    this.placesWithoutLabel.clear();
    this.stopFollowingFight();
    this.stopFollowingHolds();
    this.stopFollowingKey();
    this.keyShown.close();
    this.fightShown.close();
    this.shown.close();
  }

  public standFallen(entityId: ID): void {
    const falling = [...this.entries.values()].filter(
      (each) => `${each.entityId}` === `${entityId}` && isLastToFall(each.plate),
    );
    if (falling.length === 0) return;
    tellFallen(entityId);
    for (const entry of falling) this.showPlate(entry, plateAtZero(entry.plate));
  }

  public letFallenLeave(entityId: ID): void {
    if (letFallenGo(entityId)) this.tellWhatBlowsDid();
  }

  private isPlateKept(entityId: ID): boolean {
    return areFightFiguresHeld(entityId) || hasFallen(entityId);
  }

  private showPlate(entry: PlateEntry, plate: MapPlate): void {
    this.entries.set(entry.key, { ...entry, plate, says: JSON.stringify(plate), faces: new Map() });
    this.invalidate();
  }

  private setEntry(key: string, input: MapPlateInput): void {
    const says = JSON.stringify(input.plate);
    const standing = this.entries.get(key);
    if (standing && this.isPlateKept(input.entityId)) {
      standing.afterBlow = input.plate;
      this.moveEntry(key, input.position);
      return;
    }
    if (standing?.says === says) {
      this.moveEntry(key, input.position);
      return;
    }
    this.entries.set(key, {
      key,
      entityId: input.entityId,
      plate: input.plate,
      says,
      position: input.position.clone(),
      faces: new Map(),
    });
    this.invalidate();
  }

  private tellWhatBlowsDid(): void {
    for (const { key, entityId, position, afterBlow } of [...this.entries.values()]) {
      if (afterBlow === undefined || this.isPlateKept(entityId)) continue;
      if (afterBlow === "gone") this.removeEntries([key]);
      else this.setEntry(key, { entityId, position, plate: afterBlow });
    }
  }

  private leave(keys: readonly string[]): void {
    const isFighting = (key: string) => {
      const entry = this.entries.get(key);
      return entry !== undefined && this.isPlateKept(entry.entityId);
    };
    for (const key of keys.filter(isFighting)) this.entries.get(key)!.afterBlow = "gone";
    this.removeEntries(keys.filter((key) => !isFighting(key)));
  }

  private moveEntry(key: string, position: Vector3): void {
    const entry = this.entries.get(key);
    if (!entry || entry.position.equals(position)) return;
    entry.position.copy(position);
    this.layoutDirty = true;
  }

  private removeEntries(keys: readonly string[]): void {
    let removed = false;
    for (const key of keys) removed = this.entries.delete(key) || this.placesWithoutLabel.delete(key) || removed;
    if (removed) this.invalidate();
  }

  private setHovered(key: string | null): void {
    if (this.hovered === key) return;
    this.hovered = key;
    // The pointer left the thing it selected: its next hover opens it.
    if (key !== this.restingHover) this.restingHover = null;
    this.invalidate();
  }

  /** How a thing asks to be drawn: its plate while it is hovered (not as it was selected), else its token. */
  private askedViewOf(entry: PlateEntry): LabelView {
    const isAsked = entry.key === this.hovered && entry.key !== this.restingHover;
    const isCovered = this.detailsOpen || useFightHoldStore.getState().isVictoryTold;
    return isAsked && !isCovered && !this.isInTheFight(entry.entityId) ? "open" : this.restViewOf(entry);
  }

  private restViewOf(entry: PlateEntry): LabelView {
    return this.countViews.get(entry.key) ?? "token";
  }

  private stepCountsBack(width: number, height: number): void {
    const eye = this.point.setFromMatrixPosition(this.drawn.matrixWorld);
    const landAway = eye.y / this.look.setFromMatrixColumn(this.drawn.matrixWorld, 2).y;
    const pixelsPerUnit = (this.drawn.projectionMatrix.elements[5]! * height) / 2 / landAway;
    this.countView = countViewAt(Math.sqrt(3) * HEX_SIZE * pixelsPerUnit, this.countView);
    this.takenTiles = new Set(
      [...[...this.entries.values()].map(({ position }) => position), ...this.placesWithoutLabel.values()].map(
        (position) => tileKeyOf(position),
      ),
    );
    const views = new Map(
      [...this.entries.values()]
        .filter(({ plate }) => standsAtFeet(plate))
        .map((entry) => [entry.key, this.countViewIn(entry, width, height)] as const),
    );
    if ([...views].some(([key, view]) => this.countViews.get(key) !== view)) this.contentDirty = true;
    this.countViews = views;
  }

  private countViewIn(entry: PlateEntry, width: number, height: number): CountView {
    const from = COUNT_VIEWS.findIndex(({ view }) => view === this.countView);
    const current = COUNT_VIEWS.findIndex(({ view }) => view === this.countViews.get(entry.key));
    const fitting = COUNT_VIEWS.find(({ view }, at) => {
      const spare = at < current ? ROOM_TO_COME_BACK : 0;
      return at >= from && this.fitsItsTile(entry, view, spare, width, height);
    });
    return fitting?.view ?? "dot";
  }

  private isInTheFight(id: ID): boolean {
    return this.fight?.ownId === id || this.fight?.foeId === id || areFightFiguresHeld(id);
  }

  /** How a thing is drawn: as it asks, but its token where the layout could not open its plate clear of the others. */
  private viewOf(entry: PlateEntry): LabelView {
    return this.closed.has(entry.key) ? this.restViewOf(entry) : this.askedViewOf(entry);
  }

  private invalidate(): void {
    this.contentDirty = true;
    this.layoutDirty = true;
  }

  private faceOf(entry: PlateEntry, view: LabelView): LabelFace {
    const selected = entry.entityId === this.selected;
    const known = `${view}|${selected}`;
    let drawn = entry.faces.get(known);
    if (!drawn) {
      const face = this.drawing.faceOf(entry.plate, view, selected);
      const size = sizeWithin(face, Infinity);
      entry.faces.set(known, (drawn = { face: { ...face, width: size.width }, size }));
    }
    return drawn;
  }

  private show(): void {
    let isKept = true;
    this.shown.view.show((width, height) => {
      if (!isKept) this.forgetFaces();
      isKept = false;
      const shown = this.visible && !this.hidden ? [...this.entries.values()] : [];
      const opened = (entry: PlateEntry) => Number(this.viewOf(entry) === "open");
      return stack(
        shown.toSorted((a, b) => opened(a) - opened(b)).map((entry) => this.slot(entry, width, height)),
        { width, height, untouched: true },
      );
    });
  }

  private forgetFaces(): void {
    for (const entry of this.entries.values()) entry.faces.clear();
    this.layoutDirty = true;
  }

  private slot(entry: PlateEntry, width: number, height: number): UiBox {
    const { plate, key } = entry;
    const { watched } = plate;
    return stack([this.faceOf(entry, this.viewOf(entry)).face], {
      key,
      width,
      height,
      view: (): UiMove | null => {
        const spot = this.drawnSpotOf(entry);
        if (!spot) return null;
        const { scale } = gameLayers;
        return { x: Math.round(spot.x) / scale, y: Math.round(spot.y) / scale, scale: 1 / scale };
      },
      element: {
        tag: "div",
        attributes: {
          "data-map-label": key,
          "data-relation": plate.relation,
          ...(standsAtFeet(plate) && { "data-at-feet": "" }),
          "data-selected": String(entry.entityId === this.selected),
          ...(watched && { "data-seat": String(watched.seat ?? "none") }),
        },
      },
    });
  }

  private entryOf(id: ID): PlateEntry | undefined {
    return [...this.entries.values()].find(({ entityId }) => entityId === id);
  }

  private standingOn(entry: Standing, width: number, height: number): StandingUnit {
    const { x, z } = entry.position;
    const at = (point: Vector3) => {
      point.project(this.drawn);
      return { x: ((point.x + 1) / 2) * width, y: ((1 - point.y) / 2) * height };
    };
    const head = at(this.point.copy(entry.position)).y;
    const foot = at(this.point.set(x, 0, z));
    const side = at(this.point.set(x + HEX_SIZE * UNIT_HALF_WIDTH[entry.plate.kind], 0, z)).x;
    const front = at(this.point.set(x, 0, z + HEX_SIZE * UNIT_REACH)).y;
    return { foot, halfWidth: Math.abs(side - foot.x), above: foot.y - head, below: Math.abs(front - foot.y) };
  }

  private clearFight(): void {
    if (this.fightAt) this.fightShown.view.show(() => stack([], {}));
    this.fightAt = null;
  }

  private clearKey(): void {
    if (this.isKeyStanding) this.keyShown.view.show(() => stack([], {}));
    this.isKeyStanding = false;
  }

  private arrangeFight(width: number, height: number): void {
    const { fight } = this;
    const { scale } = gameLayers;
    const ownEntry = fight && this.entryOf(fight.ownId);
    const foeEntry = fight && this.entryOf(fight.foeId);
    if (!fight || !ownEntry || !foeEntry || !this.visible || this.hidden) return this.clearFight();
    if (![fight.ownId, fight.foeId].every((id) => this.takesAKey(id))) return this.clearFight();
    const own = this.standingOn(ownEntry, width, height);
    const foe = this.standingOn(foeEntry, width, height);
    if (!isOnPage(foe, width, height)) return this.clearFight();
    const countBottom = this.countFootOf(ownEntry, width, height).y;
    const sizeOf = (face: UiBox): Size => {
      const size = sizeWithin(face, Infinity);
      return { width: size.width * scale, height: size.height * scale };
    };
    const room = this.mapRoom(width, height);
    const sizes = {
      line: sizeOf(fight.line),
      key: sizeOf(fight.key),
      tag: sizeOf(fight.tag),
      ownTag: sizeOf(fight.ownTag),
    };
    const of = `${fight.ownId}:${fight.foeId}`;
    const held = this.fightAt?.of === of ? this.fightAt.choice : undefined;
    const others = this.onScreen(width, height)
      .filter(({ entry }) => entry.entityId !== fight.ownId && entry.entityId !== fight.foeId)
      .map(({ entry }) => this.standingOn(entry, width, height));
    others.push(...this.unitsWithoutLabel(width, height));
    const place = placeFoeBlock({ own, foe, ...sizes, countBottom, others, hud: hudColumnPartRects(), room, held });
    this.fightAt = { ...place, of };
    this.fightTaken = FIGHT_PIECES.map((name) => ({ ...place[name], ...sizes[name] }));
    const piece = (name: (typeof FIGHT_PIECES)[number]): UiBox =>
      stack([fight[name]], {
        key: `foe-block-${name}`,
        width: sizes[name].width / scale,
        offset: [Math.round(place[name].x) / scale, Math.round(place[name].y) / scale],
        element: { tag: "div", attributes: { "data-foe-block": name } },
      });
    const { width: pointWidth, height: pointHeight } = POINTER;
    const pointsUp = place.way === "below";
    const pointAt = {
      x: Math.max(room.left + pointWidth, Math.min(room.right - pointWidth, foe.foot.x)) / scale - pointWidth / 2,
      y: pointsUp ? place.tag.y / scale - pointHeight + 1 : (place.tag.y + sizes.tag.height) / scale - 1,
    };
    const pointer =
      place.way !== "beside" &&
      stack([image(FOE_POINTERS[pointsUp ? "up" : "down"], pointWidth)], {
        width: pointWidth,
        height: pointWidth,
        silent: true,
        offset: [pointAt.x, pointsUp ? pointAt.y - (pointWidth - pointHeight) : pointAt.y],
      });
    this.fightShown.view.show((pageWidth, pageHeight) =>
      stack(
        [
          stack([pointer, ...FIGHT_PIECES.filter((name) => name !== "key").map(piece)], {
            width: pageWidth,
            height: pageHeight,
            untouched: true,
          }),
          piece("key"),
        ],
        { width: pageWidth, height: pageHeight },
      ),
    );
  }

  private mapRoom(width: number, height: number) {
    const area = openMapArea({ width, height });
    return {
      left: FIGHT_MARGIN,
      right: width - FIGHT_MARGIN,
      top: area.top + FIGHT_MARGIN / 2,
      bottom: area.bottom - FIGHT_MARGIN / 2,
    };
  }

  private takesAKey(id: ID): boolean {
    const isBusy = this.isBusy(id);
    this.isKeyAwaited ||= isBusy;
    return !isBusy && !areFightFiguresHeld(id);
  }

  private arrangeKey(width: number, height: number): void {
    const isShown = this.visible && !this.hidden && !this.fight;
    const { key } = useMapKeyStore.getState();
    const piece = isShown && key && this.takesAKey(key.armyId) && this.placeKey(key, width, height);
    if (!piece) return this.clearKey();
    this.isKeyStanding = true;
    this.keyShown.view.show((pageWidth, pageHeight) => stack([piece], { width: pageWidth, height: pageHeight }));
  }

  private placeKey({ armyId, beside, piece }: MapKey, width: number, height: number) {
    const { scale } = gameLayers;
    const measured = sizeWithin(piece, Infinity);
    const size = { width: measured.width * scale, height: measured.height * scale };
    const units = this.wholeUnitsOnScreen(width, height);
    const army = units.find(({ entry }) => entry.entityId === armyId && entry.plate.kind === "army");
    const ground = { size, room: this.mapRoom(width, height) };
    const spot = beside
      ? this.placeBesideTile({ armyId, beside, army }, ground, units, { width, height })
      : army && placeAtArmy(army.rect, { ...ground, taken: this.takenBy(units, army, width, height) });
    if (!spot) return null;
    return {
      ...piece,
      key: beside ? "map-key-place" : "map-key-army",
      width: measured.width,
      offset: [Math.round(spot.x) / scale, Math.round(spot.y) / scale] as const,
    };
  }

  private placeBesideTile(
    { armyId, beside, army }: { armyId: ID; beside: HexPosition; army: UnitOnScreen | undefined },
    ground: { size: Size; room: ReturnType<MapPlateLayer["mapRoom"]> },
    units: readonly WholeUnitOnScreen[],
    { width, height }: Size,
  ) {
    const at = getWorldPositionForHex({ col: beside.col - FELT_CENTER(), row: beside.row - FELT_CENTER() });
    const isAtTile = ({ position }: PlateEntry) =>
      Math.abs(position.x - at.x) < HEX_SIZE / 2 && Math.abs(position.z - at.z) < HEX_SIZE / 2;
    const place = units.find(({ entry }) => entry.plate.kind === "structure" && isAtTile(entry));
    const bareTile = { position: new Vector3(at.x, 0, at.z), plate: { kind: "structure" } } as const;
    const standing = this.standingOn(place?.entry ?? bareTile, width, height);
    if (!isOnPage(standing, width, height)) return null;
    const of = `${armyId}:${beside.col},${beside.row}`;
    const taken = [...this.takenBy(units, place, width, height), ...(place ? [place.label] : [])];
    const spot = placeAtPlace(rectOf(standing), { ...ground, taken }, { held: this.keyWays.get(of), army: army?.rect });
    if (!spot) return null;
    this.keyWays.clear();
    this.keyWays.set(of, spot.way);
    return spot;
  }

  private wholeUnitsOnScreen(width: number, height: number): WholeUnitOnScreen[] {
    return this.unitsOnScreenOf(width, height).map(({ entry, rect }) => ({
      entry,
      label: rect,
      rect: around(rect, rectOf(this.standingOn(entry, width, height))),
    }));
  }

  private unitsWithoutLabel(width: number, height: number): StandingUnit[] {
    return [...this.placesWithoutLabel.values()]
      .map((position) => this.standingOn({ position, plate: { kind: "structure" } }, width, height))
      .filter((unit) => isOnPage(unit, width, height));
  }

  private takenBy(
    units: readonly UnitOnScreen[],
    except: UnitOnScreen | undefined,
    width: number,
    height: number,
  ): Rect[] {
    const labelled = units.filter((unit) => unit !== except).map(({ rect }) => rect);
    return [...labelled, ...this.unitsWithoutLabel(width, height).map(rectOf), ...hudColumnPartRects()];
  }

  private stepsAsideForFight(entry: PlateEntry, spot: { x: number; y: number }): boolean {
    if (!this.fight || !this.fightAt) return false;
    if (entry.entityId === this.fight.ownId || entry.entityId === this.fight.foeId) return true;
    const { width, height } = this.faceOf(entry, this.viewOf(entry)).size;
    return this.fightTaken.some(
      (taken) =>
        spot.x < taken.x + taken.width &&
        taken.x < spot.x + width &&
        spot.y < taken.y + taken.height &&
        taken.y < spot.y + height,
    );
  }

  private countFootOf(entry: PlateEntry, width: number, height: number): { x: number; y: number } {
    return this.placeInItsTile(entry, this.faceOf(entry, this.restViewOf(entry)).size, width, height).foot;
  }

  private fitsItsTile(entry: PlateEntry, view: CountView, spare: number, width: number, height: number): boolean {
    const face = this.faceOf(entry, view).size;
    const size = { width: face.width + 2 * spare, height: face.height + spare };
    const { foot, highest, isNarrower } = this.placeInItsTile(entry, size, width, height);
    return isNarrower && foot.y - size.height >= highest;
  }

  private hasSomeoneInFront(position: Vector3): boolean {
    return [-1, 1].some((aside) => this.takenTiles.has(tileKeyOf(position, aside, 1)));
  }

  private placeInItsTile({ position, plate }: PlateEntry, size: Size, width: number, height: number): PlaceInTile {
    const at = (aside: number, reach: number, rise = 0): { x: number; y: number } => {
      this.point.set(position.x + aside, rise, position.z + HEX_SIZE * reach).project(this.drawn);
      return { x: ((this.point.x + 1) / 2) * width, y: ((1 - this.point.y) / 2) * height };
    };
    const middle = at(0, TILE_SIDE_END);
    const hexes = (size.width / 2 + ROOM_IN_TILE) / (at(HEX_SIZE, TILE_SIDE_END).x - middle.x);
    const reach = Math.max(TILE_SIDE_END, 1 - hexes / Math.sqrt(3));
    const top = Math.max(LEAST_TOP_WITH_A_FACE, position.y - OUTLINES[plate.kind].overTop);
    const ownFace = at(0, 0, top * FREE_FROM[plate.kind]);
    const lowest = this.hasSomeoneInFront(position) ? at(0, NEXT_ROW, ARMY_MODEL_TOP).y - ROOM_IN_TILE : Infinity;
    return {
      foot: { x: middle.x, y: Math.min(at(0, reach).y, lowest) },
      highest: Math.max(at(0, -reach).y, ownFace.y),
      isNarrower: hexes <= Math.sqrt(3) / 2,
    };
  }

  private onScreen(width: number, height: number): { entry: PlateEntry; x: number; y: number; top: number }[] {
    const placed: { entry: PlateEntry; x: number; y: number; top: number }[] = [];
    for (const entry of this.entries.values()) {
      this.point.copy(entry.position).project(this.drawn);
      const x = ((this.point.x + 1) / 2) * width;
      const inFront = this.point.z < 1;
      const top = ((1 - this.point.y) / 2) * height;
      const at = standsAtFeet(entry.plate) ? this.countFootOf(entry, width, height) : { x, y: top };
      if (inFront && at.x > -60 && at.x < width + 60 && at.y > -60 && at.y < height + 60)
        placed.push({ entry, ...at, top });
    }
    return placed;
  }

  private layout(width: number, height: number): void {
    this.stepCountsBack(width, height);
    if (this.contentDirty) {
      this.contentDirty = false;
      this.show();
    }
    this.layoutDirty = false;
    this.isKeyAwaited = false;
    this.arrangeFight(width, height);
    this.arrangeKey(width, height);
    if (this.arrange(width, height)) this.show();
  }

  private arrange(width: number, height: number): boolean {
    const things: PlateThing[] = this.onScreen(width, height).map(({ entry, x, y, top }) => {
      const asked = this.askedViewOf(entry);
      return {
        id: entry.key,
        at: { x, y },
        opensAt: standsAtFeet(entry.plate) ? { x, y: top } : undefined,
        token: this.faceOf(entry, this.restViewOf(entry)).size,
        opened: asked === "open" ? this.faceOf(entry, asked).size : undefined,
        priority: RELATION_PRIORITY[entry.plate.relation] + KIND_PRIORITY[entry.plate.kind],
        // In view however crowded (the owner, 2026-10-20): the selected thing, the player's own armies, what is in battle.
        keep:
          entry.entityId === this.selected ||
          (entry.plate.kind === "army" && entry.plate.relation === "own") ||
          entry.plate.inBattle === true,
        openRank: asked === "open" ? 1 : 0,
      };
    });
    const { spots, orderLine, closed } = placePlates(
      things,
      { width, height, columns: hudColumnRects(), top: SCREEN_TOP },
      this.orderLineAsk,
    );
    this.orderLineAt = orderLine;
    this.spots = spots;
    this.shown.view.invalidate();
    if (sameKeys(closed, this.closed)) return false;
    this.closed = closed;
    return true;
  }
}

const rectOf = ({ foot, halfWidth, above, below }: StandingUnit): Rect => ({
  x: foot.x - halfWidth,
  y: foot.y - above,
  width: halfWidth * 2,
  height: above + below,
});

const around = (one: Rect, other: Rect): Rect => {
  const x = Math.min(one.x, other.x);
  const y = Math.min(one.y, other.y);
  const right = Math.max(one.x + one.width, other.x + other.width);
  const bottom = Math.max(one.y + one.height, other.y + other.height);
  return { x, y, width: right - x, height: bottom - y };
};

const isOnPage = ({ foot }: StandingUnit, width: number, height: number): boolean =>
  foot.x >= 0 && foot.x <= width && foot.y >= 0 && foot.y <= height;

/**
 * How far along the ray it meets a thing's outline, or null where it passes by. A model seen from the camera covers the
 * upright panel through its tile's middle that faces the camera, as wide as the model and from the ground up to its
 * top: the ray crosses that panel within its breadth of the label point's vertical, and between the ground and the top.
 * A column round the vertical would also claim the ground seen over the model's head, behind it.
 */
const outlineHit = (ray: Ray, labelPoint: Vector3, outline: Outline): number | null => {
  const { origin, direction } = ray;
  const across = Math.hypot(direction.x, direction.z);
  if (across === 0) return null;
  // The panel faces the ray: its normal is the ray's way across the ground.
  const facing = ((labelPoint.x - origin.x) * direction.x + (labelPoint.z - origin.z) * direction.z) / across;
  const distance = facing / across;
  if (distance < 0) return null;
  const height = origin.y + direction.y * distance;
  const aside = Math.hypot(
    origin.x + direction.x * distance - labelPoint.x,
    origin.z + direction.z * distance - labelPoint.z,
  );
  const top = labelPoint.y - outline.overTop;
  return height >= -ROUNDING && height <= top + ROUNDING && aside <= outline.halfWidth + ROUNDING ? distance : null;
};

const countViewAt = (tileWidth: number, shown: CountView): CountView => {
  const viewFor = (width: number) => COUNT_VIEWS.find(({ fromTileWidth }) => width >= fromTileWidth)!.view;
  const isLess = (one: CountView, other: CountView) =>
    COUNT_VIEWS.findIndex(({ view }) => view === one) > COUNT_VIEWS.findIndex(({ view }) => view === other);
  const now = viewFor(tileWidth);
  return isLess(shown, now) ? viewFor(tileWidth - TILE_WIDTH_TO_COME_BACK) : now;
};

const tileKeyOf = ({ x, z }: Vector3, halvesAside = 0, rowsInFront = 0): string => {
  const halves = Math.round(x / ((Math.sqrt(3) / 2) * HEX_SIZE)) + halvesAside;
  return `${halves},${Math.round(z / (NEXT_ROW * HEX_SIZE)) + rowsInFront}`;
};

const sameKeys = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
  a.size === b.size && [...a].every((key) => b.has(key));

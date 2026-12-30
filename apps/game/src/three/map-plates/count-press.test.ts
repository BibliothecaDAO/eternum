import { PerspectiveCamera, Vector2, Raycaster, Vector3 } from "three";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { sizeWithin } from "@/three/ui/ui-layout";
import { nonEmpty } from "@/testing/non-empty";
import { screen } from "@/testing/screen";
import { measureWithServedLetters } from "@/testing/served-letters";
import { mapLabelDrawing } from "@/ui/features/world/map-labels/map-label-drawing";
import { ARMY_MODEL_TOP, ARMY_PLATE_HEIGHT } from "../constants/army-constants";
import { PLATE_CLEARANCE } from "../managers/structure-visible-presentation";
import {
  resolveWorldmapCameraFieldOfViewDegrees,
  resolveWorldmapCameraPitchRadians,
  WORLDMAP_CAMERA_ZOOM,
} from "../scenes/worldmap-camera-view-profile";
import { getHexForWorldPosition, getWorldPositionForHex } from "../utils";
import { MapPlateLayer } from "./map-plate-layer";
import type { ArmyPlate, MapPlate, StructurePlate } from "./map-plate-model";

const ZOOM_STEP = 0.94;
const { minDistance, maxDistance } = WORLDMAP_CAMERA_ZOOM;
const STEPS = Array.from(
  { length: Math.ceil(Math.log(minDistance / maxDistance) / Math.log(ZOOM_STEP)) + 1 },
  (_, out) => Math.min(maxDistance, minDistance / ZOOM_STEP ** out),
);
const CAMP_TOP = 1.1;
const FACE = { from: 0.55, halfWidth: 0.2 };
const ARMY_BODY_FROM = 0.3;
const ROUNDED_CORNER = 2;

const army = (count: number, relation: "own" | "enemy"): ArmyPlate => ({
  kind: "army",
  relation,
  owner: "Tamsin",
  homeName: "Niziz",
  troops: { type: "knight", tier: null, count },
  stamina: { current: 60, max: 120, perExplore: 20 },
});
const camp = (count: number): StructurePlate => ({
  kind: "structure",
  relation: "enemy",
  owner: "",
  name: "Camp",
  named: false,
  guards: [{ type: "knight", tier: null, count }],
  arrivals: [],
  icon: "camp",
  beast: "ogre",
});

interface Thing {
  hex: { col: number; row: number };
  plate: MapPlate;
}

const topOf = ({ plate }: Thing) => (plate.kind === "army" ? ARMY_MODEL_TOP : CAMP_TOP);

const cameraAt = (distance: number, width: number, height: number) => {
  const camera = new PerspectiveCamera(resolveWorldmapCameraFieldOfViewDegrees(), width / height, 0.1, 500);
  const pitch = resolveWorldmapCameraPitchRadians(distance);
  camera.position.set(0, Math.sin(pitch) * distance, Math.cos(pitch) * distance);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  return camera;
};

const MIDDLE = { col: 0, row: 0 };
const AROUND = [
  { col: 1, row: 0 },
  { col: -1, row: 0 },
  { col: 0, row: 1 },
  { col: -1, row: 1 },
  { col: 0, row: -1 },
  { col: -1, row: -1 },
];
const beside: Thing[] = [
  { hex: MIDDLE, plate: army(4015, "own") },
  { hex: AROUND[0]!, plate: camp(999) },
];
const crowded: Thing[] = [
  { hex: MIDDLE, plate: army(10_250, "own") },
  ...AROUND.map((hex, at) => ({ hex, plate: at % 2 ? camp(8888) : army(8888 + at * 10_000, at ? "own" : "enemy") })),
];

beforeAll(() => {
  giveTestPageAnInterfaceSurface();
  measureWithServedLetters();
});

const layerOnAPage = (width: number, height: number) => {
  screen(false);
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("innerHeight", height);
  const drawing = mapLabelDrawing("frontier");
  const bareHeight = sizeWithin(drawing.faceOf(army(999, "own"), "number", false), Infinity).height;
  const shapeOf = ({ width, height }: { width: number; height: number }) =>
    width === height ? "dot" : height <= bareHeight ? "bare number" : "tag";
  return { layer: new MapPlateLayer(drawing), shapeOf };
};

const stand = (things: readonly Thing[], scope: ReturnType<MapPlateLayer["createScope"]>): void =>
  things.forEach(({ hex, plate }, at) => {
    const rise = plate.kind === "army" ? ARMY_PLATE_HEIGHT : CAMP_TOP + PLATE_CLEARANCE;
    scope.setLabel({ entityId: at + 1, position: getWorldPositionForHex(hex).setY(rise), plate });
  });

const tilePicker =
  (layer: MapPlateLayer, camera: PerspectiveCamera, width: number, height: number) => (x: number, y: number) => {
    const caster = new Raycaster();
    caster.setFromCamera(new Vector2((x / width) * 2 - 1, 1 - (y / height) * 2), camera);
    const { origin, direction } = caster.ray;
    const ground = origin.clone().addScaledVector(direction, -origin.y / direction.y);
    const { col, row } = getHexForWorldPosition(layer.thingHitBy(caster.ray) ?? ground);
    return `${col},${row}`;
  };

describe.each([
  [360, 740],
  [844, 390],
  [390, 844],
  [360, 590],
])("a press on what tells an army or a camp, on a page of %i by %i", (width, height) => {
  let page: ReturnType<typeof layerOnAPage>;

  beforeEach(() => {
    page = layerOnAPage(width, height);
  });
  afterEach(() => {
    page.layer.dispose();
    vi.unstubAllGlobals();
  });

  it.each([
    { name: "one neighbour", things: beside },
    { name: "six neighbours", things: crowded },
  ])("picks its own tile at every zoom step and leaves every face free, with $name", ({ things }) => {
    const { layer, shapeOf } = page;
    const scope = layer.createScope("army");
    const faults: string[] = [];
    const shapes = new Set<string>();
    for (const distance of STEPS) {
      const camera = cameraAt(distance, width, height);
      const onPage = (point: Vector3) => {
        const { x, y } = point.project(camera);
        return { x: ((x + 1) / 2) * width, y: ((1 - y) / 2) * height };
      };
      const shown = things.filter(({ hex }) => {
        const { x, y } = onPage(getWorldPositionForHex(hex));
        return x > 0 && x < width && y > 0 && y < height;
      });
      scope.clear();
      stand(shown, scope);
      layer.update(camera, width, height);
      const tileAt = tilePicker(layer, camera, width, height);
      const say = (fault: string) => faults.push(`${distance.toFixed(1)}: ${fault}`);
      const plates = layer.platesOnScreen();
      const forms = plates.map(shapeOf);
      forms.forEach((form) => shapes.add(form));
      const [armyForm, neighbour] = forms;
      if (things === beside && neighbour && armyForm !== (neighbour === "dot" ? "bare number" : neighbour))
        say(`an army beside a camp told as ${armyForm} and ${neighbour}`);
      if (plates.length !== shown.length) say(`${plates.length} of ${shown.length} told`);
      shown.slice(0, plates.length).forEach((thing, at) => {
        const plate = plates[at]!;
        const own = `${thing.hex.col},${thing.hex.row}`;
        if (thing.plate.kind === "army" && shapeOf(plate) === "dot") say(`${own} lost its count`);
        const [left, right] = [plate.x + ROUNDED_CORNER, plate.x + plate.width - ROUNDED_CORNER];
        const [top, foot] = [plate.y + ROUNDED_CORNER, plate.y + plate.height - ROUNDED_CORNER];
        for (const [x, y] of [
          [(left + right) / 2, (top + foot) / 2],
          [left, top],
          [right, top],
          [left, foot],
          [right, foot],
        ] as const)
          if (tileAt(x, y) !== own) say(`${own} under its count at ${x.toFixed(0)},${y.toFixed(0)} is ${tileAt(x, y)}`);
        for (const other of shown) {
          const freeFrom = other.plate.kind === "army" && shapeOf(plate) !== "dot" ? ARMY_BODY_FROM : FACE.from;
          const at3d = getWorldPositionForHex(other.hex);
          const head = onPage(at3d.clone().setY(topOf(other)));
          const low = onPage(at3d.clone().setY(topOf(other) * freeFrom));
          const side = onPage(at3d.clone().add(new Vector3(FACE.halfWidth, topOf(other), 0))).x - head.x;
          const isFree =
            plate.x >= head.x + side ||
            plate.x + plate.width <= head.x - side ||
            plate.y >= low.y ||
            plate.y + plate.height <= head.y;
          if (!isFree) say(`${own} covers the face or body of ${other.hex.col},${other.hex.row}`);
        }
      });
    }
    expect(faults).toEqual([]);
    expect([...shapes].toSorted()).toEqual(["bare number", "dot", "tag"]);
  });
});

it("keeps the rear strength and stamina legible behind a camp and an army in landscape", () => {
  const width = 844;
  const height = 390;
  const { layer } = layerOnAPage(width, height);
  stand(crowded, layer.createScope("army"));
  const drawing = mapLabelDrawing("frontier");
  const rear = crowded.find(({ hex }) => hex.col === 0 && hex.row === -1)!;
  const bare = sizeWithin(drawing.faceOf(rear.plate, "number", false), Infinity);
  const compact = sizeWithin(drawing.faceOf(crowded[0]!.plate, "compact", false), Infinity);
  layer.update(cameraAt(minDistance, width, height), width, height);
  const plates = layer.platesOnScreen();
  const count = plates[crowded.indexOf(rear)]!;
  expect(count.width / count.height).toBeCloseTo(bare.width / bare.height);
  expect(count.height).toBeGreaterThanOrEqual(bare.height / 2);
  expect(plates[0]!.height).toBeGreaterThanOrEqual(compact.height * 0.8);
  layer.dispose();
  vi.unstubAllGlobals();
});

it("keeps the rear portrait and count together at centre and readable on its own tile throughout a pan", () => {
  const width = 1440;
  const height = 900;
  const { layer } = layerOnAPage(width, height);
  const camera = cameraAt(minDistance, width, height);
  const scope = layer.createScope("army");
  const rear = { hex: { col: 0, row: -1 }, plate: army(8400, "own") };
  stand([rear, { hex: MIDDLE, plate: army(9850, "own") }, { hex: AROUND[1]!, plate: army(5300, "own") }], scope);
  layer.update(camera, width, height);
  const [among] = layer.platesOnScreen();
  const drawing = mapLabelDrawing("frontier");
  const count = drawing.faceOf(rear.plate, "token", false);
  const compact = sizeWithin(drawing.faceOf(rear.plate, "compact", false), Infinity);
  const full = sizeWithin(count, Infinity);
  expect(among!.width / among!.height).toBeCloseTo(full.width / full.height);
  expect(among!.height).toBeGreaterThanOrEqual(full.height * 0.75);
  const tileAt = tilePicker(layer, camera, width, height);
  const pan = Array.from({ length: 33 }, (_, step) => step / 4 - 4);
  for (const x of nonEmpty(pan)) {
    camera.position.x = x;
    camera.updateMatrixWorld();
    layer.update(camera, width, height);
    const [label] = nonEmpty(layer.platesOnScreen());
    expect(label.height).toBeGreaterThanOrEqual(18);
    const portraitRatios = [full, compact].map((size) => size.width / size.height);
    expect(portraitRatios).toContainEqual(expect.closeTo(label.width / label.height));
    for (const edge of [label.x + ROUNDED_CORNER, label.x + label.width - ROUNDED_CORNER]) {
      for (const y of [label.y + ROUNDED_CORNER, label.y + label.height / 2, label.y + label.height - ROUNDED_CORNER]) {
        expect(tileAt(edge, y)).toBe(`${rear.hex.col},${rear.hex.row}`);
      }
    }
  }
  layer.dispose();
  vi.unstubAllGlobals();
});

it.each([minDistance, 15])("changes a count back only with clear room when dragging at distance %i", (distance) => {
  const [width, height, step] = [844, 390, 0.02];
  const { layer, shapeOf } = layerOnAPage(width, height);
  stand(crowded, layer.createScope("army"));
  const camera = cameraAt(distance, width, height);
  const formsAfter = (moved: number) => {
    camera.position.z += moved;
    camera.updateMatrixWorld();
    layer.update(camera, width, height);
    return layer.platesOnScreen().map(shapeOf);
  };
  let forms = formsAfter(0);
  let changes = 0;
  for (let moves = 0; moves < 300; moves++) {
    const next = formsAfter(step);
    if (next.length === forms.length && next.join() !== forms.join()) {
      changes++;
      expect(formsAfter(-step)).toEqual(next);
      expect(formsAfter(step)).toEqual(next);
    }
    forms = next;
  }
  layer.dispose();
  vi.unstubAllGlobals();
  expect(changes).toBeGreaterThan(0);
});

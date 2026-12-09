import { type BufferGeometry, CylinderGeometry, ExtrudeGeometry, Path, Shape, Vector2 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type Outline = readonly (readonly [number, number])[];

const SWOOSH: Outline = [
  [0.31, 0.56],
  [0.23, 0.552],
  [0.16, 0.532],
  [0.08, 0.492],
  [0.022, 0.45],
  [-0.086, 0.335],
  [-0.3, 0.055],
  [-0.37, -0.011],
  [-0.435, -0.056],
  [-0.5, -0.087],
  [-0.58, -0.106],
  [-0.66, -0.112],
  [-0.79, -0.097],
  [-0.81, -0.103],
  [-0.813, -0.125],
  [-0.782, -0.19],
  [-0.69, -0.318],
  [-0.595, -0.407],
  [-0.49, -0.471],
  [-0.375, -0.512],
  [-0.26, -0.526],
  [-0.145, -0.517],
  [-0.04, -0.487],
  [0.055, -0.442],
  [0.175, -0.358],
  [0.257, -0.28],
  [0.322, -0.205],
  [0.51, 0.074],
  [0.579, 0.16],
  [0.65, 0.226],
  [0.745, 0.281],
  [0.753, 0.295],
  [0.742, 0.325],
  [0.697, 0.39],
  [0.655, 0.436],
  [0.585, 0.491],
  [0.525, 0.522],
  [0.45, 0.547],
];

const SWOOSH_CUTOUT: Outline = [
  [0.565, 0.295],
  [0.5, 0.281],
  [0.45, 0.261],
  [0.35, 0.19],
  [0.254, 0.085],
  [0.056, -0.17],
  [0.0, -0.23],
  [-0.085, -0.302],
  [-0.16, -0.348],
  [-0.26, -0.386],
  [-0.345, -0.402],
  [-0.455, -0.405],
  [-0.468, -0.42],
  [-0.465, -0.438],
  [-0.425, -0.457],
  [-0.33, -0.481],
  [-0.205, -0.486],
  [-0.12, -0.471],
  [-0.03, -0.441],
  [0.115, -0.356],
  [0.187, -0.295],
  [0.272, -0.205],
  [0.34, -0.115],
  [0.507, 0.135],
  [0.568, 0.205],
  [0.641, 0.27],
  [0.643, 0.285],
  [0.635, 0.295],
];

const STAR: Outline = [
  [-0.46, 0.537],
  [-0.502, 0.435],
  [-0.52, 0.423],
  [-0.6, 0.398],
  [-0.608, 0.385],
  [-0.595, 0.373],
  [-0.52, 0.35],
  [-0.505, 0.34],
  [-0.494, 0.325],
  [-0.468, 0.24],
  [-0.455, 0.234],
  [-0.445, 0.245],
  [-0.41, 0.337],
  [-0.389, 0.35],
  [-0.315, 0.372],
  [-0.304, 0.385],
  [-0.315, 0.397],
  [-0.405, 0.43],
  [-0.421, 0.455],
  [-0.443, 0.53],
];

const DOT = { x: 0.5, y: -0.424, radius: 0.114 };

const FIELD_RADIUS = 0.92;
const RELIEF = 0.006;

export const STARKNET_MARK_FIELD = "#272727";
export const STARKNET_MARK_WHITE = "#ffffff";

interface StarknetMarkGeometry {
  readonly field: BufferGeometry;
  readonly mark: BufferGeometry;
}

export function starknetMarkGeometry(radius: number): StarknetMarkGeometry {
  const scale = radius / FIELD_RADIUS;
  const swoosh = shapeOf(SWOOSH);
  swoosh.holes.push(new Path(points(SWOOSH_CUTOUT)));
  const dot = new Shape().absarc(DOT.x, DOT.y, DOT.radius, 0, Math.PI * 2, false);
  const mark = mergeGeometries(
    [swoosh, shapeOf(STAR), dot].map(
      (shape) => new ExtrudeGeometry(shape, { depth: RELIEF / scale, bevelEnabled: false, curveSegments: 24 }),
    ),
  )!.scale(scale, scale, scale);
  const field = new CylinderGeometry(radius, radius, RELIEF, 40).rotateX(Math.PI / 2).translate(0, 0, -RELIEF / 2);
  return { field, mark };
}

function shapeOf(outline: Outline): Shape {
  return new Shape(points(outline));
}

function points(outline: Outline): Vector2[] {
  return outline.map(([x, y]) => new Vector2(x, y));
}

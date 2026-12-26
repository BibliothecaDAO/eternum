import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2, Vector3 } from "three";

type Point = readonly number[];

export interface FacetedPiece {
  rounded: number;
  points: readonly Point[];
  facets: readonly { paint: readonly number[]; rings: readonly (readonly number[])[] }[];
}

const SIDE_SHADE = 0.92;

const edgesOf = (ring: readonly number[]): [from: number, to: number][] =>
  ring.map((from, at) => [from, ring[(at + 1) % ring.length]!]);
const edgeKey = (one: number, other: number): string => `${Math.min(one, other)}:${Math.max(one, other)}`;

const outlineOf = ({ facets }: FacetedPiece): ReadonlySet<string> => {
  const met = new Map<string, number>();
  for (const { rings } of facets)
    for (const ring of rings)
      for (const [from, to] of edgesOf(ring)) met.set(edgeKey(from, to), (met.get(edgeKey(from, to)) ?? 0) + 1);
  return new Set([...met].flatMap(([edge, times]) => (times === 1 ? [edge] : [])));
};

const turnsLeft = ([a, b, c]: readonly Point[]): boolean =>
  (b![0]! - a![0]!) * (c![1]! - a![1]!) > (b![1]! - a![1]!) * (c![0]! - a![0]!);

const flatNormal = (corners: readonly Point[]): Vector3 => {
  const [a, b, c] = corners.map(([x, y, z]) => new Vector3(x, y, z)) as [Vector3, Vector3, Vector3];
  return b.sub(a).cross(c.sub(a));
};

class Shell {
  private readonly spots: number[] = [];
  private readonly paints: number[] = [];
  private readonly normals: number[] = [];

  add(corners: readonly Point[], paint: readonly number[], normal: Vector3): void {
    for (const corner of corners) {
      this.spots.push(...corner);
      this.paints.push(...paint);
      this.normals.push(normal.x, normal.y, normal.z);
    }
  }

  geometry(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(this.spots, 3));
    geometry.setAttribute("paint", new Float32BufferAttribute(this.paints, 3));
    geometry.setAttribute("normal", new Float32BufferAttribute(this.normals, 3));
    return geometry;
  }
}

export function facetedGeometry(pieces: readonly FacetedPiece[]): BufferGeometry {
  const shell = new Shell();
  for (const piece of pieces) addPiece(shell, piece);
  return shell.geometry();
}

function addPiece(shell: Shell, piece: FacetedPiece): void {
  const { points, facets, rounded } = piece;
  const outline = outlineOf(piece);
  const front = (at: number): Point => points[at]!;
  const back = (at: number): Point => [points[at]![0]!, points[at]![1]!, -points[at]![2]!];
  for (const { rings, paint } of facets) {
    const colour = paint.map((share) => share / 255);
    const corners = rings.flat();
    const [outer, ...holes] = rings.map((ring) => ring.map((at) => new Vector2(points[at]![0], points[at]![1])));
    const triangles = ShapeUtils.triangulateShape(outer!, holes).map((three) => three.map((at) => corners[at]!));
    for (const [side, faces] of [
      [front, true],
      [back, false],
    ] as const) {
      const turned = triangles.map((three) => {
        const met = three.map(side);
        return turnsLeft(met) === faces ? met : met.toReversed();
      });
      const whole = turned.reduce((sum, three) => sum.add(flatNormal(three)), new Vector3()).normalize();
      for (const three of turned)
        shell.add(three, colour, flatNormal(three).normalize().lerp(whole, rounded).normalize());
    }
    const shaded = colour.map((share) => share * SIDE_SHADE);
    for (const [from, to] of rings.flatMap(edgesOf)) {
      if (!outline.has(edgeKey(from, to))) continue;
      const quad = [front(from), front(to), back(to), back(from)];
      const normal = flatNormal(quad).normalize();
      shell.add([quad[0]!, quad[1]!, quad[2]!, quad[0]!, quad[2]!, quad[3]!], shaded, normal);
    }
  }
}

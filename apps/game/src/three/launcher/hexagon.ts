import { Shape, Vector2 } from "three";

const CORNERS = 6;

const cornersOf = (reach: number): Vector2[] =>
  Array.from({ length: CORNERS }, (_, corner) => {
    const turn = (corner * Math.PI * 2) / CORNERS + Math.PI / 2;
    return new Vector2(Math.cos(turn) * reach, Math.sin(turn) * reach);
  });

export const hexagonShape = (reach: number): Shape => new Shape(cornersOf(reach));

export const hexagonRing = (reach: number, inner: number): Shape => {
  const ring = new Shape(cornersOf(reach));
  ring.holes.push(new Shape(cornersOf(inner)));
  return ring;
};

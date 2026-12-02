import { BufferGeometry, Float32BufferAttribute } from "three";

import { sampleRiftGround } from "./terrain-rift";

const RIFT_TILE_STEPS = 32;
const RIFT_TILE_SKIRT = -0.45;

export function createRiftShell(): BufferGeometry {
  const positions: number[] = [];
  const rift: number[] = [];
  const indices: number[] = [];
  const vertex = (x: number, z: number, skirt = false) => {
    const ground = sampleRiftGround(x, z);
    positions.push(x, skirt ? RIFT_TILE_SKIRT : ground.offset, z);
    rift.push(skirt ? 0 : ground.depth, skirt ? 0 : ground.glow, ground.along);
    return positions.length / 3 - 1;
  };
  const corners = Array.from({ length: 6 }, (_, k) => [
    Math.cos(Math.PI / 6 + (k * Math.PI) / 3),
    Math.sin(Math.PI / 6 + (k * Math.PI) / 3),
  ]);
  for (let wedge = 0; wedge < 6; wedge += 1) {
    const [ax, az] = corners[wedge];
    const [bx, bz] = corners[(wedge + 1) % 6];
    const rows: number[][] = [];
    for (let row = 0; row <= RIFT_TILE_STEPS; row += 1) {
      rows.push([]);
      for (let column = 0; column <= RIFT_TILE_STEPS - row; column += 1) {
        const a = row / RIFT_TILE_STEPS;
        const b = column / RIFT_TILE_STEPS;
        rows[row].push(vertex(ax * a + bx * b, az * a + bz * b));
      }
    }
    for (let row = 0; row < RIFT_TILE_STEPS; row += 1) {
      for (let column = 0; column < RIFT_TILE_STEPS - row; column += 1) {
        indices.push(rows[row][column], rows[row][column + 1], rows[row + 1][column]);
        if (column < RIFT_TILE_STEPS - row - 1)
          indices.push(rows[row + 1][column], rows[row][column + 1], rows[row + 1][column + 1]);
      }
    }
    const top = [vertex(ax, az), vertex(bx, bz)];
    const bottom = [vertex(ax, az, true), vertex(bx, bz, true)];
    indices.push(top[0], bottom[0], top[1], top[1], bottom[0], bottom[1]);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("terrainRift", new Float32BufferAttribute(rift, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

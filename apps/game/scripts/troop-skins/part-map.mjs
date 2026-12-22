const INK_BLEED = 16;

export function bakePartMap(primitive, size) {
  const map = {
    size,
    island: new Int32Array(size * size).fill(-1),
    position: new Float32Array(size * size * 3),
  };
  const read = (name) => {
    const accessor = primitive.getAttribute(name);
    return Array.from({ length: accessor.getCount() }, (_, index) => accessor.getElement(index, []));
  };
  const [positions, uvs] = [read("POSITION"), read("TEXCOORD_0")];
  const indices = primitive.getIndices().getArray();
  for (let at = 0; at < indices.length; at += 3) {
    const corners = [indices[at], indices[at + 1], indices[at + 2]];
    fillTriangle(
      map,
      corners.map((corner) => uvs[corner].map((value) => value * size)),
      corners.map((corner) => positions[corner]),
    );
  }
  labelIslands(map);
  return map;
}

export function selectPart(map, { at, within }) {
  const wanted = at && new Set(at.map(([u, v]) => islandUnder(map, u, v)));
  const mask = new Uint8Array(map.size * map.size);
  for (let texel = 0; texel < mask.length; texel++) {
    const island = map.island[texel];
    if (island < 0 || (wanted && !wanted.has(island))) continue;
    if (isWithin(map, texel, within)) mask[texel] = 1;
  }
  return mask;
}

export function edgeDistances(map, mask, within) {
  const { size } = map;
  const distances = new Float32Array(size * size).fill(Infinity);
  for (let texel = 0; texel < mask.length; texel++) {
    if (mask[texel] && isIslandEdge(map, texel) && isWithin(map, texel, within)) distances[texel] = 0.5;
  }
  sweepDistances(distances, size, 1);
  sweepDistances(distances, size, -1);
  return distances;
}

export function bleedPastIslands(map, pixels) {
  const { size } = map;
  let known = Uint8Array.from(map.island, (island) => (island >= 0 ? 1 : 0));
  for (let pass = 0; pass < INK_BLEED; pass++) {
    const next = Uint8Array.from(known);
    for (let texel = 0; texel < known.length; texel++) {
      if (known[texel]) continue;
      const from = neighboursOf(texel, size).find((neighbour) => known[neighbour]);
      if (from === undefined) continue;
      for (let channel = 0; channel < 3; channel++) pixels[texel * 4 + channel] = pixels[from * 4 + channel];
      next[texel] = 1;
    }
    known = next;
  }
}

function fillTriangle(map, uv, corners) {
  const { size } = map;
  const [a, b, c] = uv;
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  if (Math.abs(area) < 1e-9) return;
  const span = (axis) => [
    Math.max(0, Math.floor(Math.min(a[axis], b[axis], c[axis]) - 1)),
    Math.min(size - 1, Math.ceil(Math.max(a[axis], b[axis], c[axis]) + 1)),
  ];
  const [[left, right], [top, bottom]] = [span(0), span(1)];
  for (let row = top; row <= bottom; row++) {
    for (let column = left; column <= right; column++) {
      const [x, y] = [column + 0.5, row + 0.5];
      const second = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area;
      const third = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area;
      const first = 1 - second - third;
      if (Math.min(first, second, third) < -1e-3) continue;
      const texel = row * size + column;
      map.island[texel] = 0;
      for (let axis = 0; axis < 3; axis++) {
        map.position[texel * 3 + axis] =
          first * corners[0][axis] + second * corners[1][axis] + third * corners[2][axis];
      }
    }
  }
}

function labelIslands(map) {
  const seen = new Uint8Array(map.island.length);
  let label = 0;
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || map.island[start] < 0) continue;
    const waiting = [start];
    seen[start] = 1;
    while (waiting.length > 0) {
      const texel = waiting.pop();
      map.island[texel] = label;
      for (const neighbour of neighboursOf(texel, map.size)) {
        if (seen[neighbour] || map.island[neighbour] < 0) continue;
        seen[neighbour] = 1;
        waiting.push(neighbour);
      }
    }
    label += 1;
  }
}

function islandUnder(map, u, v) {
  const island = map.island[v * map.size + u];
  if (island < 0) throw new Error(`No part of the mesh is painted at ${u},${v}`);
  return island;
}

function isIslandEdge(map, texel) {
  const neighbours = neighboursOf(texel, map.size);
  return neighbours.length < 4 || neighbours.some((neighbour) => map.island[neighbour] !== map.island[texel]);
}

function isWithin(map, texel, within) {
  if (!within) return true;
  return within.some((box) =>
    box.every((range, axis) => {
      if (!range) return true;
      const value = map.position[texel * 3 + axis];
      return value >= range[0] && value <= range[1];
    }),
  );
}

function neighboursOf(texel, size) {
  const column = texel % size;
  const found = [];
  if (column > 0) found.push(texel - 1);
  if (column < size - 1) found.push(texel + 1);
  if (texel >= size) found.push(texel - size);
  if (texel < size * (size - 1)) found.push(texel + size);
  return found;
}

function sweepDistances(distances, size, direction) {
  const steps = [
    [-1, 0, 1],
    [0, -1, 1],
    [-1, -1, Math.SQRT2],
    [1, -1, Math.SQRT2],
  ];
  for (let step = 0; step < size * size; step++) {
    const texel = direction > 0 ? step : size * size - 1 - step;
    const [column, row] = [texel % size, Math.floor(texel / size)];
    for (const [dx, dy, length] of steps) {
      const [x, y] = [column + dx * direction, row + dy * direction];
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      distances[texel] = Math.min(distances[texel], distances[y * size + x] + length);
    }
  }
}

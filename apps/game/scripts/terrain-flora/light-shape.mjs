import { add, centreOf, length, mean, mix, normalise, scale, subtract } from "./vectors.mjs";

const LEAF_TRIANGLES = 2;
const SAME_PLACE = 1_000;
const SQUARE_FOR_ROUND = 1.15;

export function lightShape(plant, look) {
  const { leaves, hearts, wood } = partsOf(plant);
  const shape = { positions: [], normals: [], colours: [], bend: [], foliage: [], indices: [] };
  addTrunk(shape, wood, look.trunk);
  for (const heart of gather(hearts, look.hearts)) addHeart(shape, heart, leaves, look);
  for (const spray of gather(leaves, look.leaves)) addSpray(shape, spray, look);
  return keptWithin(shape, boundsOf(plant.positions));
}

export function boundsOf(points) {
  const sides = [0, 1, 2].map((axis) => points.map((point) => point[axis]));
  return { least: sides.map((side) => Math.min(...side)), most: sides.map((side) => Math.max(...side)) };
}

export function partsOf(plant) {
  const parts = joinedTriangles(plant.positions).map((triangles) =>
    triangles.map((triangle) => [0, 1, 2].map((corner) => vertexOf(plant, triangle * 3 + corner))),
  );
  const isLeafy = (part) => part[0][0].foliage > 0.5;
  return {
    leaves: parts.filter((part) => isLeafy(part) && part.length === LEAF_TRIANGLES),
    hearts: parts.filter((part) => isLeafy(part) && part.length > LEAF_TRIANGLES),
    wood: parts.filter((part) => !isLeafy(part)),
  };
}

const vertexOf = (plant, index) => ({
  position: plant.positions[index],
  normal: plant.normals[index],
  colour: plant.colours[index],
  bend: plant.bend[index],
  foliage: plant.foliage[index],
});

function joinedTriangles(positions) {
  const places = new Map();
  const placeOf = (point) => {
    const key = point.map((value) => Math.round(value * SAME_PLACE)).join(":");
    if (!places.has(key)) places.set(key, places.size);
    return places.get(key);
  };
  const corners = positions.map(placeOf);
  const parent = [...places.values()];
  const rootOf = (place) => {
    let root = place;
    while (parent[root] !== root) root = parent[root];
    return root;
  };
  for (let index = 0; index < corners.length; index += 3)
    for (const next of [1, 2]) parent[rootOf(corners[index + next])] = rootOf(corners[index]);
  const parts = new Map();
  for (let index = 0; index < corners.length; index += 3) {
    const root = rootOf(corners[index]);
    parts.set(root, [...(parts.get(root) ?? []), index / 3]);
  }
  return [...parts.values()];
}

const verticesOf = (triangles) => triangles.flat();
const middleOf = (part) => centreOf(verticesOf(part).map(({ position }) => position));

function gather(parts, count) {
  if (count === 0) return [];
  const middles = parts.map(middleOf);
  const seeds = [middles.reduce((highest, middle) => (middle[1] > highest[1] ? middle : highest))];
  const farFromSeeds = (middle) => Math.min(...seeds.map((seed) => length(subtract(middle, seed))));
  while (seeds.length < Math.min(count, parts.length))
    seeds.push(middles.reduce((best, middle) => (farFromSeeds(middle) > farFromSeeds(best) ? middle : best)));
  let groups = [];
  for (let round = 0; round < 12; round++) {
    groups = seeds.map(() => []);
    middles.forEach((middle, index) => {
      const away = seeds.map((seed) => length(subtract(middle, seed)));
      groups[away.indexOf(Math.min(...away))].push(index);
    });
    groups.forEach((group, seed) => {
      if (group.length > 0) seeds[seed] = centreOf(group.map((index) => middles[index]));
    });
  }
  return groups.filter((group) => group.length > 0).map((group) => group.map((index) => parts[index]));
}

function addSpray(shape, spray, { leafSize }) {
  const centre = centreOf(spray.map(middleOf));
  const leaf = spray.reduce((nearest, other) =>
    length(subtract(middleOf(other), centre)) < length(subtract(middleOf(nearest), centre)) ? other : nearest,
  );
  const vertices = verticesOf(spray.flat());
  const colour = mean(vertices.map((vertex) => vertex.colour));
  const normal = normalise(mean(vertices.map((vertex) => vertex.normal)));
  const middle = middleOf(leaf);
  const corners = new Map();
  for (const vertex of verticesOf(leaf)) corners.set(vertex.position.join(":"), vertex);
  const first = shape.positions.length;
  const order = [...corners.keys()];
  for (const { position, bend } of corners.values()) {
    const at = add(middle, scale(subtract(position, middle), leafSize));
    push(shape, { position: at, normal, colour, bend, foliage: 1 });
  }
  for (const triangle of leaf)
    shape.indices.push(...triangle.map(({ position }) => first + order.indexOf(position.join(":"))));
}

const turned = ([x, y, z], turn) => [
  x * Math.cos(turn) + z * Math.sin(turn),
  y,
  z * Math.cos(turn) - x * Math.sin(turn),
];

const BALL = {
  points: [
    [0, 1, 0],
    [1, 0.1, 0],
    [0.31, 0.1, 0.95],
    [-0.81, 0.1, 0.59],
    [-0.81, 0.1, -0.59],
    [0.31, 0.1, -0.95],
    [0, -0.85, 0],
  ],
  faces: [
    [0, 2, 1],
    [0, 3, 2],
    [0, 4, 3],
    [0, 5, 4],
    [0, 1, 5],
    [6, 1, 2],
    [6, 2, 3],
    [6, 3, 4],
    [6, 4, 5],
    [6, 5, 1],
  ],
};

function addHeart(shape, heart, leaves, { heartSize, heartLight = 0.6, tiers = 0 }) {
  if (tiers > 0) return addTiers(shape, heart, leaves, { tiers, heartSize, heartLight });
  const vertices = verticesOf(heart.flat());
  const { least, most } = boundsOf(vertices.map(({ position }) => position));
  const centre = scale(add(least, most), 0.5);
  const half = scale(subtract(most, least), 0.5 * heartSize);
  const dark = mean(vertices.map(({ colour }) => colour));
  const first = shape.positions.length;
  const turn = first * 1.7;
  for (const upright of BALL.points) {
    const point = turned(upright, turn);
    const position = centre.map((value, axis) => value + point[axis] * half[axis]);
    push(shape, {
      position,
      normal: normalise(point.map((value, axis) => value / half[axis])),
      colour: mix(dark, leafColourNear(leaves, position), heartLight),
      bend: bendNear(vertices, position),
      foliage: 1,
    });
  }
  for (const face of BALL.faces) shape.indices.push(...face.map((corner) => first + corner));
}

function addTiers(shape, heart, leaves, { tiers, heartSize, heartLight }) {
  const vertices = verticesOf(heart.flat());
  const { least, most } = boundsOf(vertices.map(({ position }) => position));
  const dark = mean(vertices.map(({ colour }) => colour));
  const leafy = leaves.flatMap(verticesOf);
  const tall = most[1] - least[1];
  const sides = 5;
  for (let tier = 0; tier < tiers; tier++) {
    const foot = least[1] + (tall * tier) / tiers;
    const tip = Math.min(most[1], foot + (tall / tiers) * 1.55);
    const around = leafy.filter(({ position }) => position[1] > foot && position[1] < foot + tall / tiers);
    const axis = centreOf(vertices.map(({ position }) => position));
    const wide = quantile(
      around.map(({ position }) => Math.hypot(position[0] - axis[0], position[2] - axis[2])),
      0.75,
    );
    const first = shape.positions.length;
    const top = [axis[0], tip, axis[2]];
    push(shape, {
      position: top,
      normal: [0, 1, 0],
      colour: mix(dark, leafColourNear(leaves, top), heartLight),
      bend: bendNear(vertices, top),
      foliage: 1,
    });
    for (let side = 0; side < sides; side++) {
      const turn = ((side + tier * 0.5) / sides) * Math.PI * 2;
      const position = [axis[0] + Math.cos(turn) * wide * heartSize, foot, axis[2] + Math.sin(turn) * wide * heartSize];
      push(shape, {
        position,
        normal: normalise([Math.cos(turn), 0.45, Math.sin(turn)]),
        colour: mix(dark, leafColourNear(leaves, position), heartLight * 0.6),
        bend: bendNear(vertices, position),
        foliage: 1,
      });
    }
    for (let side = 0; side < sides; side++)
      shape.indices.push(first, first + 1 + ((side + 1) % sides), first + 1 + side);
  }
}

function addTrunk(shape, wood, { heights, knownTo = Infinity, sides = 4 } = { heights: [] }) {
  heights.slice(1).forEach((top, index) => {
    const foot = heights[index];
    const middle = sectionAt(wood, Math.min(knownTo, (foot + top) / 2));
    const first = shape.positions.length;
    for (const height of [foot, top]) {
      const { centre, radius } = sectionAt(wood, Math.min(knownTo, top - 0.01, Math.max(foot + 0.01, height)));
      for (let side = 0; side < sides; side++) {
        const turn = ((side + 0.5) / sides) * Math.PI * 2;
        const out = [Math.cos(turn), 0, Math.sin(turn)];
        push(shape, {
          position: [
            centre[0] + out[0] * radius * SQUARE_FOR_ROUND,
            height,
            centre[2] + out[2] * radius * SQUARE_FOR_ROUND,
          ],
          normal: out,
          colour: middle.colour,
          bend: 0,
          foliage: 0,
        });
      }
    }
    for (let side = 0; side < sides; side++) {
      const [a, b] = [first + side, first + ((side + 1) % sides)];
      shape.indices.push(a, a + sides, b, b, a + sides, b + sides);
    }
  });
}

function sectionAt(wood, height) {
  const sections = wood.map((part) => cutAt(part, height)).filter((points) => points.length > 2);
  if (sections.length === 0) throw new Error(`No trunk stands at ${height}`);
  const rounds = sections.map((points) => {
    const centre = centreOf(points.map(({ position }) => position));
    const radius = mean(points.map(({ position }) => [length(subtract(position, centre))]))[0];
    return { centre, radius, colour: mean(points.map(({ colour }) => colour)) };
  });
  return rounds.reduce((widest, round) => (round.radius > widest.radius ? round : widest));
}

const cutAt = (part, height) =>
  part.flatMap((triangle) =>
    triangle.flatMap((from, corner) => {
      const to = triangle[(corner + 1) % 3];
      const [low, high] = [from.position[1], to.position[1]];
      if (low < height === high < height) return [];
      const share = (height - low) / (high - low);
      return [{ position: mix(from.position, to.position, share), colour: mix(from.colour, to.colour, share) }];
    }),
  );

function push(shape, { position, normal, colour, bend, foliage }) {
  shape.positions.push(position);
  shape.normals.push(normal);
  shape.colours.push(colour);
  shape.bend.push(bend);
  shape.foliage.push(foliage);
}

function keptWithin(shape, { least, most }) {
  shape.positions = shape.positions.map((point) =>
    point.map((value, axis) => Math.min(most[axis], Math.max(least[axis], value))),
  );
  return shape;
}

const nearest = (vertices, position, count) =>
  vertices
    .map((vertex) => [length(subtract(vertex.position, position)), vertex])
    .sort(([a], [b]) => a - b)
    .slice(0, count)
    .map(([, vertex]) => vertex);

const leafColourNear = (leaves, position) =>
  mean(nearest(leaves.flatMap(verticesOf), position, 24).map(({ colour }) => colour));

const bendNear = (vertices, position) => nearest(vertices, position, 1)[0].bend;

function quantile(values, share) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? 0;
}

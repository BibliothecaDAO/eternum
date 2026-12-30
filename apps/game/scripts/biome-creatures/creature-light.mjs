import { MeshoptSimplifier } from "meshoptimizer";

const NORMAL_WEIGHT = 0.2;
const COLOUR_WEIGHT = 1.5;
const ANY_ERROR = 1;

export async function lightCreature(creature, triangles) {
  await MeshoptSimplifier.ready;
  const { mesh, skin } = creature;
  const [thinned] = MeshoptSimplifier.simplifyWithAttributes(
    mesh.indices,
    mesh.positions,
    3,
    looksOf(mesh),
    6,
    [NORMAL_WEIGHT, NORMAL_WEIGHT, NORMAL_WEIGHT, COLOUR_WEIGHT, COLOUR_WEIGHT, COLOUR_WEIGHT],
    null,
    triangles * 3,
    ANY_ERROR,
  );
  const kept = [...new Set(thinned)];
  const placeOf = new Map(kept.map((point, place) => [point, place]));
  const keep = (values, width) =>
    values.constructor.from(kept.flatMap((point) => [...values.subarray(point * width, (point + 1) * width)]));
  return {
    ...creature,
    skin: { joints: keep(skin.joints, 4), weights: keep(skin.weights, 4) },
    mesh: {
      positions: keep(mesh.positions, 3),
      normals: keep(mesh.normals, 3),
      colours: keep(mesh.colours, 3),
      uvs: keep(mesh.uvs, 2),
      indices: mesh.indices.constructor.from(thinned, (point) => placeOf.get(point)),
    },
  };
}

function looksOf({ normals, colours }) {
  return Float32Array.from({ length: normals.length * 2 }, (_, at) => {
    const [point, value] = [Math.floor(at / 6), at % 6];
    return value < 3 ? normals[point * 3 + value] : colours[point * 3 + value - 3];
  });
}

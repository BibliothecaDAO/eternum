import { MeshoptSimplifier } from "meshoptimizer";

const NORMAL_WEIGHT = 0.3;
const PICTURE_WEIGHT = 0.5;
const ANY_ERROR = 1;

export async function thinPiece(document, primitive, triangles) {
  await MeshoptSimplifier.ready;
  const indices = Uint32Array.from(primitive.getIndices().getArray());
  if (indices.length <= triangles * 3) return;
  const [thinned] = MeshoptSimplifier.simplifyWithAttributes(
    indices,
    floatsOf(primitive.getAttribute("POSITION"), 3),
    3,
    looksOf(primitive),
    5,
    [NORMAL_WEIGHT, NORMAL_WEIGHT, NORMAL_WEIGHT, PICTURE_WEIGHT, PICTURE_WEIGHT],
    null,
    triangles * 3,
    ANY_ERROR,
    ["Permissive"],
  );
  keepOnly(document, primitive, thinned);
}

function looksOf(primitive) {
  const normals = floatsOf(primitive.getAttribute("NORMAL"), 3);
  const picture = floatsOf(primitive.getAttribute("TEXCOORD_0"), 2);
  return Float32Array.from({ length: (normals.length / 3) * 5 }, (_, at) => {
    const [point, value] = [Math.floor(at / 5), at % 5];
    return value < 3 ? normals[point * 3 + value] : picture[point * 2 + value - 3];
  });
}

function floatsOf(accessor, width) {
  const values = new Float32Array(accessor.getCount() * width);
  for (let point = 0; point < accessor.getCount(); point++)
    values.set(accessor.getElement(point, []).slice(0, width), point * width);
  return values;
}

export function keepOnly(document, primitive, thinned) {
  const kept = [...new Set(thinned)];
  const placeOf = new Map(kept.map((point, place) => [point, place]));
  const buffer = document.getRoot().listBuffers()[0];
  for (const semantic of primitive.listSemantics()) {
    const whole = primitive.getAttribute(semantic);
    const width = whole.getElementSize();
    const from = whole.getArray();
    const values = new from.constructor(kept.length * width);
    kept.forEach((point, place) => values.set(from.subarray(point * width, (point + 1) * width), place * width));
    primitive.setAttribute(semantic, copyOf(document, whole, values, buffer));
  }
  const corners = Uint16Array.from(thinned, (point) => placeOf.get(point));
  primitive.setIndices(document.createAccessor().setType("SCALAR").setArray(corners).setBuffer(buffer));
}

const copyOf = (document, whole, values, buffer) =>
  document
    .createAccessor()
    .setType(whole.getType())
    .setNormalized(whole.getNormalized())
    .setArray(values)
    .setBuffer(buffer);

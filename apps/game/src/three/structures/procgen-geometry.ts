import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";

const QUANTIZE_SCALE = 100_000;
const MIN_NORMAL_LENGTH_SQ = 1e-12;
const CREASE_ANGLE_DEGREES = 42;

export function flatCopyOf(geometry: BufferGeometry): BufferGeometry {
  return geometry.index ? geometry.toNonIndexed() : new BufferGeometry().copy(geometry);
}

export function computeCreaseNormals(geometry: BufferGeometry): BufferGeometry {
  const flat = flatCopyOf(geometry);
  const positions = flat.getAttribute("position");
  const vertexCount = positions.count;
  const faceCount = Math.floor(vertexCount / 3);
  const cosThreshold = Math.cos((CREASE_ANGLE_DEGREES * Math.PI) / 180);

  const faceNormals = new Float32Array(faceCount * 3);
  const buckets = new Map<string, number[]>();

  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const ab = new Vector3();
  const ac = new Vector3();
  const fn = new Vector3();

  for (let f = 0; f < faceCount; f++) {
    const i0 = f * 3;
    a.fromBufferAttribute(positions, i0);
    b.fromBufferAttribute(positions, i0 + 1);
    c.fromBufferAttribute(positions, i0 + 2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    fn.crossVectors(ab, ac);
    if (fn.lengthSq() > MIN_NORMAL_LENGTH_SQ) {
      fn.normalize();
    } else {
      fn.set(0, 1, 0);
    }
    faceNormals[f * 3] = fn.x;
    faceNormals[f * 3 + 1] = fn.y;
    faceNormals[f * 3 + 2] = fn.z;

    for (let k = 0; k < 3; k++) {
      const vi = i0 + k;
      const key = positionBucketKey(positions.getX(vi), positions.getY(vi), positions.getZ(vi));
      const list = buckets.get(key);
      if (list) {
        list.push(f);
      } else {
        buckets.set(key, [f]);
      }
    }
  }

  const normals = new Float32Array(vertexCount * 3);
  for (let f = 0; f < faceCount; f++) {
    const fx = faceNormals[f * 3]!;
    const fy = faceNormals[f * 3 + 1]!;
    const fz = faceNormals[f * 3 + 2]!;
    const i0 = f * 3;

    for (let k = 0; k < 3; k++) {
      const vi = i0 + k;
      const key = positionBucketKey(positions.getX(vi), positions.getY(vi), positions.getZ(vi));
      const adjacentFaces = buckets.get(key)!;
      let sx = 0;
      let sy = 0;
      let sz = 0;
      for (const other of adjacentFaces) {
        const ox = faceNormals[other * 3]!;
        const oy = faceNormals[other * 3 + 1]!;
        const oz = faceNormals[other * 3 + 2]!;
        if (fx * ox + fy * oy + fz * oz >= cosThreshold) {
          sx += ox;
          sy += oy;
          sz += oz;
        }
      }
      const lenSq = sx * sx + sy * sy + sz * sz;
      if (lenSq > MIN_NORMAL_LENGTH_SQ) {
        const inv = 1 / Math.sqrt(lenSq);
        normals[vi * 3] = sx * inv;
        normals[vi * 3 + 1] = sy * inv;
        normals[vi * 3 + 2] = sz * inv;
      } else {
        normals[vi * 3] = fx;
        normals[vi * 3 + 1] = fy;
        normals[vi * 3 + 2] = fz;
      }
    }
  }

  flat.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  const indexed = weldVertices(flat, 1e-6);
  flat.dispose();
  indexed.computeBoundingBox();
  indexed.computeBoundingSphere();
  return indexed;
}

function positionBucketKey(x: number, y: number, z: number): string {
  return `${Math.round(x * QUANTIZE_SCALE)},${Math.round(y * QUANTIZE_SCALE)},${Math.round(z * QUANTIZE_SCALE)}`;
}

export function weldVertices(geometry: BufferGeometry, tolerance: number): BufferGeometry {
  if (Object.keys(geometry.morphAttributes).length > 0) throw new Error("weldVertices keeps no morph attributes");
  const names = Object.keys(geometry.attributes);
  const sources = names.map((name) => geometry.getAttribute(name));
  const width = sources.reduce((sum, source) => sum + source.itemSize, 0);
  const multiplier = Math.pow(10, Math.log10(1 / tolerance));
  const additive = tolerance * 0.5 * multiplier;
  const index = geometry.getIndex();
  const vertices = geometry.getAttribute("position").count;
  const count = index ? index.count : vertices;
  const keys = new Int32Array(vertices * width);
  const mapped = index ? new Int32Array(vertices).fill(-1) : null;
  const chains = new Map<number, number[]>();
  const kept: number[] = [];
  const newIndices: number[] = [];
  for (let at = 0; at < count; at += 1) {
    const vertex = index ? index.getX(at) : at;
    if (mapped && mapped[vertex]! >= 0) {
      newIndices.push(mapped[vertex]!);
      continue;
    }
    const key = vertex * width;
    let hash = 2166136261;
    let slot = 0;
    for (const source of sources) {
      for (let component = 0; component < source.itemSize; component += 1) {
        const quantized = ~~(source.getComponent(vertex, component) * multiplier + additive);
        keys[key + slot] = quantized;
        hash = Math.imul(hash ^ quantized, 16777619);
        slot += 1;
      }
    }
    const chain = chains.get(hash);
    const same = chain?.find((candidate) => sameKey(keys, kept[candidate]! * width, key, width));
    if (mapped) mapped[vertex] = same ?? kept.length;
    if (same !== undefined) {
      newIndices.push(same);
      continue;
    }
    kept.push(vertex);
    if (chain) chain.push(kept.length - 1);
    else chains.set(hash, [kept.length - 1]);
    newIndices.push(kept.length - 1);
  }
  const welded = geometry.clone();
  names.forEach((name, slot) => welded.setAttribute(name, keptAttribute(sources[slot]!, kept)));
  welded.setIndex(newIndices);
  return welded;
}

function sameKey(keys: Int32Array, kept: number, key: number, width: number): boolean {
  for (let slot = 0; slot < width; slot += 1) if (keys[kept + slot] !== keys[key + slot]) return false;
  return true;
}

function keptAttribute(source: BufferGeometry["attributes"][string], kept: readonly number[]) {
  const Attribute = source.constructor as new (
    array: ArrayLike<number>,
    itemSize: number,
    normalized: boolean,
  ) => typeof source;
  const array = new (source.array.constructor as new (length: number) => typeof source.array)(
    kept.length * source.itemSize,
  );
  const welded = new Attribute(array, source.itemSize, source.normalized);
  kept.forEach((vertex, at) => {
    for (let component = 0; component < source.itemSize; component += 1) {
      welded.setComponent(at, component, source.getComponent(vertex, component));
    }
  });
  return welded;
}

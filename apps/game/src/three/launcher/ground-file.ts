import type { HexPosition } from "@bibliothecadao/types";

import type {
  PreparedTerrainPage,
  TerrainGeometryBuffers,
  TerrainPageRequest,
  TerrainPropInstance,
} from "@/three/terrain/terrain-types";
import { VERTEX_FLOATS } from "@/three/terrain/terrain-vertex";
import { fromRenderHex, toRenderHex, worldOrigin } from "@/three/world-origin";

import type { GroundName, ShapeName } from "./grounds";

export type LandField = Exclude<keyof typeof VERTEX_FLOATS, "basaltWeights" | "rift">;

const FIELD_STEPS: Record<LandField, number> = {
  positions: 16_384,
  normals: 1_024,
  colors: 1_024,
  tints: 512,
  climate: 1_024,
  roughness: 512,
  shore: 512,
  waterDepth: 4_096,
  uvs: 1,
};
const LAND_FIELDS = Object.keys(FIELD_STEPS) as LandField[];

export type Land = Pick<PreparedTerrainPage, "buffers" | "waterBuffers">;
export type Growth = Pick<PreparedTerrainPage, "propInstances" | "shroudInstances" | "diagnostics" | "fingerprint">;

interface MeshHead {
  vertices: number;
  indices: number;
  bounds: TerrainGeometryBuffers["bounds"];
}

export const landFile = (shape: ShapeName) => `grounds/${shape}.land`;
export const growthFile = (ground: GroundName) => `grounds/${ground}.growth`;

export function packLand({ buffers, waterBuffers }: Land): Promise<ArrayBuffer> {
  const meshes = waterBuffers ? [buffers, waterBuffers] : [buffers];
  const heads: MeshHead[] = meshes.map(({ positions, indices, bounds }) => ({
    vertices: positions.length / 3,
    indices: indices.length,
    bounds,
  }));
  const head = new TextEncoder().encode(JSON.stringify(heads));
  const planes = meshes.flatMap((mesh) => [
    bytePlanes(mesh.indices, 1, 1),
    ...LAND_FIELDS.map((name) => bytePlanes(mesh[name], VERTEX_FLOATS[name], FIELD_STEPS[name])),
  ]);
  return pressed([new Uint8Array(Uint32Array.of(head.length).buffer), head, ...planes]);
}

export async function unpackLand(file: ArrayBuffer, breathe: () => Promise<void>): Promise<Land> {
  const bytes = new Uint8Array(await released(file));
  const headLength = new DataView(bytes.buffer).getUint32(0, true);
  const heads = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + headLength))) as MeshHead[];
  let at = 4 + headLength;
  const read = <Values extends Float32Array | Uint32Array>(into: Values, size: number, steps: number): Values => {
    fromBytePlanes(bytes.subarray(at, at + into.length * 4), into, size, steps);
    at += into.length * 4;
    return into;
  };
  const meshes: TerrainGeometryBuffers[] = [];
  for (const { vertices, indices, bounds } of heads) {
    const mesh: Partial<TerrainGeometryBuffers> = { bounds, indices: read(new Uint32Array(indices), 1, 1) };
    for (const name of LAND_FIELDS) {
      const size = VERTEX_FLOATS[name];
      mesh[name] = read(new Float32Array(vertices * size), size, FIELD_STEPS[name]);
      await breathe();
    }
    meshes.push(mesh as TerrainGeometryBuffers);
  }
  return { buffers: meshes[0]!, waterBuffers: meshes[1] ?? null };
}

export const packGrowth = ({
  propInstances,
  shroudInstances,
  diagnostics,
  fingerprint,
}: Growth): Promise<ArrayBuffer> => {
  const growth: Growth = {
    propInstances: propInstances.map((prop) => ({ ...prop, ...drawnOwner(prop) })),
    shroudInstances: shroudInstances.map((shroud) => ({ ...shroud, ...toRenderHex(shroud.col, shroud.row) })),
    diagnostics,
    fingerprint,
  };
  const text = JSON.stringify(growth, (_, value: unknown) => (typeof value === "number" ? rounded(value) : value));
  return pressed([new TextEncoder().encode(text)]);
};

export const unpackGrowth = async (file: ArrayBuffer): Promise<Growth> =>
  JSON.parse(new TextDecoder().decode(await released(file))) as Growth;

export const pageOf = (request: TerrainPageRequest, land: Land, growth: Growth): PreparedTerrainPage => ({
  ...land,
  ...growth,
  request,
  origin: worldOrigin(),
  propInstances: growth.propInstances.map((prop) => ({ ...prop, ...mapOwner(prop) })),
  shroudInstances: growth.shroudInstances.map((shroud) => ({ ...shroud, ...fromRenderHex(shroud.col, shroud.row) })),
});

const drawnOwner = ({ ownerCol, ownerRow }: TerrainPropInstance) => ownerAt(toRenderHex(ownerCol, ownerRow));
const mapOwner = ({ ownerCol, ownerRow }: TerrainPropInstance) => ownerAt(fromRenderHex(ownerCol, ownerRow));
const ownerAt = ({ col, row }: HexPosition) => ({ ownerCol: col, ownerRow: row });

const rounded = (value: number) => Math.round(value * 10_000) / 10_000;

function bytePlanes(values: Float32Array | Uint32Array, size: number, steps: number): Uint8Array<ArrayBuffer> {
  const { length } = values;
  const planes = new Uint8Array(length * 4);
  for (let index = 0; index < length; index += 1) {
    const step = Math.round(values[index]! * steps);
    const before = index < size ? 0 : Math.round(values[index - size]! * steps);
    const change = step - before;
    const coded = (change << 1) ^ (change >> 31);
    for (let plane = 0; plane < 4; plane += 1) planes[plane * length + index] = coded >>> (plane * 8);
  }
  return planes;
}

function fromBytePlanes(planes: Uint8Array, into: Float32Array | Uint32Array, size: number, steps: number): void {
  const { length } = into;
  const last = new Int32Array(size);
  for (let index = 0; index < length; index += 1) {
    const coded =
      planes[index]! |
      (planes[length + index]! << 8) |
      (planes[length * 2 + index]! << 16) |
      (planes[length * 3 + index]! << 24);
    const step = (last[index % size]! += (coded >>> 1) ^ -(coded & 1));
    into[index] = step / steps;
  }
}

const pressed = (parts: readonly Uint8Array<ArrayBuffer>[]) => {
  const whole = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return through(whole.buffer, new CompressionStream("gzip"));
};

const released = (file: ArrayBuffer) => through(file, new DecompressionStream("gzip"));

const through = (bytes: ArrayBuffer, stream: CompressionStream | DecompressionStream): Promise<ArrayBuffer> =>
  new Response(new Response(bytes).body!.pipeThrough(stream)).arrayBuffer();

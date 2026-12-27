import { AnimationMixer, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { encodeGlb, parseGlb } from "../lib/model-io.mjs";
import { PORTRAIT } from "../../src/three/characters/clip-troops/clip-troop-models.ts";

const SAMPLES = 3;
const MARGIN = 6;
const WIDTH = (PORTRAIT.halfWidth + MARGIN) * 2 * SAMPLES;
const HEIGHT = (PORTRAIT.height + 2 * MARGIN) * SAMPLES;

export async function visiblePieces(bytes, pose) {
  const { json, chunks } = parseGlb(Buffer.from(bytes));
  json.materials = json.materials.map(() => ({}));
  json.images = [];
  json.textures = [];
  json.extensionsRequired = [];
  const glb = encodeGlb({ json, chunks });
  const { scene, animations, parser } = await new GLTFLoader().parseAsync(new Uint8Array(glb).buffer, "");
  scene.scale.setScalar(pose.scale);
  scene.position.y = pose.y;
  scene.rotation.y = pose.yaw;
  const parts = [];
  scene.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const { meshes, primitives } = parser.associations.get(mesh);
    parts.push({ mesh, meshes, primitives, keep: new Set() });
  });
  const mixer = new AnimationMixer(scene);
  for (const clip of animations) {
    const action = mixer.clipAction(clip).play();
    const frames = Math.ceil(clip.duration * 18);
    for (let i = 0; i < frames; i++) {
      mixer.setTime((clip.duration * i) / frames);
      scene.updateMatrixWorld(true);
      for (const { mesh } of parts) mesh.skeleton?.update();
      capture(parts, 0, 0);
      capture(parts, 0, 0.2);
      capture(parts, -0.2, 0.35);
      capture(parts, 0.2, 0.35);
    }
    action.stop();
  }
  return parts;
}

function capture(parts, across, above) {
  const depth = new Float32Array(WIDTH * HEIGHT).fill(-Infinity);
  const owners = new Int32Array(depth.length).fill(-1);
  const triangles = new Int32Array(depth.length);
  for (const [owner, { mesh }] of parts.entries()) {
    const points = Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) =>
      mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld),
    );
    for (const p of points) {
      p.x = (p.x - p.z * across + PORTRAIT.halfWidth + MARGIN) * SAMPLES;
      p.y = (p.y - p.z * above - PORTRAIT.floor + MARGIN) * SAMPLES;
    }
    const indices = mesh.geometry.index.array;
    for (let i = 0; i < indices.length; i += 3) {
      const a = points[indices[i]],
        b = points[indices[i + 1]],
        c = points[indices[i + 2]];
      const x0 = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x))),
        x1 = Math.min(WIDTH - 1, Math.max(a.x, b.x, c.x));
      const y0 = Math.max(0, Math.ceil(Math.min(a.y, b.y, c.y))),
        y1 = Math.min(HEIGHT - 1, Math.max(a.y, b.y, c.y));
      if (x0 > x1 || y0 > y1) continue;
      const bx = b.x - a.x,
        by = b.y - a.y,
        cx = c.x - a.x,
        cy = c.y - a.y;
      const area = bx * cy - cx * by;
      if (!area) continue;
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const u = ((x - a.x) * cy - (y - a.y) * cx) / area;
          const v = ((y - a.y) * bx - (x - a.x) * by) / area;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const z = a.z + u * (b.z - a.z) + v * (c.z - a.z);
          const at = y * WIDTH + x;
          if (z <= depth[at]) continue;
          depth[at] = z;
          owners[at] = owner;
          triangles[at] = i;
        }
    }
  }
  for (let i = 0; i < depth.length; i++) if (owners[i] >= 0) parts[owners[i]].keep.add(triangles[i]);
}

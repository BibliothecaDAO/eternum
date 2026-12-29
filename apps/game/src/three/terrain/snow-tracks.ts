import { BiomeTypeToId } from "@bibliothecadao/types/terrain";
import { WORLDMAP_CAMERA_ZOOM } from "../scenes/worldmap-camera-view-profile";
import { DataTexture, InstancedBufferAttribute, LinearFilter, Matrix4, Vector3, type Object3D } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { snowUnderfoot } from "./terrain-ground-node";
import { subscribeWorldOrigin } from "../world-origin";
import { cameraPosition, positionWorld, attribute, texture, uniform, uv, vec2, smoothstep } from "three/tsl";
import { getContactShadowResources } from "../utils/contact-shadow";
import { createInstancedMesh } from "../utils/create-instanced-mesh";
import type { Foot } from "./creatures/biome-creature-animator.js";
import type { TerrainSurfaceSample } from "./terrain-types";
import type { TerrainPropView } from "./terrain-prop-view";

const CAPACITY = 192;
const LIFETIME = 5;
const TILE = 64;
const REACH = WORLDMAP_CAMERA_ZOOM.defaultDistance * 1.5;
const shape = { hoof: 0, paw: 1, bird: 2 } satisfies Record<Foot, number>;
const count = Object.keys(shape).length;

function dent(x: number, y: number, index: number) {
  const u = Math.abs(x);
  if (index === shape.hoof) return Math.hypot((u - 0.28 + y * 0.1) * 4.5, y * 1.5) - 1;
  if (index === shape.paw)
    return Math.min(
      Math.hypot(u * 1.8, (y - 0.25) * 2.5) - 1,
      Math.hypot(u - 0.22, y + 0.48) * 5 - 1,
      Math.hypot(u - 0.57, y + 0.2) * 6 - 1,
    );
  return Math.min(Math.hypot(u * 10, (y + 0.04) * 1.25) - 1, Math.hypot((u + y - 0.12) * 7, (u - y) * 0.9) - 1);
}

function impressions() {
  const data = new Uint8Array(TILE * TILE * count * 4);
  for (let i = 0; i < data.length; i += 4) {
    const col = (i / 4) % (TILE * count),
      row = Math.floor(i / 4 / (TILE * count));
    const x = (((col % TILE) + 0.5) * 2) / TILE - 1,
      y = ((row + 0.5) * 2) / TILE - 1;
    const d = dent(x, y, Math.floor(col / TILE));
    const rim = d > 0 && y > 0;
    data[i] = rim ? 235 : 30;
    data[i + 1] = rim ? 245 : 52;
    data[i + 2] = rim ? 255 : 85;
    data[i + 3] = Math.round((rim ? 85 : 175) * Math.max(0, Math.min(1, 0.65 - d * 2)));
  }
  const map = new DataTexture(data, TILE * count, TILE);
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

export class SnowTracks {
  private readonly time = uniform(0);
  private readonly releaseOrigin = subscribeWorldOrigin(() => this.clear());
  static near(view: TerrainPropView, x: number, y: number, z: number) {
    return view.distanceTo(x, y, z) < REACH;
  }
  private readonly stamps = new InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3);
  private readonly map = impressions();
  private readonly pose = new Matrix4();
  private readonly up = new Vector3();
  private readonly along = new Vector3();
  private readonly across = new Vector3();
  private next = 0;
  readonly mesh;

  constructor() {
    const geometry = getContactShadowResources().geometry.clone();
    geometry.setAttribute("stamp", this.stamps);
    const stamp = attribute("stamp", "vec3");
    const ink = texture(this.map, vec2(uv().x.add(stamp.x).div(count), uv().y));
    const material = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    material.colorNode = ink.rgb;
    material.opacityNode = ink.a
      .mul(smoothstep(0.06, 0.65, snowUnderfoot(positionWorld.xz, stamp.z)))
      .mul(smoothstep(WORLDMAP_CAMERA_ZOOM.defaultDistance, REACH, cameraPosition.distance(positionWorld)).oneMinus())
      .mul(smoothstep(2, LIFETIME, this.time.sub(stamp.y)).oneMinus());
    this.mesh = createInstancedMesh(geometry, material, CAPACITY);
    this.mesh.name = "snow-tracks";
    this.mesh.frustumCulled = false;
    this.mesh.raycast = () => {};
    this.mesh.count = 0;
    this.mesh.renderOrder = 8;
  }

  land(foot: Foot, root: Object3D, x: number, z: number, size: number, ground: TerrainSurfaceSample) {
    if (!ground.biome) return;
    this.up.set(...ground.normal);
    this.along.set(0, 0, 1).applyQuaternion(root.quaternion).projectOnPlane(this.up).normalize();
    this.across.crossVectors(this.up, this.along).multiplyScalar(size);
    this.pose.makeBasis(this.across, this.up, this.along.multiplyScalar(size));
    this.pose.setPosition(x, ground.height + 0.006, z);
    this.mesh.setMatrixAt(this.next, this.pose);
    this.stamps.setXYZ(this.next, shape[foot], this.time.value, BiomeTypeToId[ground.biome]);
    this.mesh.count = Math.max(this.mesh.count, this.next + 1);
    this.next = (this.next + 1) % CAPACITY;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.stamps.needsUpdate = true;
  }

  retain(snowAt: (x: number, z: number) => boolean) {
    for (let i = 0; i < this.mesh.count; i++) {
      this.mesh.getMatrixAt(i, this.pose);
      if (!snowAt(this.pose.elements[12], this.pose.elements[14])) {
        this.stamps.setY(i, -LIFETIME);
        this.stamps.needsUpdate = true;
      }
    }
  }

  private clear() {
    this.mesh.count = this.next = 0;
    this.mesh.visible = false;
  }

  advance(seconds: number, view: TerrainPropView | null) {
    if (!this.mesh.count) return;
    this.time.value += seconds;
    let live = false;
    const { mesh, pose } = this;
    mesh.visible = false;
    for (let i = 0; i < mesh.count; i++) {
      if (this.time.value - this.stamps.getY(i) >= LIFETIME) continue;
      live = true;
      mesh.getMatrixAt(i, pose);
      const e = pose.elements;
      if (view && SnowTracks.near(view, e[12], e[13], e[14]) && view.shows(e[12], e[13], e[14], 0.1)) {
        mesh.visible = true;
        return;
      }
    }
    if (!live) this.clear();
  }

  dispose() {
    this.releaseOrigin();
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.map.dispose();
  }
}

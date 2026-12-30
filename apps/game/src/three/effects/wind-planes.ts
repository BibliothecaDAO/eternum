import { gust, weatherTime, weatherCentre } from "./weather-nodes";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { mapAnimationTime } from "./endgame/state";
import { ringLight, LAST_RINGED_STEP, MAP_RINGS } from "../terrain/map-rings";
import { groundAtPoint } from "../terrain/terrain-ground-node";
import { LAYER_BIOMES } from "../terrain/layer-biomes";
import { groundNumber, layerBiomePaint } from "../terrain/terrain-biome-map";
import { terrainDetailTile } from "../terrain/terrain-detail-tile";
import { underworldLight } from "../materials/figure-light";
import { TERRAIN_HEX_HORIZONTAL_SPACING } from "../terrain/terrain-coordinates";
import { InstancedMesh, Object3D, PlaneGeometry, type Material, type Scene, type Texture } from "three";
import type Node from "three/src/nodes/core/Node.js";
import { smoothstep, vec2, mix, positionWorld, vec3, texture } from "three/tsl";
import { groundNoise } from "../terrain/ground-noise";

function wind(at: Node<"vec2">, clock: Node<"float">, high: boolean) {
  const wind = clock.mul(high ? -2.75 : -1.5);
  const x = at.x.sub(wind);
  const z = at.y.add(wind.mul(0.15));
  const body = groundNoise(vec2(x.mul(0.25), z.mul(0.64)).add(high ? 17 : 0));
  const lane = z.add(body.mul(0.18)).add(x.mul(0.43).sin().mul(0.07));
  const tail = groundNoise(vec2(x.mul(0.26), lane.mul(3.2)));
  const flow = groundNoise(vec2(x.mul(0.48), lane.mul(6.4)).add(body.mul(0.34)));
  const veil = smoothstep(0.01, 0.51, body);
  const silk = smoothstep(-0.16, 0.52, tail.mul(0.77).add(flow.mul(0.23)));
  return { stream: veil.mul(silk), flow: vec2(x, z) };
}

export function windMaterial(map: Texture, high: boolean) {
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const at = positionWorld.xz;
  const { steps, danger } = ringLight(at);
  const { kind, biome } = groundAtPoint(map, at);
  const snow = kind.equal(groundNumber("snow"));
  const leaves = kind.equal(groundNumber("forest"));
  const mask = biome
    .greaterThan(0)
    .and(kind.notEqual(groundNumber("water")))
    .select(1, 0);
  const { stream, flow } = wind(at, mapAnimationTime, high);
  const wake = at.sub(MAP_RINGS.gust.xy);
  const age = mapAnimationTime.sub(MAP_RINGS.gust.z).max(0);
  const along = wake.x.add(age.sub(0.5).mul(6));
  const across = wake.y.add(wake.x.mul(0.15)).add(stream.mul(0.3));
  const pulse = smoothstep(2.6, 0.3, along.abs())
    .mul(smoothstep(1.3, 0.15, across.abs()))
    .mul(smoothstep(0, 0.2, age))
    .mul(smoothstep(1, 0.75, age));
  const strength = danger.mul(danger).add(pulse.mul(3));
  const body = stream.mul(strength);

  const fleck = texture(terrainDetailTile(), flow.mul(vec2(0.54, 0.91)).add(stream.mul(0.025))).g;
  const carriesFlecks = biome.lessThan(layerBiomePaint(LAYER_BIOMES[2][0]));
  const carried = smoothstep(0.71, 0.81, fleck)
    .mul(smoothstep(0.07, 0.46, stream.add(pulse.mul(0.3))))
    .mul(strength)
    .mul(carriesFlecks.select(1, 0));
  const tint = snow.select(vec3(0.85, 0.96, 1), leaves.select(vec3(0.88, 0.46, 0.12), vec3(0.66, 0.49, 0.28)));
  const bare = snow.select(vec3(0.73, 0.85, 0.98), vec3(0.37, 0.45, 0.48));
  const dustSource = kind
    .equal(groundNumber("sand"))
    .select(1, kind.equal(groundNumber("grass")).select(0.66, leaves.select(0.09, 0)));
  const dust = wind(at.sub(weatherCentre), weatherTime, high)
    .stream.mul(gust)
    .mul(dustSource)
    .mul(high ? 0.4 : 0.52);
  const ring = mix(bare, tint, carried.mul(2).min(1));
  const sunlight = high ? vec3(1, 0.63, 0.24) : vec3(0.86, 0.47, 0.13);

  const opacity = body.mul(high ? 0.07 : 0.11).add(carried.mul(0.82));
  material.colorNode = mix(ring, sunlight, dust.div(opacity.add(dust).max(0.001)));
  material.opacityNode = opacity
    .add(dust)
    .min(0.95)
    .mul(mask)
    .mul(smoothstep(LAST_RINGED_STEP, LAST_RINGED_STEP - 1, steps));
  return material;
}

const size = 3;
const radius = Math.ceil((LAST_RINGED_STEP * TERRAIN_HEX_HORIZONTAL_SPACING) / size);
type Visible = (x: number, z: number, radius: number) => boolean;

export class WindPlanes {
  private readonly geometry = new PlaneGeometry(size, size).rotateX(-Math.PI / 2);
  private readonly layers: InstancedMesh<PlaneGeometry, Material>[];
  private readonly transform = new Object3D();
  private readonly centre = MAP_RINGS.centre.value.clone();
  private inward = 0;
  private visible?: Visible;

  constructor(
    private scene: Scene,
    private sampleHeight: (x: number, z: number) => number,
    material: (high: boolean) => Material,
  ) {
    this.layers = [false, true].map((high) => new InstancedMesh(this.geometry, material(high), (radius * 2 + 1) ** 2));
    for (const layer of this.layers) layer.count = 0;
    scene.add(...this.layers);
  }

  update(visible: Visible) {
    const centre = MAP_RINGS.centre.value;
    if (this.visible === visible && this.centre.equals(centre) && this.inward === underworldLight.value) return;
    this.centre.copy(centre);
    this.inward = underworldLight.value;
    this.visible = visible;
    let count = 0;
    for (let row = -radius; row <= radius; row++) {
      for (let col = -radius; col <= radius; col++) {
        const x = centre.x + col * size;
        const z = centre.y + row * size;
        if (!visible(x, z, size / Math.SQRT2)) continue;
        const ground = this.sampleHeight(x, z);
        for (const [index, layer] of this.layers.entries()) {
          this.transform.position.set(x, ground + (index ? 0.55 : 0.25), z);
          this.transform.updateMatrix();
          layer.setMatrixAt(count, this.transform.matrix);
        }
        count++;
      }
    }
    for (const layer of this.layers) {
      layer.count = count;
      layer.instanceMatrix.needsUpdate = true;
      layer.computeBoundingSphere();
    }
  }

  hide() {
    this.visible = undefined;
    for (const layer of this.layers) layer.count = 0;
  }

  dispose() {
    this.scene.remove(...this.layers);
    for (const layer of this.layers) {
      layer.dispose();
      layer.material.dispose();
    }
    this.geometry.dispose();
  }
}

import { Color, Mesh, PlaneGeometry, Vector2, type Scene } from "three";
import { mix, mx_noise_float, positionWorld, smoothstep, uniform, vec3 } from "three/tsl";
import MeshBasicNodeMaterial from "three/src/materials/nodes/MeshBasicNodeMaterial.js";

import type { PipelineCompiler } from "@/three/pipeline-compiler";
import type { LandSweep } from "@/three/terrain/terrain-fog-reveal";

const RING = { lift: 0.5, width: 1.1, trail: 4, ragged: 0.45, shade: 0.75 };

export class LandRevealRing {
  private readonly centre = uniform(new Vector2());
  private readonly radius = uniform(0);
  private readonly strength = uniform(0);
  private readonly colour = uniform(new Color());
  private sweep: LandSweep | null = null;
  private elapsed = 0;
  readonly mesh: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;

  constructor() {
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false });
    material.name = "Land reveal ring";
    const ground = positionWorld.xz;
    const wisps = mx_noise_float(vec3(ground.x.mul(0.9), ground.y.mul(0.9), this.radius.mul(0.12)));
    const ahead = ground.sub(this.centre).length().add(wisps.mul(RING.ragged)).sub(this.radius);
    const core = smoothstep(RING.width * 0.2, 0, ahead.abs());
    const body = smoothstep(RING.width, 0, ahead.abs());
    const trail = smoothstep(-RING.trail, 0, ahead)
      .pow(2)
      .mul(smoothstep(RING.width * 0.5, 0, ahead))
      .mul(0.5);
    const shade = smoothstep(RING.width * 2.6, RING.width * 0.7, ahead.abs()).mul(RING.shade);
    const light = body.max(trail);
    const glow = this.colour.mul(mix(0.45, 1, body.mul(body)));
    material.colorNode = mix(this.colour.mul(0.08), mix(glow, vec3(1), core.mul(0.7)), light.clamp(0, 1));
    material.opacityNode = light.max(shade).mul(this.strength).clamp(0, 1);
    this.mesh = new Mesh(new PlaneGeometry(1, 1), material);
    this.mesh.name = "Land reveal ring";
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.renderOrder = 890;
    this.mesh.frustumCulled = false;
    this.mesh.raycast = () => {};
    this.mesh.visible = false;
  }

  async prepare(compile: PipelineCompiler, scene: Scene): Promise<void> {
    this.mesh.visible = true;
    const compiled = compile(this.mesh, scene);
    this.mesh.visible = this.sweep !== null;
    await compiled;
  }

  play(sweep: LandSweep, colour: string): void {
    this.sweep = sweep;
    this.elapsed = 0;
    this.centre.value.set(sweep.centre.x, sweep.centre.z);
    this.colour.value.set(colour);
    this.mesh.position.set(sweep.centre.x, RING.lift, sweep.centre.z);
    this.mesh.scale.setScalar((sweep.reach + RING.trail) * 2);
    this.update(0);
  }

  update(deltaSeconds: number): void {
    if (!this.sweep) return;
    this.elapsed += deltaSeconds;
    const spread = this.elapsed / this.sweep.seconds;
    this.radius.value = Math.max(0, spread) * this.sweep.reach;
    this.strength.value = Math.min(1, Math.max(0, spread * 8)) * Math.min(1, Math.max(0, (1.15 - spread) / 0.2));
    this.mesh.visible = this.strength.value > 0;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

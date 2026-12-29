import { FLAT_EFFECT } from "../materials/effect-sides";
import { AdditiveBlending, Group, Mesh, PlaneGeometry, Scene, Vector2 } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { uniform, uv, vec2 } from "three/tsl";
import {
  loadWeatherSpriteSheet,
  spriteSheetFrame,
  spriteSheetOffset,
  WEATHER_SPRITE_SHEETS,
} from "../effects/weather-sprite-sheet";

import type { WeatherState } from "./weather-manager";

export class ThunderBoltManager {
  private readonly group = new Group();
  private readonly boltOffset = new Vector2();
  private readonly flashOffset = new Vector2();
  private readonly bolt = new Mesh(
    new PlaneGeometry(13, 10).translate(0, 3.6, 0),
    this.createSheetMaterial(WEATHER_SPRITE_SHEETS.lightning, this.boltOffset),
  );
  private readonly flash = new Mesh(
    new PlaneGeometry(3, 3).rotateX(-Math.PI / 2),
    this.createSheetMaterial(WEATHER_SPRITE_SHEETS.flash, this.flashOffset),
  );

  constructor(
    scene: Scene,
    private sampleHeight: (x: number, z: number) => number = () => 0,
  ) {
    this.group.name = "Lightning strike";
    this.group.visible = false;
    this.bolt.onBeforeRender = (_renderer, _scene, camera) => {
      const { x, z } = this.group.position;
      this.bolt.rotation.y = Math.atan2(camera.position.x - x, camera.position.z - z);
    };
    this.group.add(this.bolt, this.flash);
    scene.add(this.group);
  }

  update(strike: WeatherState["strike"]) {
    this.group.visible = false;
    if (!strike) return;
    const { lightning, flash } = WEATHER_SPRITE_SHEETS;
    const frame = spriteSheetFrame(lightning, strike.ageMs, false);
    if (frame === null) return;
    const { x, z, index } = strike;
    const boltFrame = spriteSheetOffset(lightning, (index % lightning.variants) * lightning.frames + frame);
    const flashFrame = spriteSheetOffset(flash, frame);
    this.boltOffset.set(boltFrame.x, boltFrame.y);
    this.flashOffset.set(flashFrame.x, flashFrame.y);
    this.group.position.set(x, this.sampleHeight(x, z) + 0.05, z);
    this.group.visible = true;
  }

  destroy() {
    if (!this.group.parent) return;
    this.group.removeFromParent();
    for (const mesh of [this.bolt, this.flash]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }

  private createSheetMaterial(
    sheet: Parameters<typeof loadWeatherSpriteSheet>[0],
    frameOffset: Vector2,
  ): MeshBasicNodeMaterial {
    const offset = spriteSheetOffset(sheet, 0);
    frameOffset.set(offset.x, offset.y);
    // Animate UVs per strike while sharing the compressed sheet.
    const sample = loadWeatherSpriteSheet(sheet).sample(
      uv()
        .mul(vec2(1 / sheet.columns, 1 / sheet.rows))
        .add(uniform(frameOffset)),
    );
    const material = new MeshBasicNodeMaterial({
      ...FLAT_EFFECT,
      depthTest: true,
      blending: AdditiveBlending,
      toneMapped: false,
      fog: false,
    });
    material.colorNode = sample.rgb.mul(1.6);
    material.opacityNode = sample.a.mul(0.86);
    return material;
  }
}

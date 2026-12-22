import { DataTexture, FloatType, NearestFilter, RGBAFormat, Vector4, type Texture } from "three";
import type Node from "three/src/nodes/core/Node.js";
import { float, smoothstep, texture, uniform, vec2 } from "three/tsl";

import { fogRevealCellAt, type TerrainFogReveal } from "./terrain-fog-reveal";
import { nearestHexLocalPosition } from "./terrain-hex-node";

const CLEAR_SAMPLES = 6;
const NO_FOG = new DataTexture(new Uint8Array(4), 1, 1);
const NO_REVEALS = new DataTexture(new Float32Array(4), 1, 1, RGBAFormat, FloatType);
NO_REVEALS.minFilter = NO_REVEALS.magFilter = NearestFilter;

class WorldFog {
  private readonly mask = texture(NO_FOG);
  private readonly bounds = uniform(new Vector4(0, 0, 1, 1));
  private readonly revealMap = texture(NO_REVEALS);
  private readonly revealBounds = uniform(new Vector4(0, 0, 1, 1));
  private readonly revealCount = uniform(0);
  private readonly clock = uniform(0);

  show(mask: Texture, bounds: Vector4): void {
    this.mask.value = mask;
    this.bounds.value.copy(bounds);
  }

  release(mask: Texture): void {
    if (this.mask.value !== mask) return;
    this.mask.value = NO_FOG;
    this.revealMap.value = NO_REVEALS;
    this.revealCount.value = 0;
  }

  follow(reveal: TerrainFogReveal): void {
    this.revealMap.value = reveal.map;
    this.revealBounds.value.copy(reveal.bounds.value);
    this.revealCount.value = reveal.count.value;
    this.clock.value = reveal.clock.value;
  }

  revealedHexAt(at: Node<"vec2">): Node<"float"> {
    return this.hiddenAt(this.hexCentreAt(at)).oneMinus();
  }

  clearOfFogWithin(margin: number, at: Node<"vec2">): Node<"float"> {
    const ring = Array.from({ length: CLEAR_SAMPLES }, (_, index) => {
      const turn = (index / CLEAR_SAMPLES) * Math.PI * 2;
      return this.hiddenAt(at.add(vec2(Math.cos(turn) * margin, Math.sin(turn) * margin)));
    });
    const fog = ring.reduce((most, sample) => most.max(sample), this.hiddenAt(at));
    return smoothstep(0.95, 0.05, fog);
  }

  private hexCentreAt(at: Node<"vec2">): Node<"vec2"> {
    return at.sub(nearestHexLocalPosition(at));
  }

  private hiddenAt(point: Node<"vec2">): Node<"float"> {
    const { inside, cell } = fogRevealCellAt(this.revealBounds, this.hexCentreAt(point), (uv) =>
      this.revealMap.sample(uv),
    );
    const left = this.clock.sub(cell.x).div(cell.w.max(0.001)).clamp(0, 1).oneMinus();
    const revealing = this.revealCount.greaterThan(0).and(inside).and(cell.w.greaterThan(0));
    return revealing.select(left, this.fogAt(point));
  }

  private fogAt(point: Node<"vec2">): Node<"float"> {
    const uv = point.sub(this.bounds.xy).div(this.bounds.zw);
    const inside = uv.x
      .greaterThanEqual(0)
      .and(uv.x.lessThanEqual(1))
      .and(uv.y.greaterThanEqual(0))
      .and(uv.y.lessThanEqual(1));
    return inside.select(this.mask.sample(vec2(uv.x, float(1).sub(uv.y))).r, float(0));
  }
}

export const WORLD_FOG = new WorldFog();

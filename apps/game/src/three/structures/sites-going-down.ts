import { Matrix4, Vector3 } from "three";
import { GOES_OUT_SECONDS } from "../terrain/ground-lights";

export interface PlacedPart {
  readonly model: { setMatrixAt(index: number, matrix: Matrix4): void };
  readonly instanceIndex: number;
  readonly stood: Matrix4;
}

interface SiteGoingDown {
  readonly parts: readonly PlacedPart[];
  readonly gone: () => void;
  left: number;
}

const FLOOR_CLOSES_FROM = 0.5;

export const sunkScale = (left: number, into: Vector3): Vector3 => {
  const width = Math.min(1, left / FLOOR_CLOSES_FROM);
  return into.set(width, left, width);
};

export class SitesGoingDown {
  private readonly sites = new Set<SiteGoingDown>();
  private readonly sunk = new Matrix4();
  private readonly placed = new Matrix4();
  private readonly scale = new Vector3();

  add(parts: readonly PlacedPart[], gone: () => void): void {
    this.sites.add({ parts, gone, left: 1 });
  }

  step(seconds: number): boolean {
    if (this.sites.size === 0) return false;
    for (const site of this.sites) {
      site.left -= seconds / GOES_OUT_SECONDS;
      if (site.left <= 0) {
        this.sites.delete(site);
        site.gone();
      } else {
        this.sink(site);
      }
    }
    return true;
  }

  finish(): void {
    this.sites.forEach(({ gone }) => gone());
    this.sites.clear();
  }

  private sink({ parts, left }: SiteGoingDown): void {
    const { x, y, z } = sunkScale(left, this.scale);
    this.sunk.makeScale(x, y, z);
    for (const { model, instanceIndex, stood } of parts) {
      model.setMatrixAt(instanceIndex, this.placed.multiplyMatrices(stood, this.sunk));
    }
  }
}

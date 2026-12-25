import { Matrix4 } from "three";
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

export class SitesGoingDown {
  private readonly sites = new Set<SiteGoingDown>();
  private readonly sunk = new Matrix4();
  private readonly placed = new Matrix4();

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
    const width = Math.min(1, left / FLOOR_CLOSES_FROM);
    this.sunk.makeScale(width, left, width);
    for (const { model, instanceIndex, stood } of parts) {
      model.setMatrixAt(instanceIndex, this.placed.multiplyMatrices(stood, this.sunk));
    }
  }
}

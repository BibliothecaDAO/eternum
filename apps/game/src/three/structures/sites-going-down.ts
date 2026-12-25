import { Matrix4, Vector3 } from "three";
import { GOES_OUT_SECONDS } from "../terrain/ground-lights";
import type { FadingFloors } from "./fading-floors";

export interface PlacedPart {
  readonly model: {
    readonly height: number;
    readonly standsOnItsFloor?: boolean;
    setMatrixAt(index: number, matrix: Matrix4): void;
  };
  readonly instanceIndex: number;
  readonly stood: Matrix4;
}

interface SiteGoingDown {
  readonly parts: readonly PlacedPart[];
  readonly gone: () => void;
  readonly floor: number | null;
  left: number;
}

const UNDERGROUND_AT = 0.8;

export const sunkShare = (left: number): number => Math.min(1, (1 - left) / UNDERGROUND_AT) ** 2;

export class SitesGoingDown {
  private readonly sites = new Set<SiteGoingDown>();
  private readonly placed = new Matrix4();
  private readonly scale = new Vector3();

  constructor(private readonly floors: Pick<FadingFloors, "lay" | "fade">) {}

  add(parts: readonly PlacedPart[], gone: () => void): void {
    const onFloor = parts.find(({ model }) => model.standsOnItsFloor);
    this.sites.add({ parts, gone, floor: onFloor ? this.floors.lay(onFloor.stood) : null, left: 1 });
  }

  step(seconds: number): boolean {
    if (this.sites.size === 0) return false;
    for (const site of this.sites) {
      site.left = Math.max(0, site.left - seconds / GOES_OUT_SECONDS);
      if (site.floor !== null) this.floors.fade(site.floor, site.left);
      if (site.left > 0) this.sink(site);
      else this.letGo(site);
    }
    return true;
  }

  finish(): void {
    for (const site of this.sites) {
      if (site.floor !== null) this.floors.fade(site.floor, 0);
      this.letGo(site);
    }
  }

  private letGo(site: SiteGoingDown): void {
    this.sites.delete(site);
    site.gone();
  }

  private sink({ parts, left }: SiteGoingDown): void {
    for (const { model, instanceIndex, stood } of parts) {
      this.placed.copy(stood);
      this.placed.elements[13] -= model.height * this.scale.setFromMatrixScale(stood).y * sunkShare(left);
      model.setMatrixAt(instanceIndex, this.placed);
    }
  }
}

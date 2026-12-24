import { gameLayers, openGameView } from "@/three/game-ui/game-layers";
import { sizeWithin } from "@/three/ui/ui-layout";
import { stack, type UiBox } from "@/three/ui/ui-node";
import type { UiViewStyle } from "@/three/ui/ui-view";
import { onFrameRoomChanged } from "@/ui/features/frontier/frame/frame-room";
import { isCoarsePointer } from "@/utils/pointer";
import type { HexPosition } from "@bibliothecadao/types";

export interface PlacedLine {
  face: UiBox;
  at: { x: number; y: number };
}

export const lineSizeOnPage = (face: UiBox): { width: number; height: number } => {
  const { width, height } = sizeWithin(face, Infinity);
  return { width: width * gameLayers.scale, height: height * gameLayers.scale };
};

/**
 * The line for the tile under the pointer, kept true while the pointer rests: the scene says it again whenever what it
 * reads changes under a still pointer (the orders and their reasons, the clock, the camera), until the pointer leaves
 * or a click takes the tile.
 */
export class PointerOrderTip {
  private readonly shown: ReturnType<typeof openGameView>;
  private readonly stopFollowingRoom = onFrameRoomChanged(() => this.refresh());
  private hex: HexPosition | null = null;
  private taken = false;
  /** A refused order's words, said at its tile in place of the tile's line until the pointer moves to another tile. */
  private refusal: (() => string | null) | null = null;
  /** A finger asked for the line (a hold, a tap that pinned the order): a touch screen draws only such a line. */
  private held = false;

  /**
   * `place` names the tile's order, or why none, and where its line stands now; null where there is no line. `gone` is
   * told whenever the line goes, so what made room for it can take its place again.
   */
  constructor(
    style: UiViewStyle,
    private readonly place: (hex: HexPosition) => PlacedLine | null,
    private readonly gone: () => void,
    /** Where a line of the scene's own words stands beside a tile; null where it cannot stand. */
    private readonly placeLine: (hex: HexPosition, line: string) => PlacedLine | null,
  ) {
    this.shown = openGameView("tip", style);
  }

  /**
   * The pointer came to a tile, or left the map (null). The tile a click took is said again only once the pointer has
   * left it: the scene points at the same tile again while the pointer rests there (its hover colours change as the
   * click's preview opens), and the line would sit over that preview.
   */
  point(hex: HexPosition | null): void {
    if (this.taken && hex !== null && this.hex !== null && hex.col === this.hex.col && hex.row === this.hex.row) return;
    this.hex = hex;
    this.taken = false;
    this.refusal = null;
    this.held = false;
    this.say();
  }

  /**
   * A finger asked for the tile's line (owner, 22 October 2026: mobile direction A): a hold, or a tap that pinned the
   * order there. It stands, held, until the pointer is said to be elsewhere.
   */
  hold(hex: HexPosition): void {
    this.point(hex);
    this.held = true;
    this.say();
  }

  refresh(): void {
    if (this.refusal?.() === null) return this.dropRefusal();
    if (this.refusal !== null || !this.taken) this.say();
  }

  /**
   * A click took the tile: its preview or its order stands where the line was, until the pointer moves on. A refusal
   * of an earlier order there goes for good: it is not this click's.
   */
  take(): void {
    this.taken = true;
    this.refusal = null;
    this.gone();
    this.draw(null);
  }

  /**
   * An order sent to this tile was refused: the refusal stands where the order's line stood, in the place the player
   * gave the order, until the pointer moves to another tile. A refusal said only in a corner of the screen is missed.
   */
  sayRefusal(hex: HexPosition, reasonNow: () => string | null): void {
    if (reasonNow() === null) return;
    this.hex = hex;
    this.taken = true;
    this.refusal = reasonNow;
    this.say();
  }

  dropRefusal(): void {
    if (this.refusal === null) return;
    this.refusal = null;
    this.gone();
    this.draw(null);
  }

  /** The refusal or the tile's line, placed where its tile stands now; nothing where it cannot stand. */
  private say(): void {
    const line = this.isDrawn() ? this.placed() : null;
    if (!line) this.gone();
    this.draw(line);
  }

  private isDrawn(): boolean {
    return this.held || this.refusal !== null || !isCoarsePointer();
  }

  private placed(): PlacedLine | null {
    if (this.hex === null) return null;
    if (this.refusal === null) return this.place(this.hex);
    const reason = this.refusal();
    return reason === null ? null : this.placeLine(this.hex, reason);
  }

  private draw(line: PlacedLine | null): void {
    this.shown.view.show((width, height) => {
      const { scale } = gameLayers;
      return stack([line && { ...line.face, offset: [line.at.x / scale, line.at.y / scale] as const }], {
        width,
        height,
        untouched: true,
      });
    });
  }

  dispose(): void {
    this.stopFollowingRoom();
    this.shown.close();
  }
}

import { expeditionCenter, isInTheDark, type ExpeditionRules } from "@bibliothecadao/eternum";
import type { WorldSpatialHex } from "@bibliothecadao/eternum/game-sync";

type Grid = Pick<ExpeditionRules, "spacing">;
type Passage = { army: number; kind: "back" | "reach"; start: number; end: number };

export class DarkPassage {
  private passage?: Passage;
  private quietUntil = 0;

  cancel(now: number): void {
    const event = this.passage;
    if (event && now >= event.start) this.quietUntil = Math.min(now, event.end) + 90;
    this.passage = undefined;
  }

  visible(now: number): Passage | undefined {
    const event = this.passage;
    if (!event || now < event.start) return;
    if (now < event.end) return event;
    this.cancel(now);
  }

  move(
    grid: Grid,
    army: number,
    from: WorldSpatialHex | undefined,
    to: WorldSpatialHex | undefined,
    now: number,
  ): void {
    this.visible(now);
    if (!to || to.alt || !isInTheDark(grid, to)) {
      if (this.passage?.army === army) this.cancel(now);
      return;
    }
    if (this.passage || now < this.quietUntil || !from || from.alt || isInTheDark(grid, from)) return;
    const origin = expeditionCenter(grid, from);
    const destination = expeditionCenter(grid, to);
    if (origin.col !== destination.col || origin.row !== destination.row) return;
    const roll = Math.floor(Math.random() * 12);
    if (roll >= 2) return;
    const start = now + 4 + Math.random() * 10;
    const kind = roll === 0 ? "back" : "reach";
    this.passage = { army, kind, start, end: start + (kind === "back" ? 5.4 : 4.2) };
  }
}

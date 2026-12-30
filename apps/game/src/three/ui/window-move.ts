const OPENS_SECONDS = 0.15;
const CLOSES_SECONDS = 0.1;
const LONGEST_FRAME = 0.05;

export class WindowMove {
  private opened: number;
  private leaves = false;
  private hasMoved = false;

  constructor({ startsOpen }: { startsOpen: boolean }) {
    this.opened = startsOpen ? 1 : 0;
  }

  get share(): number {
    return 1 - (1 - this.opened) ** 2;
  }

  get isGone(): boolean {
    return this.leaves && this.opened === 0;
  }

  get leftJustNow(): boolean {
    return this.leaves && !this.hasMoved;
  }

  leave(): void {
    this.leaves = true;
    this.hasMoved = false;
  }

  finish(): void {
    this.opened = this.leaves ? 0 : 1;
  }

  advance(seconds: number): boolean {
    const before = this.opened;
    const step = Math.min(seconds, LONGEST_FRAME);
    this.hasMoved = true;
    this.opened = this.leaves
      ? Math.max(0, before - step / CLOSES_SECONDS)
      : Math.min(1, before + step / OPENS_SECONDS);
    return this.opened !== before;
  }
}

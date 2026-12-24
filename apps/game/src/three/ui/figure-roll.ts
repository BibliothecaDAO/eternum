const SHORTEST_MS = 300;
const LONGEST_MS = 1_400;

export const tickDurationMs = (delta: number, speed: number): number => {
  const magnitude = Math.max(1, Math.abs(delta));
  return Math.min(LONGEST_MS, SHORTEST_MS + 150 * Math.log10(magnitude)) * speed;
};

interface Figure {
  from: number;
  to: number;
  startedAt: number;
  lastsMs: number;
  reads?: (value: number) => string;
}

type Aim = Partial<Pick<Figure, "lastsMs" | "reads">>;

const eased = (share: number): number => 1 - (1 - share) ** 4;

const shownAt = ({ from, to, startedAt, lastsMs }: Figure, now: number): number => {
  const share = lastsMs <= 0 ? 1 : Math.min(1, Math.max(0, (now - startedAt) / lastsMs));
  return share === 1 ? to : from + (to - from) * eased(share);
};

export class FigureRoll {
  private readonly figures = new Map<string, Figure>();
  private readonly followers = new Set<() => void>();
  private frame: number | null = null;
  private told: string | null = null;

  constructor(readonly isStill: () => boolean) {}

  aim(key: string, value: number, { lastsMs, reads }: Aim = {}): void {
    const known = this.figures.get(key);
    if (!known) return void this.figures.set(key, { from: value, to: value, startedAt: 0, lastsMs: 0, reads });
    if (known.to === value) return;
    if (this.isStill()) return this.start(key, { from: value, to: value, startedAt: 0, lastsMs: 0, reads });
    const now = performance.now();
    const from = shownAt(known, now);
    this.start(key, { from, to: value, startedAt: now, lastsMs: lastsMs ?? tickDurationMs(value - from, 1), reads });
  }

  play(key: string, startedAt: number, lastsMs: number): void {
    if (this.figures.get(key)?.startedAt === startedAt) return;
    this.start(key, { from: 0, to: 1, startedAt, lastsMs });
  }

  shown(key: string): number | undefined {
    const figure = this.figures.get(key);
    return figure && shownAt(figure, performance.now());
  }

  forget(key: string): void {
    this.figures.delete(key);
  }

  follow(changed: () => void): () => void {
    this.followers.add(changed);
    if (this.isRolling()) this.frame ??= requestAnimationFrame(this.step);
    return () => {
      this.followers.delete(changed);
      if (this.followers.size > 0 || this.frame === null) return;
      cancelAnimationFrame(this.frame);
      this.frame = null;
    };
  }

  private start(key: string, figure: Figure): void {
    this.told ??= this.reading();
    this.figures.set(key, figure);
    this.frame ??= requestAnimationFrame(this.step);
  }

  private isRolling(): boolean {
    const now = performance.now();
    return [...this.figures.values()].some(({ startedAt, lastsMs }) => now < startedAt + lastsMs);
  }

  private readonly step = (): void => {
    this.frame = this.isRolling() && this.followers.size > 0 ? requestAnimationFrame(this.step) : null;
    const reading = this.reading();
    const isReadAnew = reading !== this.told;
    this.told = this.frame === null ? null : reading;
    if (isReadAnew) for (const changed of this.followers) changed();
  };

  private reading(): string {
    const now = performance.now();
    return [...this.figures.values()].map((figure) => (figure.reads ?? String)(shownAt(figure, now))).join();
  }
}

import { type Pose, poseBetween } from "./camera-pose";

export interface StopView {
  rest: Pose;
}

export interface Stops {
  view(stop: string): StopView;
  show(stops: readonly string[]): void;
  standAt(stop: string): void;
}

export const OUTSIDE = "home";

const MOVES_IN = 1.2;

const smooth = (share: number): number => share * share * (3 - 2 * share);

export class CameraFlight {
  private seconds = 0;

  private constructor(
    private readonly start: Pose,
    private readonly left: readonly string[],
    readonly to: string,
    private readonly stops: Stops,
  ) {}

  static from(stop: string, to: string, stops: Stops): CameraFlight {
    return new CameraFlight(stops.view(stop).rest, [stop], to, stops);
  }

  turnedTo(to: string): CameraFlight {
    return new CameraFlight(this.pose, this.inSight, to, this.stops);
  }

  get hasLanded(): boolean {
    return this.seconds >= MOVES_IN;
  }

  advance(seconds: number): void {
    this.seconds += seconds;
    if (this.hasLanded) this.land();
    else this.stops.show(this.inSight);
  }

  land(): void {
    this.seconds = MOVES_IN;
    this.stops.standAt(this.to);
  }

  get pose(): Pose {
    return poseBetween(this.start, this.stops.view(this.to).rest, smooth(Math.min(1, this.seconds / MOVES_IN)));
  }

  private get inSight(): readonly string[] {
    return [...new Set([...this.left, this.to])];
  }
}

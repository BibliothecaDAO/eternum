import { settledGraphics } from "@/three/render-profile";

import type { UiPlaced } from "./ui-layout";
import { mistLookOf, type UiMist, type UiMistShown, type UiMistTouch } from "./ui-mist-look";
import type { UiPaint } from "./ui-node";

export type UiTouch = "rest" | "pointed" | "pressed";

export const MIST_SECONDS = { touch: 0.16, sweep: 0.7, opens: 0.45, closes: 0.3 } as const;
const LEVEL = { rest: 0, pointed: 0.35, pressed: 1 } as const satisfies Record<UiTouch, number>;
const OPENS: ReadonlySet<UiMist["on"]> = new Set(["veil", "panel"]);
const LONG_AGO = -1000;
export const FROZEN_AT = -2000;
const UNTOUCHED: UiMistTouch = { from: 0, to: 0, at: LONG_AGO, sweptAt: LONG_AGO };
const TURNED_OFF = "off";

const areEffectsOff =
  typeof window !== "undefined" && new URLSearchParams(window.location.search).get("effects") === TURNED_OFF;

export const groundOf = (paint: UiPaint | undefined): UiPaint | undefined =>
  areEffectsOff && paint?.mist?.on === "veil" ? { ...paint, fill: mistLookOf(paint.mist).deep } : paint;

export const mistSeconds = (): number => performance.now() / 1000;

interface MistedBox {
  placed: UiPlaced;
  paint: UiPaint & { mist: UiMist };
  openedAt: number;
}

interface ClosingBox extends Pick<UiPlaced, "x" | "y" | "width" | "height"> {
  shown: UiMistShown;
  goneAt: number;
}

interface TouchedBox {
  state: UiTouch;
  touch: UiMistTouch;
}

export class UiMistMemory {
  private panels = new Map<string, MistedBox>();
  private readonly touched = new Map<string, TouchedBox>();
  private leaving: ClosingBox[] = [];
  private settledAt = 0;

  constructor(private readonly wantsStill: () => boolean) {}

  private get isStill(): boolean {
    return this.wantsStill() || settledGraphics()?.profile.interfaceMoves === false;
  }

  get closing(): readonly ClosingBox[] {
    return this.leaving;
  }

  follow(root: UiPlaced | null): void {
    const now = mistSeconds();
    const still = areEffectsOff || this.isStill;
    const standing = new Map<string, MistedBox>();
    const everyId = new Set<string>();
    if (root)
      for (const { placed, paint } of mistedIn(root)) {
        everyId.add(placed.id);
        if (!OPENS.has(paint.mist.on)) continue;
        const openedAt = this.panels.get(placed.id)?.openedAt ?? (still ? LONG_AGO : now);
        standing.set(placed.id, { placed, paint, openedAt });
      }
    if (!still)
      for (const [id, { placed, paint }] of this.panels)
        if (!standing.has(id)) this.leaving.push(leave(placed, paint, now));
    for (const id of this.touched.keys()) if (!everyId.has(id)) this.touched.delete(id);
    this.panels = standing;
  }

  settle(): boolean {
    const now = mistSeconds();
    const before = this.settledAt;
    this.settledAt = now;
    const stood = this.leaving.length;
    this.leaving = this.leaving.filter(({ goneAt }) => goneAt > now);
    const hasJustOpened = [...this.panels.values()].some(({ openedAt }) => {
      const openAt = openedAt + MIST_SECONDS.opens;
      return openAt > before && openAt <= now;
    });
    return hasJustOpened || this.leaving.length < stood;
  }

  shownOn(id: string, paint: UiPaint, state: UiTouch): { behind: UiMistShown; over: UiMistShown | null } | null {
    if (!paint.mist || areEffectsOff) return null;
    const openedAt = this.panels.get(id)?.openedAt ?? LONG_AGO;
    const behind = shownOf(paint, paint.mist, this.touchOf(id, state, openedAt), 0);
    const opens = !this.isStill && mistSeconds() < openedAt + MIST_SECONDS.opens;
    return { behind, over: opens ? { ...behind, touch: UNTOUCHED, veil: openedAt } : null };
  }

  private touchOf(id: string, state: UiTouch, openedAt: number): UiMistTouch {
    if (this.isStill) return { from: LEVEL[state], to: LEVEL[state], at: FROZEN_AT, sweptAt: LONG_AGO };
    const known = this.touched.get(id) ?? { state: "rest", touch: { ...UNTOUCHED, sweptAt: openedAt } };
    if (known.state === state) return known.touch;
    const now = mistSeconds();
    const { from, to, at, sweptAt } = known.touch;
    const share = eased(Math.min(1, (now - at) / MIST_SECONDS.touch));
    const touch = {
      from: from + (to - from) * share,
      to: LEVEL[state],
      at: now,
      sweptAt: known.state === "rest" && state === "pointed" ? now : sweptAt,
    };
    this.touched.set(id, { state, touch });
    return touch;
  }
}

const eased = (share: number): number => share * share * (3 - 2 * share);

const shownOf = (paint: UiPaint, mist: UiMist, touch: UiMistTouch, veil: number): UiMistShown => ({
  look: mistLookOf(mist),
  radius: paint.radius ?? 0,
  hexagon: paint.hexagon,
  touch,
  veil,
});

const leave = ({ x, y, width, height }: UiPlaced, paint: MistedBox["paint"], now: number): ClosingBox => ({
  x,
  y,
  width,
  height,
  shown: shownOf(paint, paint.mist, UNTOUCHED, -now),
  goneAt: now + MIST_SECONDS.closes,
});

function* mistedIn(placed: UiPlaced): Generator<{ placed: UiPlaced; paint: MistedBox["paint"] }> {
  const { node, children } = placed;
  if (node.kind === "box" && node.paint?.mist) yield { placed, paint: { ...node.paint, mist: node.paint.mist } };
  for (const child of children) yield* mistedIn(child);
}

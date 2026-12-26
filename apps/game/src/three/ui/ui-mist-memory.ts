import type { UiPlaced } from "./ui-layout";
import { mistLookOf, type UiMist, type UiMistHead, type UiMistShown, type UiMistTouch } from "./ui-mist-look";
import type { UiPaint } from "./ui-node";

export type UiTouch = "rest" | "pointed" | "pressed";

export const MIST_SECONDS = { touch: 0.16, sweep: 0.7 } as const;
const LEVEL = { rest: 0, pointed: 0.35, pressed: 1 } as const satisfies Record<UiTouch, number>;
const LONG_AGO = -1000;
export const FROZEN_AT = -2000;
const UNTOUCHED: UiMistTouch = { from: 0, to: 0, at: LONG_AGO, sweptAt: LONG_AGO };
const TURNED_OFF = "off";

const areEffectsOff =
  typeof window !== "undefined" && new URLSearchParams(window.location.search).get("effects") === TURNED_OFF;

export const mistSeconds = (): number => performance.now() / 1000;

interface TouchedBox {
  state: UiTouch;
  touch: UiMistTouch;
}

export class UiMistMemory {
  private panels = new Map<string, UiPlaced>();
  private readonly touched = new Map<string, TouchedBox>();

  constructor(private readonly isStill: () => boolean) {}

  follow(root: UiPlaced): void {
    const misted = [...mistedIn(root)];
    this.panels = new Map(misted.filter(({ mist }) => mist.on === "panel").map(({ placed }) => [placed.id, placed]));
    const everyId = new Set(misted.map(({ placed }) => placed.id));
    for (const id of this.touched.keys()) if (!everyId.has(id)) this.touched.delete(id);
  }

  shownOn(id: string, paint: UiPaint, state: UiTouch): UiMistShown | null {
    if (!paint.mist || areEffectsOff) return null;
    const panel = this.panels.get(id);
    return {
      look: mistLookOf(paint.mist),
      radius: paint.radius ?? 0,
      hexagon: paint.hexagon,
      rendered: paint.rendered,
      touch: this.touchOf(id, state),
      head: panel && headOf(panel),
    };
  }

  private touchOf(id: string, state: UiTouch): UiMistTouch {
    if (this.isStill()) return { from: LEVEL[state], to: LEVEL[state], at: FROZEN_AT, sweptAt: LONG_AGO };
    const known = this.touched.get(id) ?? { state: "rest", touch: UNTOUCHED };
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

export const HEAD_KEY = "head";

const headOf = ({ x, y, children }: UiPlaced): UiMistHead | undefined => {
  const head = children.find(({ node }) => node.key === HEAD_KEY);
  const named = head?.children[0];
  if (!head || !named) return undefined;
  const wordsEnd = Math.max(named.x, ...named.children.map((word) => word.x + word.width));
  return { foot: head.y + head.height - y, words: [named.x - x, wordsEnd - x] };
};

function* mistedIn(placed: UiPlaced): Generator<{ placed: UiPlaced; mist: UiMist }> {
  const { node, children } = placed;
  if (node.kind === "box" && node.paint?.mist) yield { placed, mist: node.paint.mist };
  for (const child of children) yield* mistedIn(child);
}

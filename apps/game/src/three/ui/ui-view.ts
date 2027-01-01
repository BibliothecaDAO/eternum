import type { UiLook } from "./ui-look";
import { LETTERS_OF_EVERY_FACE } from "@/tokens";
import { settledGraphics } from "@/three/render-profile";
import { DRAG_DOWN_CLOSES_PX, openModalLayer, openSheetLayer, refreshInertOutside } from "@/utils/page-layers";

import { type RowsInView, type UiPlaced, type UiPlacedRows, slidesAcross, UiLayout, withSent } from "./ui-layout";
import { pinnedIn, UiMirror, type UiTyped } from "./ui-mirror";
import {
  inkedOn,
  type UiBox,
  type UiColor,
  type UiImage,
  type UiInk,
  type UiInput,
  type UiMove,
  type UiNode,
  type UiPaint,
  type UiRing,
  type UiText,
  type UiVoice,
  withAlpha,
} from "./ui-node";
import { drawText } from "./ui-pen";
import { UiPointedRise, UiPressFall } from "./ui-press-fall";
import { drawSlider, isSlider, type PlacedSlider, slidTo } from "./ui-slider";
import { tileOf, type UiRendered } from "./ui-tile";
import { drawLettersAgain, faceOfLetters, forgetTextMeasures, textLines, textWidth, typedPieces } from "./ui-type";

const effectsOff =
  typeof window !== "undefined" && new URLSearchParams(window.location.search).get("effects") === "off";

export interface UiClip {
  left: number;
  top: number;
  right: number;
  bottom: number;
  radius?: number;
  fade?: UiFade;
}

export interface UiFade {
  from: number;
  before: number;
  to: number;
  after: number;
  across?: boolean;
}

export interface UiPainter {
  moved(by: UiMove, draw: () => void): void;
  plate(x: number, y: number, width: number, height: number, paint: UiPaint, clip: UiClip): void;
  burst(x: number, y: number, width: number, height: number, still: boolean, clip: UiClip): void;
  ring(x: number, y: number, ring: UiRing, clip: UiClip): void;
  line(x: number, y: number, line: string, node: UiText, clip: UiClip): void;
  image(x: number, y: number, node: UiImage, clip: UiClip, ink?: UiColor): void;
  hasAllOf(draw: () => void): boolean;
}

export type UiScreen = (width: number, height: number, footInset: number, headInset: number) => UiNode;

export interface UiViewStyle {
  look?: UiLook;
  focus: UiColor;
  scrollbar: UiColor;
  tip: (words: string) => UiNode;
  tipTurned?: (isOpen: boolean) => void;
  onVoice?: (voice: UiVoice | undefined) => void;
  onPoint?: () => void;
  isStill?: () => boolean;
}

const AT_LATEST_PX = 40;
const COMES_WITHIN_MS = 1_000;
const NEAR_OLDEST_PX = 100;

interface Scroller {
  placed: UiPlaced;
  offset: number;
  target: number;
  atLatest: boolean;
}

interface PlacedInput extends UiPlaced {
  node: UiInput;
}

interface Stood {
  root: UiPlaced;
  scrollers: Map<string, Scroller>;
  runningOut: Map<string, RunningOut>;
}

interface OpenLayer {
  placed: UiPlaced;
  stop: () => void;
}

const hasWaitedLongEnough = (comingSince: number): boolean => performance.now() - comingSince >= COMES_WITHIN_MS;

const pageIn = ({ id, node }: UiPlaced): string | null => {
  if (node.kind === "box" && node.comesWhole !== undefined) return `${id}|${node.comesWhole}`;
  return node.element?.layer ? id : null;
};

const pagesIn = (placed: UiPlaced): string[] => {
  const page = pageIn(placed);
  return [...(page === null ? [] : [page]), ...placed.children.flatMap(pagesIn)];
};

interface RunningOut {
  since: number;
  lastsMs: number;
}

interface Haul {
  pointer: number;
  startX: number;
  startY: number;
  haul: (across: number, down: number) => void;
  moved: boolean;
}

interface Drag {
  pointer: number;
  scrollers: string[];
  slider: string | null;
  startX: number;
  startY: number;
  dragDown: (() => void) | null;
  lastAt: number;
  lastTime: number;
  speed: number;
  moved: "across" | "down" | null;
}

interface Travel {
  across: number;
  down: number;
}

interface Found {
  placed: UiPlaced;
  shift: number;
  slid: number;
  scrollers: string[];
  ownFoot: number;
}

interface Showing {
  clearOfHeadFade: boolean;
  clearOfFootFade: boolean;
  withLine: boolean;
}

const SHOWN_BEST: Showing = { clearOfHeadFade: true, clearOfFootFade: true, withLine: true };
const SHOWN_WHOLE: Showing = { clearOfHeadFade: false, clearOfFootFade: false, withLine: false };
const WAYS_SHOWN: readonly Showing[] = [
  SHOWN_WHOLE,
  { ...SHOWN_WHOLE, clearOfHeadFade: true },
  { ...SHOWN_WHOLE, clearOfFootFade: true },
  { ...SHOWN_WHOLE, withLine: true },
  { ...SHOWN_WHOLE, withLine: true, clearOfFootFade: true },
];

const TOP_ROWS: RowsInView = { first: 0, held: null };
const DRAG_START_PX = 8;
const GLIDE_SECONDS = 0.3;
const FOLLOW_RATE = 18;
const LINE_PX = 40;
const DELTA_LINE = 1;
const DELTA_PAGE = 2;
const CULL_MARGIN_PX = 48;
const TIP_GAP_PX = 8;
const TIP_SHOWN = "data-tip-shown";
const TIP_EDGE_PX = 8;
const FOCUS_TILE = tileOf({ face: "light" }, "rest");
const POINTED_LIFT_PX = 3;
const FOCUS_WIDTH_PX = 2;
const ROUND_FOCUS_PX = 4;
const CARET_WIDTH_PX = 1;
const CARET_BLINK_MS = 530;
const SELECTION_STRENGTH = 0.35;
const bottomFade = (height: number) => clamp(Math.round(height / 20), FADE_PX.down.after, 36);
const FADE_PX = { down: { before: 20, after: 12 }, across: { before: 32, after: 32 } } as const;
const SCROLLBAR_WIDTH_PX = 4;
const SCROLLBAR_MIN_PX = 28;

const UNMOVED: UiMove = { x: 0, y: 0, scale: 1 };
const WINDOW_STARTS_AT = 0.96;

const fromFoot = (page: UiPlaced, dialog: UiPlaced, share: number): UiMove => ({
  ...UNMOVED,
  y: (1 - share) * (page.y + page.height - dialog.y),
  strength: 1,
});

const fromMiddle = ({ x, y, width, height }: UiPlaced, share: number): UiMove => {
  const scale = WINDOW_STARTS_AT + (1 - WINDOW_STARTS_AT) * share;
  return { x: (x + width / 2) * (1 - scale), y: (y + height / 2) * (1 - scale), scale, strength: share };
};

let layersOpened = 0;

export class UiView {
  private root: UiPlaced | null = null;
  private stoodBefore: Stood | null = null;
  private wasSeen = false;
  private build: UiScreen | null = null;
  private width = 0;
  private height = 0;
  private footInset = 0;
  private headInset = 0;
  private readonly mirror: UiMirror;
  private scrollers = new Map<string, Scroller>();
  private readonly rowsInView = new Map<string, RowsInView>();
  private readonly layout = () =>
    new UiLayout((id) => this.rowsInView.get(id) ?? TOP_ROWS, this.style.tip, this.width - TIP_EDGE_PX * 2);
  private readonly sending = new Set<string>();
  private readonly fonts = new Map<string, boolean>();
  private readonly layers = new Map<string, OpenLayer>();
  private coming = new Map<string, number>();
  private lacking: Map<string, number> | null = null;
  private pages: readonly string[] = [];
  private readonly focusedWhen = new Map<string, string | undefined>();
  private readonly shownWhen = new Map<string, string | undefined>();
  private runningOut = new Map<string, RunningOut>();
  private runAt = 0;
  private modal: string | null = null;
  private hovered: string | null = null;
  private hasMouse = false;
  private focused: string | null = null;
  private ink: UiInk | null = null;
  private raised = 0;
  private isGroupPointed = false;
  private held: string | null = null;
  private heldPlaced: UiPlaced | null = null;
  private tipped: string | null = null;
  private tipOwner: HTMLElement | null = null;
  private drag: Drag | null = null;
  private sliding: { pointer: number; id: string } | null = null;
  private haul: Haul | null = null;
  private swallowClick = false;
  private pressBegan: EventTarget | null = null;
  private caretShown = false;
  private caretBlink: ReturnType<typeof setInterval> | undefined;
  private stale = true;
  private awaitsDrawing: (() => void) | null = null;
  private touchedSinceDrawn = false;
  private readonly falls = new UiPressFall(() => this.standsStill());
  private readonly rises = new UiPointedRise(() => this.standsStill());
  private windowShare = 1;
  private readonly listening = new AbortController();

  constructor(
    private readonly surface: HTMLElement,
    private style: UiViewStyle,
  ) {
    const twins = document.createElement("div");
    twins.dataset.uiTwins = "";
    twins.style.cssText =
      "position:absolute;inset:0;overflow:clip;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);";
    surface.append(twins);
    this.mirror = new UiMirror(twins, (placed) => this.press(placed));
    this.listen();
    this.fit();
    if (typeof ResizeObserver !== "undefined") {
      const sizes = new ResizeObserver(() => this.fit());
      sizes.observe(surface);
      this.listening.signal.addEventListener("abort", () => sizes.disconnect());
    }
  }

  /** Takes a new style as it stands, its fields, focus and scrolled rows kept: what is shown next is laid out in it. */
  restyle(style: UiViewStyle): void {
    this.style = style;
    this.stale = true;
  }

  show(build: UiScreen): void {
    this.build = build;
    this.layOut();
  }

  showWhenDrawn(build: UiScreen, shown: () => void): void {
    if (this.touchedSinceDrawn && !this.awaitsDrawing) queueMicrotask(() => this.layOutPendingScreen());
    this.build = build;
    this.awaitsDrawing = shown;
    this.stale = true;
  }

  private layOutPendingScreen(): void {
    if (this.awaitsDrawing) this.layOut();
  }

  private layOutBeforeTouch(): void {
    this.touchedSinceDrawn = true;
    this.layOutPendingScreen();
  }

  private fit(): void {
    const { clientWidth: width, clientHeight: height } = this.surface;
    const { head, foot } = this.readInsets();
    const isSame = width === this.width && height === this.height && head === this.headInset && foot === this.footInset;
    if (isSame) return;
    this.headInset = head;
    this.footInset = foot;
    this.width = width;
    this.height = height;
    this.layOut();
  }

  private readInsets(): { head: number; foot: number } {
    const { paddingTop, paddingBottom } = getComputedStyle(this.mirror.host);
    const { top, bottom } = this.surface.getBoundingClientRect();
    const covered = (inset: string, away: number) => Math.max(0, (parseFloat(inset) || 0) - Math.max(0, away));
    return { head: covered(paddingTop, top), foot: covered(paddingBottom, window.innerHeight - bottom) };
  }

  openWindowBy(share: number): void {
    this.windowShare = share;
    this.stale = true;
  }

  refreshFixed(node: UiNode): void {
    if (!node.key || !this.root || this.awaitsDrawing) return;
    const find = (placed: UiPlaced): UiPlaced | undefined => {
      if (placed.node.key === node.key) return placed;
      for (const child of placed.children) {
        const match = find(child);
        if (match) return match;
      }
    };
    const placed = find(this.root);
    if (!placed) return;
    const { x, y, width, height, id } = placed;
    Object.assign(placed, this.layout().place(node, x, y, width, height, id));
    this.mirror.showInside(placed);
    this.invalidate();
  }

  invalidate(): void {
    this.stale = true;
  }

  takeStale(): boolean {
    this.layOutPendingScreen();
    this.touchedSinceDrawn = false;
    const stale = this.stale;
    this.stale = false;
    return stale;
  }

  get atRest(): boolean {
    return (
      !this.stale && !this.drag?.moved && [...this.scrollers.values()].every(({ offset, target }) => offset === target)
    );
  }

  advance(seconds: number): void {
    this.layOutPendingScreen();
    for (const [id, scroller] of this.scrollers) {
      const left = scroller.target - scroller.offset;
      if (left === 0) continue;
      const step = Math.abs(left) < 0.5 ? left : left * (1 - Math.exp(-seconds * FOLLOW_RATE));
      this.scrollTo(id, scroller.offset + step);
    }
    this.runOut();
    if (this.falls.settle()) this.stale = true;
    if (this.rises.settle()) this.stale = true;
    if ([...this.coming.values()].some(hasWaitedLongEnough)) this.stale = true;
  }

  private standsStill(): boolean {
    return this.style.isStill?.() === true || settledGraphics()?.profile.interfaceMoves === false;
  }

  private runOut(): void {
    if (this.style.isStill?.()) return;
    if ([...this.runningOut.values()].some(({ since, lastsMs }) => this.runAt < since + lastsMs)) this.stale = true;
    this.runAt = performance.now();
  }

  private leftOf(id: string): number {
    const running = this.runningOut.get(id);
    if (!running || this.style.isStill?.()) return 1;
    return clamp(1 - (performance.now() - running.since) / running.lastsMs, 0, 1);
  }

  draw(painter: UiPainter): void {
    const page: UiClip = { left: 0, top: 0, right: this.width, bottom: this.height };
    const stood = this.stoodBefore;
    if (!this.comesWhole(painter) && stood) return this.drawAsItStood(painter, stood, page);
    this.stoodBefore = null;
    this.wasSeen = true;
    if (this.root) this.drawPlaced(painter, this.root, 0, page);
    this.drawTip(painter, page);
  }

  get isComing(): boolean {
    return !this.root || this.coming.size > 0;
  }

  comesWhole(painter: UiPainter): boolean {
    const { root, windowShare } = this;
    if (!root || this.coming.size === 0) return root !== null;
    const page: UiClip = { left: 0, top: 0, right: this.width, bottom: this.height };
    const lacking = new Map<string, number>();
    this.lacking = lacking;
    this.windowShare = 1;
    painter.hasAllOf(() => this.drawPlaced(painter, root, 0, page));
    this.windowShare = windowShare;
    this.lacking = null;
    this.coming = lacking;
    return lacking.size === 0;
  }

  dispose(): void {
    this.listening.abort();
    clearInterval(this.caretBlink);
    this.mirror.clear();
    for (const { stop } of [...this.layers.values()].toReversed()) stop();
    this.layers.clear();
    this.surface.querySelector("[data-ui-twins]")?.remove();
  }

  private loadFonts(node: UiNode): void {
    const wanted = new Set<string>();
    collectFonts(node, wanted, this.style.tip);
    const missing = [...wanted].filter((font) => !this.fonts.has(font));
    if (missing.length === 0) return;
    for (const font of missing) this.fonts.set(font, false);
    void loadFaces(missing).then(() => {
      for (const font of missing) this.fonts.set(font, true);
      forgetTextMeasures();
      this.layOut();
    });
  }

  /** The browser lets go of its faces when the window's size changes: what is drawn until they are back is drawn again. */
  private async loadFontsAgain(): Promise<void> {
    await loadFaces([...this.fonts.keys()]);
    drawLettersAgain();
    this.layOut();
  }

  private layOut(): void {
    if (!this.build || this.listening.signal.aborted) return;
    const node = withSent(this.build(this.width, this.height, this.footInset, this.headInset), this.sending);
    this.loadFonts(node);
    const shownBefore = this.waysTypedIsShown();
    if (this.wasSeen) this.stoodBefore = this.asItStands();
    this.wasSeen = false;
    this.root = this.layout().place(node, 0, 0, this.width, this.height);
    this.mirror.show(this.root);
    const standing = new Set<string>();
    this.eachScroller(this.root, (placed) => {
      standing.add(placed.id);
      const before = this.scrollers.get(placed.id);
      const { offset, target } = standOf(placed, before);
      const most = scrollRoom(placed);
      const atLatest = before?.atLatest ?? true;
      this.scrollers.set(placed.id, {
        placed,
        offset: clamp(offset, 0, most),
        target: clamp(target, 0, most),
        atLatest,
      });
      this.moveTo(placed.id, offset);
    });
    for (const id of this.scrollers.keys()) if (!standing.has(id)) this.scrollers.delete(id);
    const shownNow = this.waysTypedIsShown();
    if (this.focused && shownBefore.some((way) => !shownNow.includes(way))) this.reveal(this.focused);
    if (this.tipped && !this.find(this.tipped)?.placed.tip) this.setTip(null);
    this.startRunningOut(this.root);
    this.showLayers();
    this.expectPages(pagesIn(this.root));
    this.focusCalled();
    this.showCalled();
    this.stale = true;
    for (const id of standing) this.askOlder(id);
    const shown = this.awaitsDrawing;
    this.awaitsDrawing = null;
    shown?.();
  }

  private expectPages(pages: readonly string[]): void {
    for (const page of this.coming.keys()) if (!pages.includes(page)) this.coming.delete(page);
    for (const page of pages) if (!this.pages.includes(page)) this.coming.set(page, performance.now());
    this.pages = pages;
  }

  private asItStands(): Stood | null {
    const { root, scrollers, runningOut } = this;
    return root && { root, scrollers: new Map(scrollers), runningOut: new Map(runningOut) };
  }

  private drawAsItStood(painter: UiPainter, stood: Stood, page: UiClip): void {
    const { scrollers, runningOut } = this;
    this.scrollers = stood.scrollers;
    this.runningOut = stood.runningOut;
    this.drawPlaced(painter, stood.root, 0, page);
    this.scrollers = scrollers;
    this.runningOut = runningOut;
  }

  private startRunningOut(root: UiPlaced): void {
    const running = runningOutIn(root);
    const kept = new Set(running.map(({ id }) => id));
    for (const id of this.runningOut.keys()) if (!kept.has(id)) this.runningOut.delete(id);
    for (const { id, lastsMs } of running)
      if (!this.runningOut.has(id)) this.runningOut.set(id, { since: performance.now(), lastsMs });
  }

  private press({ id, node }: UiPlaced): void {
    const { press, voice } = node.element!;
    if (press) this.style.onVoice?.(voice);
    const sent = press?.();
    if (!(sent instanceof Promise)) return;
    this.sending.add(id);
    this.layOut();
    void sent.finally(() => {
      this.sending.delete(id);
      this.layOut();
    });
  }

  private showLayers(): void {
    const shown = layersIn(this.root!);
    const kept = new Set(shown.map(({ id }) => id));
    this.modal = shown.findLast(({ node }) => node.element!.layer!.modal)?.id ?? null;
    for (const [id, { stop }] of [...this.layers].toReversed()) {
      if (kept.has(id)) continue;
      this.layers.delete(id);
      stop();
    }
    for (const placed of shown) {
      const open = this.layers.get(placed.id);
      if (open) open.placed = placed;
      else this.openLayer(placed);
    }
    if (this.modal) refreshInertOutside();
  }

  private openLayer(placed: UiPlaced): void {
    const { id } = placed;
    const opened: OpenLayer = { placed, stop: () => {} };
    this.layers.set(id, opened);
    this.setHovered(null);
    this.setTip(null);
    const name = `interface-layer-${(layersOpened += 1)}`;
    const closeOf = () => opened.placed.node.element?.layer?.close;
    const backOf = () => opened.placed.node.element?.layer?.back ?? closeOf();
    opened.stop = placed.node.element!.layer!.modal
      ? openModalLayer(this.mirror.elementOf(id)!, name, closeOf, backOf)
      : openSheetLayer(name, closeOf, backOf);
  }

  private focusCalled(): void {
    const called = lastCalled(this.root!, "focusWhen", this.focusedWhen);
    if (!called) return;
    this.mirror.focus(called.id);
    this.reveal(called.id);
  }

  private showCalled(): void {
    const called = lastCalled(this.root!, "showWhen", this.shownWhen);
    if (called) this.reveal(called.id);
  }

  private eachScroller(placed: UiPlaced, visit: (placed: UiPlaced) => void): void {
    if (placed.node.kind === "box" && placed.node.scroll) visit(placed);
    for (const child of placed.children) this.eachScroller(child, visit);
  }

  private placeTwin(id: string): void {
    const { placed, offset } = this.scrollers.get(id)!;
    this.mirror.scroll(id, offset, pinShift(placed, offset));
  }

  private scrollTo(id: string, offset: number): void {
    this.moveTo(id, offset);
    const { placed, offset: stands } = this.scrollers.get(id)!;
    standingOf(placed)?.moved(stands);
    this.askOlder(id);
  }

  private moveTo(id: string, offset: number): void {
    const scroller = this.scrollers.get(id)!;
    scroller.offset = clamp(offset, 0, scrollRoom(scroller.placed));
    for (const rows of scroller.placed.children) if (isRows(rows)) this.showRows(rows, scroller);
    this.placeTwin(id);
    this.tellLatest(scroller);
    this.stale = true;
  }

  private tellLatest(scroller: Scroller): void {
    const latest = latestOf(scroller.placed);
    const atLatest = scrollRoom(scroller.placed) - scroller.offset < AT_LATEST_PX;
    if (!latest || atLatest === scroller.atLatest) return;
    scroller.atLatest = atLatest;
    latest.moved?.(atLatest);
  }

  private askOlder(id: string): void {
    const { placed, offset } = this.scrollers.get(id)!;
    if (offset < NEAR_OLDEST_PX) latestOf(placed)?.nearOldest?.();
  }

  private showRows(rows: UiPlacedRows, { placed, offset }: Scroller): void {
    const { rowHeight, count, inView } = rows.node;
    const first = clamp(Math.floor((offset - (rows.y - placed.y)) / rowHeight), 0, count - inView);
    const focused = this.mirror.placedAt(document.activeElement)?.id;
    const held = focused ? (rows.children.find((row) => isWithin(focused, row.id))?.rowIndex ?? null) : null;
    const known = this.rowsInView.get(rows.id) ?? TOP_ROWS;
    if (known.first === first && known.held === held) return;
    this.rowsInView.set(rows.id, { first, held });
    rows.children = this.layout().placeRows(rows.node, rows.x, rows.y, rows.width, rows.id, rows.children);
    this.mirror.showInside(rows);
  }

  private scrollBy(ids: readonly string[], travel: Travel, glide: boolean): boolean {
    for (const id of ids) {
      const scroller = this.scrollers.get(id);
      if (!scroller) continue;
      const distance = travel[slidesAcross(scroller.placed) ? "across" : "down"];
      const target = clamp(scroller.target + distance, 0, scrollRoom(scroller.placed));
      if (target === scroller.target) continue;
      scroller.target = target;
      if (!glide) {
        this.scrollTo(id, target);
      }
      this.setTip(null);
      return true;
    }
    return false;
  }

  private hasCome(painter: UiPainter, placed: UiPlaced, shift: number, clip: UiClip): boolean {
    const page = pageIn(placed);
    const comingSince = page === null ? undefined : this.coming.get(page);
    if (page === null || comingSince === undefined) return true;
    if (!this.lacking) return false;
    this.coming.delete(page);
    const hasPictures = painter.hasAllOf(() => this.drawPlaced(painter, placed, shift, clip));
    const isWhole = hasPictures && ![...this.fonts.values()].includes(false);
    if (!isWhole && !hasWaitedLongEnough(comingSince)) this.lacking.set(page, comingSince);
    return isWhole;
  }

  private drawPlaced(painter: UiPainter, placed: UiPlaced, shift: number, clip: UiClip): void {
    const { node, x, width, height } = placed;
    const y = placed.y + shift - (node.kind === "box" && node.lifts ? this.raised * POINTED_LIFT_PX : 0);
    if (isOutside(x, y, width, Math.max(height, placed.contentHeight), clip)) return;
    if (node.kind === "text") {
      if (!this.fonts.get(faceOfLetters(node.style))) return;
      return drawText(painter, { ...placed, node: this.lettered(node) }, y, clip);
    }
    if (node.kind === "image")
      return painter.image(
        x,
        y,
        node.fill ? { ...node, width, height } : node,
        clip,
        this.ink?.icons ?? (node.sign ? this.ink?.paper : undefined),
      );
    if (node.kind === "ring") return painter.ring(x, y, { ...node, color: inkedOn(node.color, this.ink) }, clip);
    if (node.kind === "rows") {
      for (const row of placed.children) this.drawPlaced(painter, row, shift, clip);
      return;
    }
    if (node.kind === "input") return this.drawInput(painter, { ...placed, node }, y, clip);
    if (node.kind === "slider") return this.drawSliderAt(painter, { ...placed, node }, y, clip);
    if (node.whenPointed && !this.isGroupPointed) return;
    if (!this.hasCome(painter, placed, shift, clip)) return;
    if (node.element?.layer && this.windowShare < 1) return this.drawMovingWindow(painter, placed, node, y, clip);
    const paint = this.paintOf(placed.id, node);
    const pointedAt = this.pointedOf(node);
    const lit = paint?.rendered && pointedAt && placed.id !== this.held && node.paint;
    if (lit) {
      const opacity = this.rises.levelOf(placed.id, placed.id === this.hovered ? 1 : 0);
      const pointed = { ...lit, ...node.hover };
      if (opacity < 1) painter.plate(x, y, width, height, lit, clip);
      if (opacity > 0)
        painter.moved({ x: 0, y: 0, scale: 1, strength: opacity }, () =>
          painter.plate(x, y, width, height, pointed, clip),
        );
    } else if (paint) {
      const shown =
        this.ink?.paper && paint.fill && !paint.rendered ? { ...paint, fill: inkedOn(paint.fill, this.ink) } : paint;
      painter.plate(x, y, width, height, shown, clip);
    }
    const depth = paint?.sinks ? this.falls.depthOf(placed.id, placed.id === this.held) : 0;
    if (paint?.pressed && depth > 0 && depth < 1) {
      const leaving = { ...paint, ...paint.pressed };
      painter.moved({ x: 0, y: 0, scale: 1, strength: depth }, () => painter.plate(x, y, width, height, leaving, clip));
    }
    if (node.burning && !effectsOff) painter.burst(x, y, width, height, this.standsStill(), clip);
    const { ink } = this;
    this.ink = paint?.letters ?? ink;
    const { raised, isGroupPointed } = this;
    if (node.pointedInside) this.isGroupPointed = this.isPointedInside(placed.id);
    if (pointedAt) this.raised = this.rises.levelOf(placed.id, placed.id === this.hovered ? 1 : 0);
    if (node.scroll) this.drawScroller(painter, placed, shift, clip);
    else {
      const inside = node.clipped ? overlap(clip, edgesOf(placed, y, paint)) : clip;
      const left = { left: x, right: x + width * this.leftOf(placed.id), top: y, bottom: y + height };
      this.drawChildren(
        painter,
        placed,
        shift + (paint?.sinks ?? 0) * depth,
        node.runsOut === undefined ? inside : overlap(inside, left),
      );
    }
    this.ink = ink;
    this.raised = raised;
    this.isGroupPointed = isGroupPointed;
    if (placed.id === this.focused) this.drawFocus(painter, placed, y, paint, clip);
  }

  private pointedOf({ hover }: UiBox): UiRendered | undefined {
    return this.hasMouse ? hover?.rendered : undefined;
  }

  private drawMovingWindow(painter: UiPainter, placed: UiPlaced, ground: UiBox, y: number, clip: UiClip): void {
    const { x, width, height } = placed;
    const { paint } = ground;
    const strength = this.windowShare;
    if (paint) painter.moved({ ...UNMOVED, strength }, () => painter.plate(x, y, width, height, paint, clip));
    for (const dialog of placed.children) {
      const by = ground.align === "end" ? fromFoot(placed, dialog, strength) : fromMiddle(dialog, strength);
      painter.moved(by, () => this.drawPlaced(painter, dialog, y - placed.y, seenFrom(by, clip)));
    }
  }

  private isPointedInside(id: string): boolean {
    return [this.hovered, this.focused].some((at) => at !== null && isWithin(at, id));
  }

  private paintOf(id: string, { paint, hover, element, pointedInside }: UiBox): UiPaint | undefined {
    if (id === this.held && element?.press && paint?.pressed) return { ...paint, ...paint.pressed };
    const isPointed = pointedInside ? this.isPointedInside(id) : id === this.hovered;
    return isPointed && hover ? { ...paint, ...hover } : paint;
  }

  private lettered(node: UiText): UiText {
    if (!this.ink) return node;
    const { style } = node;
    return {
      ...node,
      color: inkedOn(node.color, this.ink),
      style: style.glow && !this.ink.paper ? style : { ...style, glow: this.ink.edges },
    };
  }

  private drawChildren(painter: UiPainter, placed: UiPlaced, shift: number, clip: UiClip): void {
    const drawIn = (inside: UiClip) => {
      for (const child of placed.children) this.drawPlaced(painter, child, shift, inside);
    };
    if (placed.node.kind !== "box" || !placed.node.view) return drawIn(clip);
    const view = placed.node.view();
    this.mirror.move(placed.id, view);
    if (!view) return;
    const { scale, strength } = view;
    const by = {
      x: placed.x * (1 - scale) + view.x,
      y: (placed.y + shift) * (1 - scale) + view.y,
      scale,
      strength,
    };
    painter.moved(by, () => drawIn(seenFrom(by, clip)));
  }

  private drawInput(painter: UiPainter, placed: PlacedInput, y: number, clip: UiClip): void {
    const { node, id, x, width, height } = placed;
    if (node.unseen) return;
    const focused = id === this.focused;
    const paint = { ...node.paint, ...(id === this.hovered && node.hover), ...(focused && node.focus) };
    painter.plate(x, y, width, height, paint, clip);
    const typed = this.mirror.typedIn(id);
    if (typed && this.fonts.get(faceOfLetters(node.style))) this.drawTyped(painter, placed, typed, y, clip);
  }

  private drawSliderAt(painter: UiPainter, placed: PlacedSlider, y: number, clip: UiClip): void {
    drawSlider(painter, placed, y, clip, (track) => {
      if (placed.id === this.focused)
        this.drawFocus(painter, { ...placed, ...track }, track.y, { radius: track.height / 2 }, clip);
    });
  }

  private drawTyped(painter: UiPainter, placed: PlacedInput, typed: UiTyped, y: number, clip: UiClip): void {
    const { node, id, height } = placed;
    const { style, pad = [0, 0, 0, 0], align = "start", placeholder } = node;
    const room = placed.width - pad[1] - pad[3];
    const shown = typed.text === "" ? textLines(placeholder?.text ?? "", style, room, 1)[0]! : typed.text;
    const written = typed.text === "" ? (placeholder?.color ?? node.color) : node.color;
    const color = inkedOn(written, node.paint?.letters ?? this.ink);
    const pieces = piecesAt(shown, style);
    const textWide = pieces.reduce((total, piece) => total + piece.width, 0);
    const left = placed.x + pad[3];
    const right = placed.x + placed.width - pad[1];
    const inside = overlap(clip, { left, right: right + CARET_WIDTH_PX, top: y, bottom: y + height });
    const free = Math.max(0, right - left - textWide);
    const caret = id === this.focused ? textWidth(typed.text.slice(0, typed.to), style) : null;
    const slid = slideWithCaret({ asked: typed.scrolled, textWide, room: right - left, caret });
    const start = left + { start: 0, center: free / 2, end: free }[align] - slid;
    const top = y + (height - style.line) / 2;
    const placeOf = (index: number) => start + textWidth(typed.text.slice(0, index), style);
    if (id === this.focused && typed.to > typed.from) {
      const from = placeOf(typed.from);
      const fill = withAlpha(this.style.focus, SELECTION_STRENGTH);
      painter.plate(from, top, placeOf(typed.to) - from, style.line, { fill }, inside);
    }
    for (const piece of pieces) {
      const line: UiText = { kind: "text", text: piece.text, style, color };
      const isSeen = !isOutside(start + piece.x, top, piece.width, style.line, inside);
      if (isSeen) painter.line(start + piece.x, top, piece.text, line, inside);
    }
    if (id === this.focused && typed.to === typed.from && this.caretShown)
      painter.plate(placeOf(typed.to), top, CARET_WIDTH_PX, style.line, { fill: node.color }, inside);
  }

  private showCaret(): void {
    clearInterval(this.caretBlink);
    this.caretShown = true;
    this.stale = true;
    this.caretBlink = setInterval(() => {
      this.caretShown = !this.caretShown;
      this.stale = true;
    }, CARET_BLINK_MS);
  }

  private drawAcross(painter: UiPainter, placed: UiPlaced, shift: number, clip: UiClip): void {
    const { offset } = this.scrollers.get(placed.id) ?? { offset: 0 };
    const by = { ...UNMOVED, x: -offset };
    const { before, after } = FADE_PX.across;
    const from = placed.x + offset;
    const fade = {
      from,
      before: clamp(offset, 0, before),
      to: from + placed.width,
      after: clamp(scrollRoom(placed) - offset, 0, after),
      across: true,
    };
    const { left, right } = edgesOf(placed, placed.y + shift, undefined);
    const sides = { ...clip, left: left - ROUND_FOCUS_PX, right: right + ROUND_FOCUS_PX };
    const inside = { ...seenFrom(by, overlap(clip, sides)), fade };
    painter.moved(by, () => {
      for (const child of placed.children) this.drawPlaced(painter, child, shift, inside);
    });
  }

  private drawScroller(painter: UiPainter, placed: UiPlaced, shift: number, clip: UiClip): void {
    if (slidesAcross(placed)) return this.drawAcross(painter, placed, shift, clip);
    const { offset } = this.scrollers.get(placed.id) ?? { offset: 0 };
    const y = placed.y + shift;
    const inside = overlap(clip, { left: placed.x, top: y, right: placed.x + placed.width, bottom: y + placed.height });
    const pinned = pinnedIn(placed);
    const pin = pinned ? pinShift(placed, offset) : 0;
    const room = scrollRoom(placed);
    const inset = this.ink?.paper && placed.node.kind === "box" ? Math.min(...(placed.node.pad ?? [0])) : 0;
    const from = y + inset;
    const to = y + placed.height - inset;
    const after = bottomFade(placed.height);
    const fade = {
      from,
      before: pin > 0 ? 0 : clamp(offset, 0, FADE_PX.down.before),
      to,
      after: pin < 0 ? 0 : clamp(room - offset, 0, after),
    };
    const list = { ...inside, top: Math.max(inside.top, from), bottom: Math.min(inside.bottom, to), fade };
    for (const child of placed.children) this.drawPlaced(painter, child, shift - offset, list);
    if (pinned && pin !== 0) this.drawPlaced(painter, pinned, shift - offset + pin, inside);
    if (room <= 0) return;
    const thumb = Math.max(SCROLLBAR_MIN_PX, (placed.height * placed.height) / placed.contentHeight);
    painter.plate(
      placed.x + placed.width - SCROLLBAR_WIDTH_PX - 2,
      y + 2 + ((placed.height - thumb - 4) * offset) / room,
      SCROLLBAR_WIDTH_PX,
      thumb,
      { fill: inkedOn(this.style.scrollbar, this.ink), radius: SCROLLBAR_WIDTH_PX / 2 },
      inside,
    );
  }

  private drawFocus(painter: UiPainter, placed: UiPlaced, y: number, paint: UiPaint | undefined, clip: UiClip): void {
    const rendered = paint?.focusRim ?? (paint?.rendered && FOCUS_TILE);
    if (rendered) return painter.plate(placed.x, y, placed.width, placed.height, { rendered }, clip);
    const radius = paint?.radius ?? 0;
    painter.plate(
      placed.x - FOCUS_WIDTH_PX,
      y - FOCUS_WIDTH_PX,
      placed.width + FOCUS_WIDTH_PX * 2,
      placed.height + FOCUS_WIDTH_PX * 2,
      { border: this.style.focus, borderWidth: FOCUS_WIDTH_PX, radius: radius + FOCUS_WIDTH_PX },
      clip,
    );
  }

  private drawTip(painter: UiPainter, page: UiClip): void {
    const owner = this.tipped ? this.find(this.tipped) : null;
    this.markTipOwner(owner?.placed.tip ? this.mirror.elementOf(owner.placed.id) : null);
    if (!owner?.placed.tip) return;
    const { placed, shift, slid } = owner;
    const tip = placed.tip!;
    const x = clamp(
      placed.x + slid + (placed.width - tip.width) / 2,
      TIP_EDGE_PX,
      this.width - tip.width - TIP_EDGE_PX,
    );
    const top = placed.y + shift;
    const bottom = top + placed.height;
    const y = top > this.height - bottom ? top - tip.height - TIP_GAP_PX : bottom + TIP_GAP_PX;
    this.drawPlaced(painter, moved(tip, Math.round(x), Math.round(y)), 0, page);
  }

  private markTipOwner(owner: HTMLElement | null): void {
    if (owner === this.tipOwner) return;
    this.tipOwner?.removeAttribute(TIP_SHOWN);
    owner?.setAttribute(TIP_SHOWN, "");
    this.tipOwner = owner;
  }

  /**
   * The ways the field being typed into is seen once its rows have come to rest: whole, clear of each fade, and with the
   * line that says what is wrong with it. A layout that loses any of them brings the field back.
   */
  private waysTypedIsShown(): readonly Showing[] {
    const typed = this.focused ? this.find(this.focused)?.placed : null;
    if (!typed || !isInput(typed)) return [];
    const isShown = (way: Showing) =>
      this.restsShowingField(typed.id, way).every(({ scroller, rest }) => Math.abs(rest - scroller.target) < 0.5);
    return WAYS_SHOWN.filter(isShown);
  }

  private find(id: string, at: "offset" | "target" = "offset"): Found | null {
    const search = (
      placed: UiPlaced,
      shift: number,
      slid: number,
      scrollers: string[],
      block: UiPlaced | null,
    ): Found | null => {
      if (placed.id === id) return { placed, shift, slid, scrollers, ownFoot: footOf(block ?? placed) };
      if (!id.startsWith(`${placed.id}/`)) return null;
      const scroller = this.scrollers.get(placed.id);
      const pinned = scroller ? pinnedIn(placed) : null;
      const isPinned = pinned !== null && (id === pinned.id || id.startsWith(`${pinned.id}/`));
      const pin = isPinned ? pinShift(placed, scroller![at]) : 0;
      const inside = scroller ? [placed.id, ...scrollers] : scrollers;
      const offset = scroller?.[at] ?? 0;
      const [down, across] = slidesAcross(placed) ? [0, offset] : [offset, 0];
      const around = placed.node.kind === "box" && placed.node.fieldWithLine ? placed : scroller ? null : block;
      for (const child of placed.children) {
        const found = search(child, shift - down + pin, slid - across, inside, around);
        if (found) return found;
      }
      return null;
    };
    return this.root ? search(this.root, 0, 0, [], null) : null;
  }

  private listen(): void {
    const { signal } = this.listening;
    const on = <K extends keyof HTMLElementEventMap>(
      type: K,
      handle: (event: HTMLElementEventMap[K]) => void,
      options: AddEventListenerOptions = {},
    ) => this.surface.addEventListener(type, handle, { signal, ...options });
    this.surface.style.touchAction = "none";
    this.surface.style.pointerEvents = "none";
    for (const touch of ["pointerdown", "keydown", "beforeinput", "click"] as const)
      on(touch, () => this.layOutBeforeTouch(), { capture: true });
    on("wheel", (event) => this.onWheel(event), { passive: false });
    on("pointerdown", (event) => this.setHeld(this.mirror.placedAt(event.target)));
    on("pointerdown", (event) => this.onPointerDown(event));
    on("pointermove", (event) => this.onPointerMove(event));
    for (const ended of ["pointerup", "pointercancel"] as const) {
      on(ended, () => this.setHeld(null));
      on(ended, (event) => this.onPointerEnd(event));
    }
    on("pointerleave", () => {
      this.setHovered(null);
      this.setHeld(null);
    });
    on("click", (event) => this.onClick(event), { capture: true });
    on("keydown", (event) => this.onKeyDown(event));
    on("focusin", (event) => this.onFocus(event));
    on("focusout", (event) => this.onBlur(event));
    on("input", (event) => this.onTyped(event));
    on("mousedown", (event) => {
      this.holdSlider(event);
      this.keepFieldFocus(event);
    });
    on("touchstart", (event) => this.holdSlider(event), { passive: false });
    on("compositionstart", (event) => this.mirror.compose(event.target));
    on("compositionend", (event) => this.onComposed(event));
    on("scroll", () => this.invalidate(), { capture: true });
    window.addEventListener("resize", () => void this.loadFontsAgain(), { signal });
    document.addEventListener("selectionchange", () => this.onCaretMoved(), { signal });
    this.listenForOutsidePress(signal);
  }

  private listenForOutsidePress(signal: AbortSignal): void {
    const capture = { signal, capture: true };
    let press: { start: PointerEvent; layer: OpenLayer } | null = null;
    const moved = (event: PointerEvent, start: PointerEvent) =>
      Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) >= DRAG_START_PX;
    document.addEventListener(
      "pointerdown",
      (start) => {
        const layer = this.outsideLayer(start.target);
        press = layer && start.isPrimary !== false && start.button === 0 ? { start, layer } : null;
      },
      capture,
    );
    document.addEventListener(
      "pointermove",
      (event) => {
        if (press && moved(event, press.start)) press = null;
      },
      capture,
    );
    document.addEventListener(
      "pointercancel",
      () => {
        press = null;
      },
      capture,
    );
    document.addEventListener(
      "pointerup",
      (event) => {
        const held = press;
        press = null;
        if (!held || event.pointerId !== held.start.pointerId || moved(event, held.start)) return;
        if (held.layer === this.outsideLayer(event.target)) held.layer.placed.node.element?.layer?.close?.();
      },
      capture,
    );
  }

  private outsideLayer(target: EventTarget | null): OpenLayer | undefined {
    if (!this.layers.size || !(target instanceof Element)) return;
    if (target.closest('[aria-expanded="true"], [aria-modal="true"], [data-kit-modal]')) return;
    const top = [...this.layers.values()].at(-1);
    if (!top?.placed.node.element?.layer?.closesOutside) return;
    const element = this.mirror.elementOf(top.placed.id);
    if (element && !element.closest("[inert]") && !element.contains(target)) return top;
  }

  private scrollersInReach(): string[] {
    return [...this.scrollers.keys()].filter((id) => this.modal === null || isWithin(id, this.modal));
  }

  private drawnScale(): number {
    return this.surface.getBoundingClientRect().width / this.width || 1;
  }

  private pointOn(event: { clientX: number; clientY: number }): { x: number; y: number } {
    const { left, top } = this.surface.getBoundingClientRect();
    const scale = this.drawnScale();
    return { x: (event.clientX - left) / scale, y: (event.clientY - top) / scale };
  }

  private scrollersAt(event: { clientX: number; clientY: number }): string[] {
    const { x, y } = this.pointOn(event);
    return this.scrollersInReach()
      .map((id) => this.find(id)!)
      .filter(({ placed, shift, slid }) => {
        const [left, top] = [placed.x + slid, placed.y + shift];
        return x >= left && x < left + placed.width && y >= top && y < top + placed.height;
      })
      .toSorted((one, other) => other.scrollers.length - one.scrollers.length)
      .map(({ placed }) => placed.id);
  }

  private onWheel(event: WheelEvent): void {
    if (event.ctrlKey) return;
    event.preventDefault();
    const unit = event.deltaMode === DELTA_LINE ? LINE_PX : event.deltaMode === DELTA_PAGE ? this.height : 1;
    const wheeled = this.mirror.placedAt(event.target, hearsWheel)?.node.element?.wheel;
    if (wheeled) return wheeled(event.deltaY * unit);
    const down = event.deltaY * unit;
    const isSideways = Math.abs(event.deltaX) > Math.abs(event.deltaY);
    this.scrollBy(this.scrollersAt(event), { across: isSideways ? event.deltaX * unit : down, down }, true);
  }

  private holdSlider(event: Event): void {
    const placed = this.mirror.placedAt(event.target);
    if (placed && isSlider(placed)) event.preventDefault();
  }

  private keepFieldFocus(event: Event): void {
    if (this.mirror.placedAt(event.target, isOption)) event.preventDefault();
  }

  private slide({ id, node }: PlacedSlider, value: number): void {
    node.onSlide(Math.min(value, node.max));
    queueMicrotask(() => this.mirror.syncTyped(id));
  }

  private slideTo(id: string, event: PointerEvent): void {
    const placed = this.find(id)?.placed;
    if (!placed || !isSlider(placed)) return;
    this.slide(placed, slidTo(placed, this.pointOn(event).x));
  }

  private startSliding(id: string, event: PointerEvent): void {
    this.drag = null;
    this.sliding = { pointer: event.pointerId, id };
    this.surface.setPointerCapture?.(event.pointerId);
    this.mirror.focus(id);
    this.slideTo(id, event);
  }

  private onPointerDown(event: PointerEvent): void {
    this.swallowClick = false;
    this.pressBegan = event.target;
    const hauled = event.button === 0 && this.mirror.placedAt(event.target, hearsDrag)?.node.element?.drag;
    if (hauled) return this.startHaul(event, hauled());
    const pressed = this.mirror.placedAt(event.target);
    const slider = pressed && isSlider(pressed) && !pressed.node.disabled ? pressed.id : null;
    const isMouse = event.pointerType === "mouse";
    if (isMouse && slider && event.button === 0) return this.startSliding(slider, event);
    const reached = this.scrollersAt(event);
    const scrollers = isMouse ? reached.filter((id) => slidesAcross(this.scrollers.get(id)!.placed)) : reached;
    if (isMouse && (event.button !== 0 || scrollers.length === 0)) return;
    for (const id of scrollers) {
      const scroller = this.scrollers.get(id)!;
      scroller.target = scroller.offset;
    }
    this.drag = {
      pointer: event.pointerId,
      scrollers,
      slider,
      startX: event.clientX,
      startY: event.clientY,
      dragDown: this.mirror.placedAt(event.target, dragsDown)?.node.element?.dragDown ?? null,
      lastAt: event.clientY,
      lastTime: event.timeStamp,
      speed: 0,
      moved: null,
    };
  }

  private directionOf({ scrollers }: Drag, event: PointerEvent, across: number, down: number): Drag["moved"] {
    const slides = scrollers.some((id) => slidesAcross(this.scrollers.get(id)!.placed));
    if (slides && across >= DRAG_START_PX && across > down) return "across";
    return event.pointerType !== "mouse" && down >= DRAG_START_PX ? "down" : null;
  }

  private startHaul({ pointerId: pointer, clientX: startX, clientY: startY }: PointerEvent, haul: Haul["haul"]): void {
    this.haul = { pointer, startX, startY, haul, moved: false };
  }

  private haulTo(event: PointerEvent, hauled: Haul): void {
    const across = event.clientX - hauled.startX;
    const down = event.clientY - hauled.startY;
    if (!hauled.moved && Math.hypot(across, down) < DRAG_START_PX) return;
    if (!hauled.moved) this.surface.setPointerCapture?.(event.pointerId);
    hauled.moved = true;
    const scale = this.drawnScale();
    hauled.haul(across / scale, down / scale);
  }

  private onPointerMove(event: PointerEvent): void {
    if (this.haul?.pointer === event.pointerId) return this.haulTo(event, this.haul);
    if (this.sliding?.pointer === event.pointerId) return this.slideTo(this.sliding.id, event);
    const { drag } = this;
    if (!drag || drag.pointer !== event.pointerId) {
      if (event.pointerType === "mouse") this.pointAt(event.target);
      return;
    }
    const across = Math.abs(event.clientX - drag.startX);
    const down = Math.abs(event.clientY - drag.startY);
    if (!drag.moved && drag.slider && across >= DRAG_START_PX && across > down)
      return this.startSliding(drag.slider, event);
    const at = (direction: Drag["moved"]) => (direction === "across" ? event.clientX : event.clientY);
    if (!drag.moved) {
      drag.moved = this.directionOf(drag, event, across, down);
      if (!drag.moved) return;
      drag.lastAt = at(drag.moved);
      drag.lastTime = event.timeStamp;
      this.surface.setPointerCapture?.(event.pointerId);
      return;
    }
    const distance = (drag.lastAt - at(drag.moved)) / this.drawnScale();
    const elapsed = Math.max(1, event.timeStamp - drag.lastTime) / 1000;
    drag.speed = drag.speed * 0.4 + (distance / elapsed) * 0.6;
    drag.lastAt = at(drag.moved);
    drag.lastTime = event.timeStamp;
    this.scrollBy(drag.scrollers, travelOf(drag.moved, distance), false);
  }

  private onPointerEnd(event: PointerEvent): void {
    if (this.haul?.pointer === event.pointerId) {
      this.swallowClick = this.haul.moved;
      this.haul = null;
      return;
    }
    if (this.sliding?.pointer === event.pointerId) {
      this.sliding = null;
      this.swallowClick = true;
      return;
    }
    const { drag } = this;
    if (!drag || drag.pointer !== event.pointerId) return;
    this.drag = null;
    if (event.type === "pointerup" && drag.slider && !drag.moved) return this.slideTo(drag.slider, event);
    this.swallowClick = drag.moved !== null;
    if (
      event.type === "pointerup" &&
      drag.dragDown &&
      drag.moved !== "across" &&
      event.clientY - drag.startY >= DRAG_DOWN_CLOSES_PX
    )
      return drag.dragDown();
    const flung = event.type === "pointerup" && event.timeStamp - drag.lastTime <= 100;
    if (drag.moved && flung) this.scrollBy(drag.scrollers, travelOf(drag.moved, drag.speed * GLIDE_SECONDS), true);
  }

  private endsBesideWindow(event: MouseEvent): boolean {
    const began = this.pressBegan;
    this.pressBegan = null;
    return began !== null && began !== event.target && this.mirror.placedAt(event.target)?.id === this.modal;
  }

  private onClick(event: MouseEvent): void {
    if (this.endsBesideWindow(event) || this.swallowClick) {
      this.swallowClick = false;
      event.stopPropagation();
      event.preventDefault();
      return;
    }
    const pressed = this.mirror.placedAt(event.target);
    if (pressed && this.goToOwnPlace(pressed.id)) {
      event.stopPropagation();
      event.preventDefault();
      return;
    }
    const opensTip = pressed?.tip && !this.mirror.placedAt(event.target, acts) && this.tipped !== pressed.id;
    this.setTip(opensTip ? pressed.id : null);
  }

  private goToOwnPlace(id: string): boolean {
    for (const scrollerId of this.find(id)?.scrollers ?? []) {
      const { placed, offset } = this.scrollers.get(scrollerId)!;
      const pinned = pinnedIn(placed);
      if (!pinned || !(id === pinned.id || id.startsWith(`${pinned.id}/`)) || pinShift(placed, offset) === 0) continue;
      const middle = pinned.y - placed.y + (pinned.height - placed.height) / 2;
      this.scrollers.get(scrollerId)!.target = clamp(middle, 0, scrollRoom(placed));
      return true;
    }
    return false;
  }

  private onTyped(event: Event): void {
    this.touchedSinceDrawn = true;
    const placed = this.mirror.placedAt(event.target);
    if (placed && isSlider(placed)) return this.slide(placed, (event.target as HTMLInputElement).valueAsNumber);
    const typed = placed && this.mirror.typedIn(placed.id);
    if (!typed || !isInput(placed)) return;
    this.showCaret();
    placed.node.onType(typed.text, typed.to);
    queueMicrotask(() => this.mirror.syncTyped(placed.id));
  }

  private onComposed(event: Event): void {
    this.mirror.compose(null);
    const placed = this.mirror.placedAt(event.target);
    if (placed) queueMicrotask(() => this.mirror.syncTyped(placed.id));
  }

  private onCaretMoved(): void {
    const placed = this.mirror.placedAt(document.activeElement);
    if (!placed || !isInput(placed)) return;
    this.showCaret();
    placed.node.onCaret?.(this.mirror.typedIn(placed.id)!.to);
  }

  private onInputKey(event: KeyboardEvent, { node }: PlacedInput): void {
    event.stopPropagation();
    if (!event.isComposing && node.onKey?.(event.key)) event.preventDefault();
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (event.key === "Escape") this.setTip(null);
    const pressed = this.mirror.placedAt(event.target);
    if (pressed && isInput(pressed)) return this.onInputKey(event, pressed);
    const next = pressed?.node.element?.steer?.(event.key);
    if (pressed && next) {
      event.preventDefault();
      this.mirror.focus(`${pressed.id.slice(0, pressed.id.lastIndexOf("/"))}/${next}`);
      return;
    }
    const travel = pageKeyTravel(event.key, this.height);
    if (travel === null || !((event.target as Element).matches("button, a") || isDialog(pressed))) return;
    const focused = this.focused ? this.find(this.focused) : null;
    if (this.scrollBy(focused?.scrollers ?? this.scrollersInReach(), travel, true)) event.preventDefault();
  }

  private onFocus(event: FocusEvent): void {
    const placed = this.mirror.placedAt(event.target);
    if (!placed || isDialog(placed) || !(event.target as Element).matches(":focus-visible")) return;
    this.setFocused(placed.id);
    if (isInput(placed)) this.showCaret();
    this.reveal(placed.id);
    this.setTip(placed.tip ? placed.id : null);
  }

  private onBlur(event: FocusEvent): void {
    clearInterval(this.caretBlink);
    this.setFocused(null);
    const placed = this.mirror.placedAt(event.target);
    if (placed) this.mirror.syncTyped(placed.id);
  }

  private reveal(id: string): void {
    const found = this.find(id);
    if (!found) return;
    if (isInput(found.placed)) {
      for (const { scroller, rest } of this.restsShowingField(id)) scroller.target = rest;
      return;
    }
    const moved: Travel = { across: 0, down: 0 };
    for (const scrollerId of found.scrollers) {
      const view = this.find(scrollerId)!;
      const scroller = this.scrollers.get(scrollerId)!;
      const axis = slidesAcross(view.placed) ? "across" : "down";
      const fade = FADE_PX[axis];
      const [part, seen] = [stretchOf(found, axis), stretchOf(view, axis)];
      const from = part.from - moved[axis];
      const move = shortestMove(
        from - fade.before - seen.from,
        from + part.long + (axis === "down" ? bottomFade(seen.long) : fade.after) - (seen.from + seen.long),
      );
      const target = clamp(scroller.offset + move, 0, scrollRoom(scroller.placed));
      moved[axis] += target - scroller.offset;
      scroller.target = target;
    }
  }

  /**
   * Where the rows around a field come to rest to show it whole, clear of their fades as far as there is room, and with
   * the line that says what is wrong with it where both fit.
   */
  private restsShowingField(
    id: string,
    { clearOfHeadFade, clearOfFootFade, withLine } = SHOWN_BEST,
  ): { scroller: Scroller; rest: number }[] {
    const field = this.find(id, "target")!;
    const moved: Travel = { across: 0, down: 0 };
    return field.scrollers.map((scrollerId) => {
      const view = this.find(scrollerId, "target")!;
      const scroller = this.scrollers.get(scrollerId)!;
      const axis = slidesAcross(view.placed) ? "across" : "down";
      const [part, seen] = [stretchOf(field, axis), stretchOf(view, axis)];
      const toLine = field.ownFoot - field.placed.y;
      if (withLine && axis === "down" && toLine <= seen.long) part.long = toLine;
      const before = FADE_PX[axis].before;
      const after = axis === "down" ? bottomFade(seen.long) : FADE_PX[axis].after;
      const clear = clamp((seen.long - part.long) / (before + after), 0, 1);
      const from = part.from - moved[axis];
      const move = shortestMove(
        from - (clearOfHeadFade ? before * clear : 0) - seen.from,
        from + part.long + (clearOfFootFade ? after * clear : 0) - (seen.from + seen.long),
      );
      const rest = clamp(scroller.target + move, 0, scrollRoom(scroller.placed));
      moved[axis] += rest - scroller.target;
      return { scroller, rest };
    });
  }

  private pointAt(target: EventTarget | null): void {
    if (!this.hasMouse) this.stale = true;
    this.hasMouse = true;
    this.setHovered(this.mirror.placedAt(target));
  }

  private setHovered(placed: UiPlaced | null): void {
    const id = placed?.id ?? null;
    if (id === this.hovered) return;
    this.rises.point(this.hovered, id);
    this.hovered = id;
    this.surface.style.cursor = placed?.node.element?.press ? "pointer" : "";
    this.setTip(placed?.tip ? placed.id : null);
    this.stale = true;
    if (this.hasMouse && placed?.node.element?.press) this.style.onPoint?.();
  }

  private setHeld(placed: UiPlaced | null): void {
    const id = placed?.id ?? null;
    if (id === this.held) return;
    if (this.held !== null && isSinking(this.heldPlaced)) this.falls.letGo(this.held);
    this.held = id;
    this.heldPlaced = placed;
    this.stale = true;
  }

  private setFocused(id: string | null): void {
    if (id === this.focused) return;
    this.focused = id;
    this.stale = true;
  }

  private setTip(id: string | null): void {
    if (id === this.tipped) return;
    const isTurned = (id === null) !== (this.tipped === null);
    this.tipped = id;
    this.stale = true;
    if (isTurned) this.style.tipTurned?.(id !== null);
  }
}

const isSinking = (placed: UiPlaced | null): boolean =>
  placed?.node.kind === "box" && placed.node.paint?.sinks !== undefined && Boolean(placed.node.element?.press);

const clamp = (value: number, least: number, most: number): number =>
  Math.max(least, Math.min(value, Math.max(least, most)));

const scrollRoom = (placed: UiPlaced): number =>
  Math.max(0, slidesAcross(placed) ? placed.contentWidth - placed.width : placed.contentHeight - placed.height);

const travelOf = (direction: Drag["moved"], distance: number): Travel => ({
  across: direction === "across" ? distance : 0,
  down: direction === "down" ? distance : 0,
});

const footOf = ({ y, height }: UiPlaced): number => y + height;

const stretchOf = ({ placed, shift, slid }: Found, axis: keyof Travel): { from: number; long: number } =>
  axis === "across" ? { from: placed.x + slid, long: placed.width } : { from: placed.y + shift, long: placed.height };

const latestOf = ({ node }: UiPlaced) => (node.kind === "box" ? node.scroll?.latest : undefined);

const standingOf = ({ node }: UiPlaced) => (node.kind === "box" ? node.scroll?.stands : undefined);

const standOf = (placed: UiPlaced, before: Scroller | undefined): Pick<Scroller, "offset" | "target"> => {
  if (!latestOf(placed)) {
    const at = standingOf(placed)?.at ?? 0;
    return before ?? { offset: at, target: at };
  }
  const latest = scrollRoom(placed);
  if (!before || scrollRoom(before.placed) - before.target < AT_LATEST_PX) return { offset: latest, target: latest };
  const moved = lineReadMoved(before, placed);
  return { offset: before.offset + moved, target: before.target + moved };
};

const lineReadMoved = ({ placed: before, offset }: Scroller, now: UiPlaced): number => {
  const standing = new Map(now.children.map((line) => [line.id, line]));
  const read = before.children.find((line) => line.y + line.height - before.y > offset && standing.has(line.id));
  return read ? standing.get(read.id)!.y - now.y - (read.y - before.y) : 0;
};

const isInput = (placed: UiPlaced): placed is PlacedInput => placed.node.kind === "input";

const runningOutIn = ({ id, node, children }: UiPlaced): { id: string; lastsMs: number }[] => [
  ...(node.kind === "box" && node.runsOut !== undefined ? [{ id, lastsMs: node.runsOut }] : []),
  ...children.flatMap(runningOutIn),
];

type Call = "focusWhen" | "showWhen";

const callableIn = (placed: UiPlaced, call: Call): UiPlaced[] => [
  ...(placed.node.element?.[call] === undefined ? [] : [placed]),
  ...placed.children.flatMap((child) => callableIn(child, call)),
];

const shortestMove = (toTop: number, toFoot: number): number => {
  if (toTop > 0 && toFoot > 0) return Math.min(toTop, toFoot);
  if (toTop < 0 && toFoot < 0) return Math.max(toTop, toFoot);
  return 0;
};

const lastCalled = (root: UiPlaced, call: Call, answered: Map<string, string | undefined>): UiPlaced | undefined => {
  const callable = callableIn(root, call);
  const kept = new Set(callable.map(({ id }) => id));
  for (const id of answered.keys()) if (!kept.has(id)) answered.delete(id);
  const called = callable.filter(({ id, node }) => {
    const when = node.element?.[call];
    const isCalled = when !== answered.get(id);
    answered.set(id, when);
    return isCalled;
  });
  return called.at(-1);
};

function piecesAt(value: string, style: UiInput["style"]): { text: string; x: number; width: number }[] {
  let x = 0;
  return typedPieces(value).map((text) => {
    const width = textWidth(text, style);
    x += width;
    return { text, x: x - width, width };
  });
}

const isRows = (placed: UiPlaced): placed is UiPlacedRows => placed.node.kind === "rows";

const isDialog = (placed: UiPlaced | null): boolean => placed?.node.element?.attributes?.role === "dialog";

const dragsDown = ({ node }: UiPlaced): boolean => node.element?.dragDown !== undefined;

const hearsDrag = ({ node }: UiPlaced): boolean => node.element?.drag !== undefined;

const acts = ({ node }: UiPlaced): boolean => node.element?.press !== undefined;

const hearsWheel = ({ node }: UiPlaced): boolean => node.element?.wheel !== undefined;

const isOption = ({ node }: UiPlaced): boolean => node.element?.attributes?.role === "option";

const layersIn = (placed: UiPlaced): UiPlaced[] => [
  ...(placed.node.element?.layer ? [placed] : []),
  ...placed.children.flatMap(layersIn),
];

const isWithin = (id: string, owner: string): boolean => id === owner || id.startsWith(`${owner}/`);

const isOutside = (x: number, y: number, width: number, height: number, clip: UiClip): boolean =>
  x + width + CULL_MARGIN_PX < clip.left ||
  x - CULL_MARGIN_PX > clip.right ||
  y + height + CULL_MARGIN_PX < clip.top ||
  y - CULL_MARGIN_PX > clip.bottom;

const isWithinClip = (one: UiClip, other: UiClip): boolean =>
  one.left >= other.left && one.top >= other.top && one.right <= other.right && one.bottom <= other.bottom;

const overlap = (one: UiClip, other: UiClip): UiClip => {
  const fade = other.fade ?? one.fade;
  if (isWithinClip(other, one)) return { ...other, fade };
  return {
    fade,
    left: Math.max(one.left, other.left),
    top: Math.max(one.top, other.top),
    right: Math.min(one.right, other.right),
    bottom: Math.min(one.bottom, other.bottom),
    radius: isWithinClip(one, other) ? one.radius : undefined,
  };
};

const edgesOf = ({ x, width, height }: UiPlaced, y: number, paint: UiPaint | undefined): UiClip => ({
  left: x,
  top: y,
  right: x + width,
  bottom: y + height,
  radius: paint?.radius,
});

const seenFrom = ({ x, y, scale }: UiMove, { left, top, right, bottom, radius }: UiClip): UiClip => ({
  left: (left - x) / scale,
  top: (top - y) / scale,
  right: (right - x) / scale,
  bottom: (bottom - y) / scale,
  radius: radius && radius / scale,
});

const moved = (placed: UiPlaced, x: number, y: number): UiPlaced => ({
  ...placed,
  x: placed.x + x,
  y: placed.y + y,
  children: placed.children.map((child) => moved(child, x, y)),
});

function slideWithCaret(line: { asked: number; textWide: number; room: number; caret: number | null }): number {
  const { asked, textWide, room, caret } = line;
  const held = clamp(asked, 0, Math.max(0, textWide - room));
  return caret === null ? held : clamp(held, Math.max(0, caret - room), caret);
}

function pinShift(scroller: UiPlaced, offset: number): number {
  const pinned = pinnedIn(scroller);
  if (!pinned) return 0;
  const top = pinned.y - scroller.y - offset;
  return clamp(top, 0, scroller.height - pinned.height) - top;
}

function pageKeyTravel(key: string, page: number): Travel | null {
  const bothWays = (distance: number): Travel => ({ across: distance, down: distance });
  if (key === "PageDown") return bothWays(page * 0.9);
  if (key === "PageUp") return bothWays(-page * 0.9);
  if (key === "ArrowDown") return { across: 0, down: LINE_PX };
  if (key === "ArrowUp") return { across: 0, down: -LINE_PX };
  if (key === "End") return bothWays(Infinity);
  return key === "Home" ? bothWays(-Infinity) : null;
}

const loadFaces = (faces: readonly string[]) =>
  Promise.all(
    faces.map((font) =>
      document.fonts
        .load(font, LETTERS_OF_EVERY_FACE)
        .catch((cause: unknown) => console.error("interface_font_failed", { font, cause })),
    ),
  );

function collectFonts(node: UiNode, fonts: Set<string>, tipOf: (words: string) => UiNode): void {
  if (node.kind === "text" || node.kind === "input") fonts.add(faceOfLetters(node.style));
  if (node.kind === "box") for (const child of node.children) collectFonts(child, fonts, tipOf);
  if (node.kind === "rows" && node.count > 0) collectFonts(node.rowAt(0), fonts, tipOf);
  const tip = node.element?.tip;
  if (tip) collectFonts(typeof tip === "string" ? tipOf(tip) : tip, fonts, tipOf);
}

import { type RowsInView, type UiPlaced, type UiPlacedRows, UiLayout } from "./ui-layout";
import { pinnedIn, UiMirror } from "./ui-mirror";
import type { UiColor, UiImage, UiNode, UiPaint, UiRing, UiText } from "./ui-node";
import { fontOf, forgetTextMeasures } from "./ui-type";

export interface UiClip {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface UiPainter {
  plate(x: number, y: number, width: number, height: number, paint: UiPaint, clip: UiClip): void;
  ring(x: number, y: number, ring: UiRing, clip: UiClip): void;
  line(x: number, y: number, line: string, node: UiText, clip: UiClip): void;
  image(x: number, y: number, node: UiImage, clip: UiClip): void;
}

export type UiScreen = (width: number, height: number) => UiNode;

export interface UiViewStyle {
  focus: UiColor;
  scrollbar: UiColor;
}

interface Scroller {
  placed: UiPlaced;
  offset: number;
  target: number;
}

interface Drag {
  pointer: number;
  scrollers: string[];
  startY: number;
  lastY: number;
  lastTime: number;
  speed: number;
  moved: boolean;
}

const TOP_ROWS: RowsInView = { first: 0, held: null };
const DRAG_START_PX = 8;
const GLIDE_SECONDS = 0.3;
const FOLLOW_RATE = 18;
const LINE_PX = 40;
const DELTA_LINE = 1;
const DELTA_PAGE = 2;
const CULL_MARGIN_PX = 48;
const TIP_GAP_PX = 8;
const TIP_EDGE_PX = 8;
const FOCUS_WIDTH_PX = 2;
const SCROLLBAR_WIDTH_PX = 4;
const SCROLLBAR_MIN_PX = 28;

export class UiView {
  private root: UiPlaced | null = null;
  private build: UiScreen | null = null;
  private width = 0;
  private height = 0;
  private readonly mirror: UiMirror;
  private readonly scrollers = new Map<string, Scroller>();
  private readonly rowsInView = new Map<string, RowsInView>();
  private readonly layout = () => new UiLayout((id) => this.rowsInView.get(id) ?? TOP_ROWS);
  private readonly fonts = new Map<string, boolean>();
  private hovered: string | null = null;
  private focused: string | null = null;
  private tipped: string | null = null;
  private drag: Drag | null = null;
  private swallowClick = false;
  private stale = true;
  private readonly listening = new AbortController();

  constructor(
    private readonly surface: HTMLElement,
    private readonly style: UiViewStyle,
  ) {
    const twins = document.createElement("div");
    twins.dataset.uiTwins = "";
    twins.style.cssText = "position:absolute;inset:0;overflow:clip;";
    surface.append(twins);
    this.mirror = new UiMirror(twins);
    this.listen();
    this.fit();
    if (typeof ResizeObserver !== "undefined") {
      const sizes = new ResizeObserver(() => this.fit());
      sizes.observe(surface);
      this.listening.signal.addEventListener("abort", () => sizes.disconnect());
    }
  }

  show(build: UiScreen): void {
    this.build = build;
    this.layOut();
  }

  private fit(): void {
    const { clientWidth: width, clientHeight: height } = this.surface;
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    this.layOut();
  }

  invalidate(): void {
    this.stale = true;
  }

  takeStale(): boolean {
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
    for (const [id, scroller] of this.scrollers) {
      const left = scroller.target - scroller.offset;
      if (left === 0) continue;
      const step = Math.abs(left) < 0.5 ? left : left * (1 - Math.exp(-seconds * FOLLOW_RATE));
      this.moveTo(id, scroller.offset + step);
    }
  }

  draw(painter: UiPainter): void {
    if (!this.root) return;
    const page: UiClip = { left: 0, top: 0, right: this.width, bottom: this.height };
    this.drawPlaced(painter, this.root, 0, page);
    this.drawTip(painter, page);
  }

  dispose(): void {
    this.listening.abort();
    this.mirror.clear();
    this.surface.querySelector("[data-ui-twins]")?.remove();
  }

  private loadFonts(node: UiNode): void {
    const wanted = new Set<string>();
    collectFonts(node, wanted);
    const missing = [...wanted].filter((font) => !this.fonts.has(font));
    if (missing.length === 0) return;
    for (const font of missing) this.fonts.set(font, false);
    const loads = missing.map((font) =>
      document.fonts.load(font).catch((cause: unknown) => console.error("interface_font_failed", { font, cause })),
    );
    void Promise.all(loads).then(() => {
      for (const font of missing) this.fonts.set(font, true);
      forgetTextMeasures();
      this.layOut();
    });
  }

  private layOut(): void {
    if (!this.build || this.listening.signal.aborted) return;
    const node = this.build(this.width, this.height);
    this.loadFonts(node);
    this.root = this.layout().place(node, 0, 0, this.width, this.height);
    this.mirror.show(this.root);
    const standing = new Set<string>();
    this.eachScroller(this.root, (placed) => {
      standing.add(placed.id);
      const { offset, target } = this.scrollers.get(placed.id) ?? { offset: 0, target: 0 };
      const most = scrollRoom(placed);
      this.scrollers.set(placed.id, { placed, offset: clamp(offset, 0, most), target: clamp(target, 0, most) });
      this.moveTo(placed.id, offset);
    });
    for (const id of this.scrollers.keys()) if (!standing.has(id)) this.scrollers.delete(id);
    this.stale = true;
  }

  private eachScroller(placed: UiPlaced, visit: (placed: UiPlaced) => void): void {
    if (placed.node.kind === "box" && placed.node.scroll) visit(placed);
    for (const child of placed.children) this.eachScroller(child, visit);
  }

  private placeTwin(id: string): void {
    const { placed, offset } = this.scrollers.get(id)!;
    this.mirror.scroll(id, offset, pinShift(placed, offset));
  }

  private moveTo(id: string, offset: number): void {
    const scroller = this.scrollers.get(id)!;
    scroller.offset = clamp(offset, 0, scrollRoom(scroller.placed));
    for (const rows of scroller.placed.children) if (isRows(rows)) this.showRows(rows, scroller);
    this.placeTwin(id);
    this.stale = true;
  }

  private showRows(rows: UiPlacedRows, { placed, offset }: Scroller): void {
    const { rowHeight, count, inView } = rows.node;
    const first = clamp(Math.floor((offset - (rows.y - placed.y)) / rowHeight), 0, count - inView);
    const held = this.focused ? (rows.children.find((row) => isWithin(this.focused!, row.id))?.rowIndex ?? null) : null;
    const known = this.rowsInView.get(rows.id) ?? TOP_ROWS;
    if (known.first === first && known.held === held) return;
    this.rowsInView.set(rows.id, { first, held });
    rows.children = this.layout().placeRows(rows.node, rows.x, rows.y, rows.width, rows.id, rows.children);
    this.mirror.showInside(rows);
  }

  private scrollBy(ids: readonly string[], distance: number, glide: boolean): boolean {
    for (const id of ids) {
      const scroller = this.scrollers.get(id);
      if (!scroller) continue;
      const target = clamp(scroller.target + distance, 0, scrollRoom(scroller.placed));
      if (target === scroller.target) continue;
      scroller.target = target;
      if (!glide) this.moveTo(id, target);
      this.setTip(null);
      return true;
    }
    return false;
  }

  private drawPlaced(painter: UiPainter, placed: UiPlaced, shift: number, clip: UiClip): void {
    const { node, x, width, height } = placed;
    const y = placed.y + shift;
    if (isOutside(x, y, width, Math.max(height, placed.contentHeight), clip)) return;
    if (node.kind === "text") {
      if (!this.fonts.get(fontOf(node.style))) return;
      placed.lines.forEach((line, index) => painter.line(x, y + index * node.style.line, line, node, clip));
      return;
    }
    if (node.kind === "image") return painter.image(x, y, node, clip);
    if (node.kind === "ring") return painter.ring(x, y, node, clip);
    if (node.kind === "rows") {
      for (const row of placed.children) this.drawPlaced(painter, row, shift, clip);
      return;
    }
    const paint = placed.id === this.hovered && node.hover ? { ...node.paint, ...node.hover } : node.paint;
    if (paint) painter.plate(x, y, width, height, paint, clip);
    if (node.scroll) this.drawScroller(painter, placed, shift, clip);
    else for (const child of placed.children) this.drawPlaced(painter, child, shift, clip);
    if (placed.id === this.focused) this.drawFocus(painter, placed, y, paint?.radius ?? 0, clip);
  }

  private drawScroller(painter: UiPainter, placed: UiPlaced, shift: number, clip: UiClip): void {
    const { offset } = this.scrollers.get(placed.id) ?? { offset: 0 };
    const y = placed.y + shift;
    const inside = overlap(clip, { left: placed.x, top: y, right: placed.x + placed.width, bottom: y + placed.height });
    const pinned = pinnedIn(placed);
    for (const child of placed.children) this.drawPlaced(painter, child, shift - offset, inside);
    if (pinned) {
      const pin = pinShift(placed, offset);
      if (pin !== 0) this.drawPlaced(painter, pinned, shift - offset + pin, inside);
    }
    const room = scrollRoom(placed);
    if (room <= 0) return;
    const thumb = Math.max(SCROLLBAR_MIN_PX, (placed.height * placed.height) / placed.contentHeight);
    painter.plate(
      placed.x + placed.width - SCROLLBAR_WIDTH_PX - 2,
      y + 2 + ((placed.height - thumb - 4) * offset) / room,
      SCROLLBAR_WIDTH_PX,
      thumb,
      { fill: this.style.scrollbar, radius: SCROLLBAR_WIDTH_PX / 2 },
      inside,
    );
  }

  private drawFocus(painter: UiPainter, placed: UiPlaced, y: number, radius: number, clip: UiClip): void {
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
    if (!owner?.placed.tip) return;
    const { placed, shift } = owner;
    const tip = placed.tip!;
    const x = clamp(placed.x + (placed.width - tip.width) / 2, TIP_EDGE_PX, this.width - tip.width - TIP_EDGE_PX);
    const above = placed.y + shift - tip.height - TIP_GAP_PX;
    const y = above >= 0 ? above : placed.y + shift + placed.height + TIP_GAP_PX;
    this.drawPlaced(painter, moved(tip, Math.round(x), Math.round(y)), 0, page);
  }

  private find(id: string): { placed: UiPlaced; shift: number; scrollers: string[] } | null {
    const search = (
      placed: UiPlaced,
      shift: number,
      scrollers: string[],
    ): { placed: UiPlaced; shift: number; scrollers: string[] } | null => {
      if (placed.id === id) return { placed, shift, scrollers };
      if (!id.startsWith(`${placed.id}/`)) return null;
      const scroller = this.scrollers.get(placed.id);
      const pinned = scroller ? pinnedIn(placed) : null;
      const isPinned = pinned !== null && (id === pinned.id || id.startsWith(`${pinned.id}/`));
      const pin = isPinned ? pinShift(placed, scroller!.offset) : 0;
      const inside = scroller ? [placed.id, ...scrollers] : scrollers;
      for (const child of placed.children) {
        const found = search(child, shift - (scroller?.offset ?? 0) + pin, inside);
        if (found) return found;
      }
      return null;
    };
    return this.root ? search(this.root, 0, []) : null;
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
    on("wheel", (event) => this.onWheel(event), { passive: false });
    on("pointerdown", (event) => this.onPointerDown(event));
    on("pointermove", (event) => this.onPointerMove(event));
    on("pointerup", (event) => this.onPointerEnd(event));
    on("pointercancel", (event) => this.onPointerEnd(event));
    on("pointerleave", () => this.setHovered(null));
    on("click", (event) => this.onClick(event), { capture: true });
    on("keydown", (event) => this.onKeyDown(event));
    on("focusin", (event) => this.onFocus(event));
    on("focusout", () => this.setFocused(null));
  }

  private scrollersAt(event: { clientX: number; clientY: number }): string[] {
    const bounds = this.surface.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    return [...this.scrollers.keys()]
      .map((id) => this.find(id)!)
      .filter(({ placed, shift }) => {
        const top = placed.y + shift;
        return x >= placed.x && x < placed.x + placed.width && y >= top && y < top + placed.height;
      })
      .toSorted((one, other) => other.scrollers.length - one.scrollers.length)
      .map(({ placed }) => placed.id);
  }

  private onWheel(event: WheelEvent): void {
    if (event.ctrlKey) return;
    event.preventDefault();
    const unit = event.deltaMode === DELTA_LINE ? LINE_PX : event.deltaMode === DELTA_PAGE ? this.height : 1;
    this.scrollBy(this.scrollersAt(event), event.deltaY * unit, true);
  }

  private onPointerDown(event: PointerEvent): void {
    this.swallowClick = false;
    if (event.pointerType === "mouse") return;
    const scrollers = this.scrollersAt(event);
    for (const id of scrollers) {
      const scroller = this.scrollers.get(id)!;
      scroller.target = scroller.offset;
    }
    this.drag = {
      pointer: event.pointerId,
      scrollers,
      startY: event.clientY,
      lastY: event.clientY,
      lastTime: event.timeStamp,
      speed: 0,
      moved: false,
    };
  }

  private onPointerMove(event: PointerEvent): void {
    const { drag } = this;
    if (!drag || drag.pointer !== event.pointerId) {
      if (event.pointerType === "mouse") this.setHovered(this.mirror.placedAt(event.target));
      return;
    }
    if (!drag.moved && Math.abs(event.clientY - drag.startY) < DRAG_START_PX) return;
    if (!drag.moved) {
      drag.moved = true;
      drag.lastY = event.clientY;
      drag.lastTime = event.timeStamp;
      this.surface.setPointerCapture?.(event.pointerId);
      return;
    }
    const distance = drag.lastY - event.clientY;
    const elapsed = Math.max(1, event.timeStamp - drag.lastTime) / 1000;
    drag.speed = drag.speed * 0.4 + (distance / elapsed) * 0.6;
    drag.lastY = event.clientY;
    drag.lastTime = event.timeStamp;
    this.scrollBy(drag.scrollers, distance, false);
  }

  private onPointerEnd(event: PointerEvent): void {
    const { drag } = this;
    if (!drag || drag.pointer !== event.pointerId) return;
    this.drag = null;
    this.swallowClick = drag.moved;
    const held = event.timeStamp - drag.lastTime > 100;
    if (drag.moved && !held) this.scrollBy(drag.scrollers, drag.speed * GLIDE_SECONDS, true);
  }

  private onClick(event: MouseEvent): void {
    if (this.swallowClick) {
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
    this.setTip(pressed?.tip && this.tipped !== pressed.id ? pressed.id : null);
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

  private onKeyDown(event: KeyboardEvent): void {
    if (event.key === "Escape") this.setTip(null);
    const pressed = this.mirror.placedAt(event.target);
    const next = pressed?.node.element?.steer?.(event.key);
    if (pressed && next) {
      event.preventDefault();
      this.mirror.focus(`${pressed.id.slice(0, pressed.id.lastIndexOf("/"))}/${next}`);
      return;
    }
    const distance = pageKeyDistance(event.key, this.height);
    if (distance === null || event.target instanceof HTMLButtonElement === false) return;
    const focused = this.focused ? this.find(this.focused) : null;
    if (this.scrollBy(focused?.scrollers ?? [...this.scrollers.keys()], distance, true)) event.preventDefault();
  }

  private onFocus(event: FocusEvent): void {
    const placed = this.mirror.placedAt(event.target);
    if (!placed || !(event.target as Element).matches(":focus-visible")) return;
    this.setFocused(placed.id);
    this.reveal(placed.id);
    this.setTip(placed.tip ? placed.id : null);
  }

  private reveal(id: string): void {
    const found = this.find(id);
    if (!found) return;
    let top = found.placed.y + found.shift;
    for (const scrollerId of found.scrollers) {
      const view = this.find(scrollerId)!;
      const scroller = this.scrollers.get(scrollerId)!;
      const viewTop = view.placed.y + view.shift;
      const below = top + found.placed.height + TIP_GAP_PX - (viewTop + view.placed.height);
      const above = top - TIP_GAP_PX - viewTop;
      const move = above < 0 ? above : Math.max(0, below);
      const target = clamp(scroller.offset + move, 0, scrollRoom(scroller.placed));
      top -= target - scroller.offset;
      scroller.target = target;
    }
  }

  private setHovered(placed: UiPlaced | null): void {
    const id = placed?.id ?? null;
    if (id === this.hovered) return;
    this.hovered = id;
    this.surface.style.cursor = placed?.node.element?.press ? "pointer" : "";
    this.setTip(placed?.tip ? placed.id : null);
    this.stale = true;
  }

  private setFocused(id: string | null): void {
    if (id === this.focused) return;
    this.focused = id;
    this.stale = true;
  }

  private setTip(id: string | null): void {
    if (id === this.tipped) return;
    this.tipped = id;
    this.stale = true;
  }
}

const clamp = (value: number, least: number, most: number): number =>
  Math.max(least, Math.min(value, Math.max(least, most)));

const scrollRoom = (placed: UiPlaced): number => Math.max(0, placed.contentHeight - placed.height);

const isRows = (placed: UiPlaced): placed is UiPlacedRows => placed.node.kind === "rows";

const isWithin = (id: string, owner: string): boolean => id === owner || id.startsWith(`${owner}/`);

const isOutside = (x: number, y: number, width: number, height: number, clip: UiClip): boolean =>
  x + width + CULL_MARGIN_PX < clip.left ||
  x - CULL_MARGIN_PX > clip.right ||
  y + height + CULL_MARGIN_PX < clip.top ||
  y - CULL_MARGIN_PX > clip.bottom;

const overlap = (one: UiClip, other: UiClip): UiClip => ({
  left: Math.max(one.left, other.left),
  top: Math.max(one.top, other.top),
  right: Math.min(one.right, other.right),
  bottom: Math.min(one.bottom, other.bottom),
});

const moved = (placed: UiPlaced, x: number, y: number): UiPlaced => ({
  ...placed,
  x: placed.x + x,
  y: placed.y + y,
  children: placed.children.map((child) => moved(child, x, y)),
});

function pinShift(scroller: UiPlaced, offset: number): number {
  const pinned = pinnedIn(scroller);
  if (!pinned) return 0;
  const top = pinned.y - scroller.y - offset;
  return clamp(top, 0, scroller.height - pinned.height) - top;
}

function pageKeyDistance(key: string, page: number): number | null {
  if (key === "PageDown") return page * 0.9;
  if (key === "PageUp") return -page * 0.9;
  if (key === "ArrowDown") return LINE_PX;
  if (key === "ArrowUp") return -LINE_PX;
  if (key === "End") return Infinity;
  return key === "Home" ? -Infinity : null;
}

function collectFonts(node: UiNode, fonts: Set<string>): void {
  if (node.kind === "text") fonts.add(fontOf(node.style));
  if (node.kind === "box") for (const child of node.children) collectFonts(child, fonts);
  if (node.kind === "rows" && node.count > 0) collectFonts(node.rowAt(0), fonts);
  if (node.element?.tip) collectFonts(node.element.tip, fonts);
}

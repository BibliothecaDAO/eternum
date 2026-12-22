import type { UiPlaced } from "./ui-layout";
import type { UiElement } from "./ui-node";

const PLACED_STYLE = {
  position: "absolute",
  margin: "0",
  padding: "0",
  border: "0",
  "background-color": "transparent",
  "list-style": "none",
  outline: "none",
  "pointer-events": "auto",
};
const TEXT_STYLE = { ...PLACED_STYLE, "font-size": "1px", overflow: "clip", "white-space": "nowrap" };
const cssOf = (style: Readonly<Record<string, string>>): string =>
  Object.entries(style)
    .map(([name, value]) => `${name}:${value}`)
    .join(";");
const PLACED_CSS = cssOf(PLACED_STYLE);
const TEXT_CSS = cssOf(TEXT_STYLE);
const PLAIN_TEXT_CSS = cssOf({ ...TEXT_STYLE, "pointer-events": "none" });
const SCROLLER_CSS = cssOf({ ...PLACED_STYLE, overflow: "clip" });
const PINNED_CSS = cssOf({ ...PLACED_STYLE, "z-index": "1" });
const CONTENT_CSS = "position:absolute";
const NO_ATTRIBUTES: Readonly<Record<string, string>> = {};

interface Written {
  css: string;
  text: string;
  attributes: Readonly<Record<string, string>>;
}

interface Frame {
  x: number;
  y: number;
}

export class UiMirror {
  private readonly placedOf = new WeakMap<Element, UiPlaced>();
  private readonly written = new WeakMap<Element, Written>();
  private readonly scrolled = new Map<string, { element: HTMLElement; pinned: HTMLElement | null }>();
  private readonly byId = new Map<string, HTMLElement>();

  constructor(private readonly host: HTMLElement) {
    host.style.opacity = "0";
    host.style.pointerEvents = "none";
  }

  show(root: UiPlaced): void {
    this.scrolled.clear();
    this.byId.clear();
    this.fill(this.host, [root], { x: 0, y: 0 });
  }

  showInside(placed: UiPlaced): void {
    const element = this.byId.get(placed.id);
    if (element) this.fill(element, placed.children, { x: placed.x, y: placed.y });
  }

  scroll(id: string, offset: number, pin: number): void {
    const twin = this.scrolled.get(id);
    if (!twin) return;
    this.shift(twin.element, -offset);
    if (twin.pinned) this.shift(twin.pinned, pin);
  }

  placedAt(target: EventTarget | null): UiPlaced | null {
    for (let element = target instanceof Element ? target : null; element && element !== this.host; ) {
      const placed = this.placedOf.get(element);
      if (placed) return placed;
      element = element.parentElement;
    }
    return null;
  }

  focus(id: string): void {
    this.byId.get(id)?.focus();
  }

  clear(): void {
    this.host.replaceChildren();
  }

  private fill(parent: HTMLElement, placed: readonly UiPlaced[], frame: Frame): void {
    this.writeText(parent, "");
    const wanted = placed.flatMap(twinsOf);
    const kept = new Set(wanted.map(({ id }) => id));
    const standing = new Map<string, HTMLElement>();
    const spare: HTMLElement[] = [];
    for (const child of [...parent.children] as HTMLElement[]) {
      const id = this.placedOf.get(child)?.id;
      if (id !== undefined && kept.has(id)) standing.set(id, child);
      else {
        this.release(child);
        spare.push(child);
      }
    }
    wanted.forEach((twin, index) => {
      const element = twinFor(twin, standing.get(twin.id), spare);
      if (parent.children[index] !== element) parent.insertBefore(element, parent.children[index] ?? null);
      this.write(element, twin, frame);
    });
    while (parent.children.length > wanted.length) parent.lastElementChild!.remove();
  }

  private release(element: HTMLElement): void {
    const id = this.placedOf.get(element)?.id;
    if (id !== undefined && this.byId.get(id) === element) this.byId.delete(id);
    element.remove();
  }

  private write(element: HTMLElement, placed: UiPlaced, frame: Frame): void {
    this.placedOf.set(element, placed);
    this.byId.set(placed.id, element);
    this.writeStyle(
      element,
      `${styleOf(placed)};left:${placed.x - frame.x}px;top:${placed.y - frame.y}px;width:${placed.width}px;height:${placed.height}px`,
    );
    this.writeAttributes(element, attributesOf(element, placed.node.element));
    element.onclick = placed.node.element?.press ? () => placed.node.element?.press?.() : null;
    const inside = { x: placed.x, y: placed.y };
    if (placed.node.kind === "text") {
      return this.writeText(element, placed.node.text);
    }
    if (placed.node.kind === "box" && placed.node.scroll) return this.writeScroller(element, placed, inside);
    this.fill(element, placed.tip ? [...placed.children, placed.tip] : placed.children, inside);
  }

  private writtenOn(element: HTMLElement): Written {
    let written = this.written.get(element);
    if (!written) this.written.set(element, (written = { css: "", text: "", attributes: NO_ATTRIBUTES }));
    return written;
  }

  private shift(element: HTMLElement, distance: number): void {
    element.style.transform = `translateY(${distance}px)`;
    this.writtenOn(element).css = "";
  }

  private writeStyle(element: HTMLElement, css: string): void {
    const written = this.writtenOn(element);
    if (written.css === css) return;
    element.style.cssText = css;
    written.css = css;
  }

  private writeText(element: HTMLElement, text: string): void {
    const written = this.writtenOn(element);
    if (written.text === text) return;
    element.textContent = text;
    written.text = text;
  }

  private writeAttributes(element: HTMLElement, wanted: Readonly<Record<string, string>>): void {
    const written = this.writtenOn(element);
    for (const name in written.attributes) if (!(name in wanted)) element.removeAttribute(name);
    for (const name in wanted) if (written.attributes[name] !== wanted[name]) element.setAttribute(name, wanted[name]!);
    written.attributes = wanted;
  }

  private contentOf(scroller: HTMLElement): HTMLElement {
    const standing = scroller.firstElementChild as HTMLElement | null;
    if (standing && !this.placedOf.has(standing)) return standing;
    const content = document.createElement("div");
    scroller.replaceChildren(content);
    return content;
  }

  private writeScroller(element: HTMLElement, placed: UiPlaced, inside: Frame): void {
    const content = this.contentOf(element);
    this.writeStyle(content, CONTENT_CSS);
    this.scrolled.set(placed.id, { element: content, pinned: null });
    this.fill(content, placed.children, inside);
    const pinned = pinnedIn(placed);
    this.scrolled.get(placed.id)!.pinned = pinned ? (this.byId.get(pinned.id) ?? null) : null;
  }
}

export const pinnedIn = (scroller: UiPlaced): UiPlaced | null => {
  for (const child of scroller.children) {
    if (child.node.kind === "box" && child.node.pinned) return child;
    if (child.node.kind === "box" && child.node.scroll) continue;
    const inner = pinnedIn(child);
    if (inner) return inner;
  }
  return null;
};

function twinsOf(placed: UiPlaced): UiPlaced[] {
  if (placed.node.silent) return [];
  const isTwin =
    placed.node.element || placed.node.kind === "text" || (placed.node.kind === "box" && placed.node.scroll);
  return isTwin ? [placed] : placed.children.flatMap(twinsOf);
}

const tagOf = ({ node }: UiPlaced): string => node.element?.tag ?? (node.kind === "text" ? "span" : "div");

const styleOf = ({ node }: UiPlaced): string => {
  if (node.kind === "text") return node.element ? TEXT_CSS : PLAIN_TEXT_CSS;
  if (node.kind === "box" && node.pinned) return PINNED_CSS;
  return node.kind === "box" && node.scroll ? SCROLLER_CSS : PLACED_CSS;
};

function twinFor(twin: UiPlaced, standing: HTMLElement | undefined, spare: HTMLElement[]): HTMLElement {
  const tag = tagOf(twin);
  if (standing?.localName === tag) return standing;
  const free = spare.findIndex((element) => element.localName === tag);
  return free < 0 ? document.createElement(tag) : spare.splice(free, 1)[0]!;
}

function attributesOf(element: HTMLElement, described: UiElement | undefined): Readonly<Record<string, string>> {
  const wanted: Record<string, string> = { ...described?.attributes };
  if (described?.label !== undefined) wanted["aria-label"] = described.label;
  if (element.localName === "button") wanted.type = "button";
  return wanted;
}

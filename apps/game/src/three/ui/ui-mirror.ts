import { isCoarsePointer } from "@/utils/pointer";

import { overTheirFrame } from "./ui-frame";
import { slidesAcross, type UiPlaced } from "./ui-layout";
import { column, type UiElement, type UiInput, type UiMove, type UiNode, type UiSlider } from "./ui-node";
import { tileOutline } from "./ui-tile-pen";
import { ELLIPSIS, everyWordIsWhole, fontOf } from "./ui-type";

const PLACED_STYLE = {
  position: "absolute",
  margin: "0",
  padding: "0",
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
const LET_THROUGH_CSS = cssOf({ ...PLACED_STYLE, "pointer-events": "none" });
const TEXT_CSS = cssOf(TEXT_STYLE);
const PLAIN_TEXT_CSS = cssOf({ ...TEXT_STYLE, "pointer-events": "none" });
const SCROLLER_CSS = cssOf({ ...PLACED_STYLE, overflow: "clip" });
const CLIPPED_CSS = cssOf({ ...PLACED_STYLE, overflow: "clip", "pointer-events": "none" });
const PINNED_CSS = cssOf({ ...PLACED_STYLE, "z-index": "1" });
const SLIDER_CSS = cssOf({ ...PLACED_STYLE, cursor: "pointer" });
const CONTENT_CSS = "position:absolute";
const HIDDEN_CSS = cssOf({ display: "none" });
const UNTOUCHED = { "pointer-events": "none" };
const movedCssOf = ({ x, y, scale }: UiMove): string =>
  cssOf({
    position: "absolute",
    "transform-origin": "0 0",
    transform: `translate(${x}px,${y}px) scale(${scale})`,
  });
const NO_ATTRIBUTES: Readonly<Record<string, string>> = {};

export interface UiTyped {
  text: string;
  from: number;
  to: number;
  scrolled: number;
}

interface Written {
  css: string;
  text: string;
  attributes: Readonly<Record<string, string>>;
}

interface Frame {
  x: number;
  y: number;
  untouched?: boolean;
}

export class UiMirror {
  private readonly byFinger = isCoarsePointer();
  private readonly placedOf = new WeakMap<Element, UiPlaced>();
  private readonly written = new WeakMap<Element, Written>();
  private readonly scrolled = new Map<string, { element: HTMLElement; axis: "X" | "Y"; pinned: HTMLElement | null }>();
  private readonly moving = new Map<string, HTMLElement>();
  private readonly byId = new Map<string, HTMLElement>();

  private composing: EventTarget | null = null;

  constructor(
    readonly host: HTMLElement,
    private readonly press: (placed: UiPlaced) => void,
  ) {
    host.style.opacity = "0";
    host.style.pointerEvents = "none";
  }

  show(root: UiPlaced): void {
    this.scrolled.clear();
    this.moving.clear();
    this.byId.clear();
    this.fill(this.host, [root], { x: 0, y: 0 });
    this.markOver(overTheirFrame(root));
  }

  private markOver(over: readonly string[]): void {
    if (over.length === 0) delete this.host.dataset.overFrame;
    else this.host.dataset.overFrame = over.join(" | ");
  }

  showInside(placed: UiPlaced): void {
    const element = this.byId.get(placed.id);
    if (element) this.fill(element, placed.children, { x: placed.x, y: placed.y });
  }

  scroll(id: string, offset: number, pin: number): void {
    const twin = this.scrolled.get(id);
    if (!twin) return;
    this.shift(twin.element, twin.axis, -offset);
    if (twin.pinned) this.shift(twin.pinned, twin.axis, pin);
  }

  move(id: string, to: UiMove | null): void {
    const content = this.moving.get(id);
    if (content) this.writeStyle(content, to ? movedCssOf(to) : HIDDEN_CSS);
  }

  placedAt(target: EventTarget | null, wanted: (placed: UiPlaced) => boolean = () => true): UiPlaced | null {
    for (let element = target instanceof Element ? target : null; element && element !== this.host; ) {
      const placed = this.placedOf.get(element);
      if (placed && wanted(placed)) return placed;
      element = element.parentElement;
    }
    return null;
  }

  elementOf(id: string): HTMLElement | null {
    return this.byId.get(id) ?? null;
  }

  typedIn(id: string): UiTyped | null {
    const element = this.byId.get(id);
    if (!(element instanceof HTMLInputElement)) return null;
    const { value: text, selectionStart, selectionEnd, scrollLeft: scrolled } = element;
    return { text, from: selectionStart ?? text.length, to: selectionEnd ?? text.length, scrolled };
  }

  compose(target: EventTarget | null): void {
    this.composing = target;
  }

  syncTyped(id: string): void {
    const element = this.byId.get(id);
    const node = element && this.placedOf.get(element)?.node;
    if (!(element instanceof HTMLInputElement)) return;
    if (node?.kind === "input") this.writeTyped(element, node);
    if (node?.kind === "slider") writeSlid(element, node);
  }

  focus(id: string): void {
    this.byId.get(id)?.focus();
  }

  clear(): void {
    this.host.replaceChildren();
  }

  private fill(parent: HTMLElement, placed: readonly UiPlaced[], frame: Frame): void {
    this.writeText(parent, "");
    const wanted = placed.flatMap((each) => twinsOf(each, frame.untouched));
    const kept = new Set(wanted.map(({ twin }) => twin.id));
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
    wanted.forEach(({ twin, untouched }, index) => {
      const element = twinFor(twin, standing.get(twin.id), spare);
      if (parent.children[index] !== element) parent.insertBefore(element, parent.children[index] ?? null);
      this.write(element, twin, { ...frame, untouched });
    });
    while (parent.children.length > wanted.length) parent.lastElementChild!.remove();
  }

  private release(element: HTMLElement): void {
    const id = this.placedOf.get(element)?.id;
    if (id !== undefined && this.byId.get(id) === element) this.byId.delete(id);
    element.remove();
  }

  private pressedIn(placed: UiPlaced): UiPlaced {
    const { node, x, y, width, height } = placed;
    const least = node.kind === "box" && this.byFinger ? (node.leastPress ?? 0) : 0;
    if (width >= least && height >= least) return placed;
    const across = Math.max(0, least - width);
    const down = Math.max(0, least - height);
    return { ...placed, x: x - across / 2, y: y - down / 2, width: width + across, height: height + down };
  }

  private write(element: HTMLElement, placed: UiPlaced, frame: Frame): void {
    const area = this.pressedIn(placed);
    this.placedOf.set(element, placed);
    this.byId.set(placed.id, element);
    this.writeStyle(
      element,
      `${styleOf(placed, this.byFinger)};${borderOff(element)}left:${area.x - frame.x}px;top:${area.y - frame.y}px;width:${area.width}px;height:${area.height}px;${pressAreaOf(area)}${cssOf(frame.untouched ? UNTOUCHED : {})}`,
    );
    this.writeAttributes(element, attributesOf(element, placed));
    element.onclick = clickOf(placed.node.element, () => this.press(placed));
    if (placed.node.kind === "input") return this.writeTyped(element as HTMLInputElement, placed.node);
    if (placed.node.kind === "slider") return writeSlid(element as HTMLInputElement, placed.node);
    const inside = { x: area.x, y: area.y, untouched: isUntouched(placed, frame.untouched) };
    if (placed.node.kind === "text") {
      return this.writeText(element, placed.node.text);
    }
    if (placed.node.kind === "box" && placed.node.scroll) return this.writeScroller(element, placed, inside);
    if (placed.node.kind === "box" && placed.node.view) return this.writeMoving(element, placed, inside);
    this.fill(element, placed.tip ? [...placed.children, onlySaid(placed, placed.tip)] : placed.children, inside);
  }

  private writeTyped(element: HTMLInputElement, { value, holds }: UiInput): void {
    if (element === this.composing || element.value === value) return;
    const isFocused = document.activeElement === element;
    if (isFocused && holds?.(element.value)) return;
    const afterCaret = element.value.length - (element.selectionEnd ?? element.value.length);
    element.value = value;
    const caret = Math.max(0, value.length - afterCaret);
    if (isFocused) element.setSelectionRange(caret, caret);
  }

  private writtenOn(element: HTMLElement): Written {
    let written = this.written.get(element);
    if (!written) this.written.set(element, (written = { css: "", text: "", attributes: NO_ATTRIBUTES }));
    return written;
  }

  private shift(element: HTMLElement, axis: "X" | "Y", distance: number): void {
    element.style.transform = `translate${axis}(${distance}px)`;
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

  private writeMoving(element: HTMLElement, placed: UiPlaced, inside: Frame): void {
    const content = this.contentOf(element);
    this.moving.set(placed.id, content);
    this.fill(content, placed.children, inside);
  }

  private writeScroller(element: HTMLElement, placed: UiPlaced, inside: Frame): void {
    const content = this.contentOf(element);
    this.writeStyle(content, CONTENT_CSS);
    this.scrolled.set(placed.id, { element: content, axis: slidesAcross(placed) ? "X" : "Y", pinned: null });
    this.fill(content, placed.children, inside);
    const pinned = pinnedIn(placed);
    this.scrolled.get(placed.id)!.pinned = pinned ? (this.byId.get(pinned.id) ?? null) : null;
  }
}

const ONLY_SAID = column([], { clipped: true, untouched: true });

const onlySaid = ({ x, y }: UiPlaced, tip: UiPlaced): UiPlaced => ({
  ...tip,
  id: `${tip.id}/said`,
  node: ONLY_SAID,
  x,
  y,
  width: 1,
  height: 1,
  children: [tip],
});

const isUntouched = ({ node }: UiPlaced, around = false): boolean =>
  around || (node.kind === "box" && node.untouched === true);

export const pinnedIn = (scroller: UiPlaced): UiPlaced | null => {
  for (const child of scroller.children) {
    if (child.node.kind === "box" && child.node.pinned) return child;
    if (child.node.kind === "box" && child.node.scroll) continue;
    const inner = pinnedIn(child);
    if (inner) return inner;
  }
  return null;
};

const isTwin = ({ node }: UiPlaced): boolean =>
  node.element !== undefined ||
  node.kind === "text" ||
  node.kind === "input" ||
  node.kind === "slider" ||
  (node.kind === "box" && (node.scroll !== undefined || node.clipped === true));

const answersPointer = ({ tag, press, href, tip, layer, drag, dragDown, wheel }: UiElement): boolean =>
  tag === "button" ||
  tag === "a" ||
  [press, href, tip, layer, drag, dragDown, wheel].some((answer) => answer !== undefined);

const isDrawn = ({ node, children }: UiPlaced): boolean =>
  node.kind !== "box" ||
  node.paint !== undefined ||
  node.hover !== undefined ||
  children.some((child) => !isUntouched(child) && (!isTwin(child) || child.node.kind === "text") && isDrawn(child));

const takesPointer = (placed: UiPlaced): boolean =>
  isDrawn(placed) || (placed.node.element !== undefined && answersPointer(placed.node.element));

interface Twin {
  twin: UiPlaced;
  untouched: boolean;
}

function twinsOf(placed: UiPlaced, untouched = false): Twin[] {
  if (placed.node.silent) return [];
  const itself = [{ twin: placed, untouched }];
  if (isTwin(placed)) return itself;
  const within = isUntouched(placed, untouched);
  const inside = placed.children.flatMap((child) => twinsOf(child, within));
  return placed.node.kind === "box" && placed.node.view && inside.length > 0 ? itself : inside;
}

function clickOf(described: UiElement | undefined, press: () => void): ((event: MouseEvent) => void) | null {
  if (described?.press)
    return (event) => {
      if (isOnInnerControl(event)) return;
      pressed(event, described, press);
    };
  if (described?.layer?.modal)
    return (event) => {
      if (event.target === event.currentTarget) described.layer?.close?.();
    };
  return null;
}

const borderOff = ({ localName }: Element): string =>
  localName === "button" || localName === "input" ? "border:0;" : "";

const plainTagOf = (kind: UiNode["kind"]): string => {
  if (kind === "input" || kind === "slider") return "input";
  return kind === "text" ? "span" : "div";
};

const tagOf = ({ node }: UiPlaced): string => node.element?.tag ?? plainTagOf(node.kind);

const pressAreaOf = ({ node, width, height }: UiPlaced): string => {
  if (node.kind !== "box" || !node.paint?.rendered) return "";
  const corners = tileOutline({ width, height }, 0, node.paint.rendered.tile);
  return `clip-path:polygon(${corners.map(([x, y]) => `${x}px ${y}px`).join(",")});`;
};

const styleOf = (placed: UiPlaced, byFinger: boolean): string => {
  const { node } = placed;
  if (node.kind === "input") return inputCssOf(node, byFinger);
  if (node.kind === "slider") return SLIDER_CSS;
  if (node.kind === "text") return node.element ? TEXT_CSS : PLAIN_TEXT_CSS;
  if (node.kind === "box" && node.pinned) return PINNED_CSS;
  if (node.kind === "box" && node.scroll) return SCROLLER_CSS;
  if (node.kind === "box" && node.clipped) return node.element ? SCROLLER_CSS : CLIPPED_CSS;
  return takesPointer(placed) ? PLACED_CSS : LET_THROUGH_CSS;
};

const rangeAttributes = ({ min, max, step, disabled }: UiSlider): Readonly<Record<string, string>> => ({
  type: "range",
  min: String(min),
  max: String(max),
  step: String(step),
  ...(disabled && { disabled: "" }),
});

function writeSlid(element: HTMLInputElement, { value }: UiSlider): void {
  if (element.valueAsNumber !== value) element.value = String(value);
}

const inputCssOf = ({ style, pad = [0, 0, 0, 0], align = "start" }: UiInput, byFinger: boolean): string =>
  cssOf({
    ...PLACED_STYLE,
    "box-sizing": "border-box",
    padding: `0 ${pad[1]}px 0 ${pad[3]}px`,
    font: fontOf(byFinger ? { ...style, leastLetter: Math.max(16, style.leastLetter ?? 0) } : style),
    "letter-spacing": `${style.spacing ?? 0}px`,
    "text-align": align,
    "user-select": "text",
  });

function twinFor(twin: UiPlaced, standing: HTMLElement | undefined, spare: HTMLElement[]): HTMLElement {
  const tag = tagOf(twin);
  if (standing?.localName === tag) return standing;
  const free = spare.findIndex((element) => element.localName === tag);
  return free < 0 ? document.createElement(tag) : spare.splice(free, 1)[0]!;
}

const isOwnPath = (href: string): boolean => href.startsWith("/");

const linkAttributes = (href: string): Readonly<Record<string, string>> => ({
  href,
  draggable: "false",
  ...(!isOwnPath(href) && { target: "_blank", rel: "noopener noreferrer" }),
});

const opensElsewhere = ({ ctrlKey, metaKey, shiftKey, altKey }: MouseEvent): boolean =>
  ctrlKey || metaKey || shiftKey || altKey;

const isOnInnerControl = ({ target, currentTarget }: MouseEvent): boolean => {
  const around = currentTarget as Element;
  const control = (target as Element).closest("button, a");
  return control !== null && control !== around && around.contains(control);
};

function pressed(event: MouseEvent, { href }: UiElement, press: () => void): void {
  if (href !== undefined && opensElsewhere(event)) return;
  if (href !== undefined) event.preventDefault();
  press();
}

const isCut = ({ node, lines }: UiPlaced): boolean => {
  if (node.kind !== "text" || node.writtenByPlayer || node.color[3] === 0) return false;
  const endsShort = !node.text.endsWith(ELLIPSIS) && lines.at(-1)?.endsWith(ELLIPSIS) === true;
  return endsShort || !everyWordIsWhole(node.text, lines);
};

function attributesOf(element: HTMLElement, placed: UiPlaced): Readonly<Record<string, string>> {
  const { node } = placed;
  const described = node.element;
  const wanted: Record<string, string> = { ...described?.attributes };
  if (described?.label !== undefined) wanted["aria-label"] = described.label;
  if (described?.layer?.modal) wanted["data-kit-modal"] = "";
  if (isCut(placed)) wanted["data-cut-words"] = "";
  if (element.localName === "button") wanted.type = "button";
  if (node.kind === "input") wanted.type = "text";
  if (node.kind === "slider") Object.assign(wanted, rangeAttributes(node));
  if (described?.href !== undefined) Object.assign(wanted, linkAttributes(described.href));
  return wanted;
}

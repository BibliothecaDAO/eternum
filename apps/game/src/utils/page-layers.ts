type Close = () => void;
type CloseOf = () => Close | undefined;

export const DRAG_DOWN_CLOSES_PX = 64;

export const isInLayerOpenedFrom = (target: EventTarget | null, from: ParentNode): boolean => {
  const opened = new Set(
    [...from.querySelectorAll("[aria-controls]")].map((control) => control.getAttribute("aria-controls")),
  );
  for (let node = target instanceof Element ? target : null; node !== null; node = node.parentElement) {
    if (node.id && opened.has(node.id)) return true;
  }
  return false;
};

const hasLayerOpen = (target: EventTarget | null) =>
  target instanceof Element && target.getAttribute("aria-expanded") === "true" && target.hasAttribute("aria-controls");

const escapeClosers: Close[] = [];

const onEscapeKey = (event: KeyboardEvent) => {
  if (event.key !== "Escape" || isInLayerOpenedFrom(event.target, document) || hasLayerOpen(event.target)) return;
  event.preventDefault();
  escapeClosers.at(-1)?.();
};

function closeOnEscape(closeOf: CloseOf): Close {
  const entry = () => closeOf()?.();
  if (escapeClosers.length === 0) window.addEventListener("keydown", onEscapeKey, true);
  escapeClosers.push(entry);
  return () => {
    const index = escapeClosers.lastIndexOf(entry);
    if (index !== -1) escapeClosers.splice(index, 1);
    if (escapeClosers.length === 0) window.removeEventListener("keydown", onEscapeKey, true);
  };
}

type SheetHistoryState = { kitSheets?: string[] } | null;

const openSheets = (): string[] => (window.history.state as SheetHistoryState)?.kitSheets ?? [];
const standing = new Set<string>();
const steppingBack = new Set<string>();

const stepBackOffClosedSheets = () => {
  const top = openSheets().at(-1);
  if (steppingBack.size > 0 || top === undefined || standing.has(top)) return;
  steppingBack.add(top);
  window.addEventListener(
    "popstate",
    () => {
      steppingBack.delete(top);
      setTimeout(stepBackOffClosedSheets);
    },
    { once: true },
  );
  window.history.back();
};

const topSheetLeft = () => {
  const top = openSheets().at(-1);
  return top !== undefined && !standing.has(top) && !steppingBack.has(top);
};

const onceNoStepBackIsUnderWay = (run: () => void) => {
  if (steppingBack.size === 0) run();
  else window.addEventListener("popstate", () => setTimeout(() => onceNoStepBackIsUnderWay(run)), { once: true });
};

export const noteOnThisStep = (name: string, value: number): void =>
  window.history.replaceState({ ...window.history.state, [name]: value }, "");

export const noteOfThisStep = (name: string): unknown =>
  (window.history.state as Record<string, unknown> | null)?.[name];

export const pushPage = (href: string, pushed: () => void) =>
  onceNoStepBackIsUnderWay(() => {
    if (topSheetLeft()) window.history.replaceState({}, "", href);
    else window.history.pushState({}, "", href);
    pushed();
  });

export function closeOnSystemBack(id: string, closeOf: CloseOf): Close {
  standing.add(id);
  let entered = false;
  const enter = () => {
    if (!standing.has(id)) return;
    entered = true;
    if (openSheets().includes(id)) return;
    const state = (window.history.state ?? {}) as Record<string, unknown>;
    if (topSheetLeft()) window.history.replaceState({ ...state, kitSheets: [...openSheets().slice(0, -1), id] }, "");
    else window.history.pushState({ ...state, kitSheets: [...openSheets(), id] }, "");
  };
  const onPop = () => {
    if (!entered || openSheets().includes(id)) return;
    const close = closeOf();
    if (close) close();
    else enter();
  };
  window.addEventListener("popstate", onPop);
  onceNoStepBackIsUnderWay(enter);
  return () => {
    standing.delete(id);
    window.removeEventListener("popstate", onPop);
    setTimeout(stepBackOffClosedSheets);
  };
}

const inTurn =
  (...steps: Close[]): Close =>
  () =>
    steps.forEach((step) => step());

export const openSheetLayer = (id: string, closeOf: CloseOf): Close =>
  inTurn(closeOnSystemBack(id, closeOf), closeOnEscape(closeOf));

export const openModalLayer = (layer: HTMLElement, id: string, closeOf: CloseOf): Close =>
  inTurn(openSheetLayer(id, closeOf), holdInertOutside(layer), holdFocus(layer));

const modalLayers = new Set<HTMLElement>();
let restoreOutside = () => {};

export const refreshInertOutside = (): HTMLElement | undefined => {
  restoreOutside();
  const active = [...modalLayers]
    .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
    .at(-1);
  const made: Element[] = [];
  for (let node = active; node?.parentElement && node !== document.body; node = node.parentElement) {
    for (const sibling of node.parentElement.children) {
      if (sibling === node || sibling.hasAttribute("inert")) continue;
      sibling.setAttribute("inert", "");
      made.push(sibling);
    }
  }
  restoreOutside = () => made.forEach((element) => element.removeAttribute("inert"));
  return active;
};

function holdInertOutside(layer: HTMLElement): Close {
  modalLayers.add(layer);
  refreshInertOutside();
  return () => {
    modalLayers.delete(layer);
    const active = refreshInertOutside();
    if (active) focusDialog(active);
  };
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const dialogIn = (layer: HTMLElement): HTMLElement => layer.querySelector<HTMLElement>('[role="dialog"]') ?? layer;

function focusDialog(layer: HTMLElement): void {
  if (layer.contains(document.activeElement)) return;
  const dialog = dialogIn(layer);
  if (!dialog.hasAttribute("tabindex")) dialog.setAttribute("tabindex", "-1");
  dialog.focus({ preventScroll: true });
}

function holdFocus(layer: HTMLElement): Close {
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const dialog = dialogIn(layer);
  if (!layer.closest("[inert]")) focusDialog(layer);
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Tab" || layer.closest("[inert]")) return;
    const controls = [...layer.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const active = document.activeElement;
    const first = controls[0];
    const last = controls.at(-1);
    if (!first || !last) return event.preventDefault();
    const inside = active instanceof HTMLElement && layer.contains(active);
    const wrapsBack = event.shiftKey && (!inside || active === first || active === dialog);
    const wrapsOn = !event.shiftKey && (!inside || active === last);
    if (!wrapsBack && !wrapsOn) return;
    event.preventDefault();
    (wrapsBack ? last : first).focus();
  };
  document.addEventListener("keydown", onKey, true);
  return () => {
    document.removeEventListener("keydown", onKey, true);
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  };
}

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
  if (isInExternalModal(event.target)) return;
  event.preventDefault();
  escapeClosers.at(-1)?.();
};

export function closeOnEscape(closeOf: CloseOf, layer: "above" | "beneath" = "above"): Close {
  const entry = () => closeOf()?.();
  if (escapeClosers.length === 0) window.addEventListener("keydown", onEscapeKey, true);
  if (layer === "above") escapeClosers.push(entry);
  else escapeClosers.unshift(entry);
  return () => {
    const index = escapeClosers.lastIndexOf(entry);
    if (index !== -1) escapeClosers.splice(index, 1);
    if (escapeClosers.length === 0) window.removeEventListener("keydown", onEscapeKey, true);
  };
}

export const leavePageOnEscape = (leave: Close): Close => closeOnEscape(() => leave, "beneath");

type SheetHistoryState = { kitSheets?: string[] } | null;

const openSheets = (): string[] => (window.history.state as SheetHistoryState)?.kitSheets ?? [];
const standing = new Set<string>();
let steppingBack: { sheet?: string } | null = null;

let ground: string | null = null;
let openAboveGround: string[] | null = null;

const holdOnEntry = (sheets: string[]) =>
  window.history.replaceState({ ...(window.history.state as SheetHistoryState), kitSheets: sheets }, "");

const closedSheetToStepOff = () => {
  const [lowest, top] = [openSheets()[0], openSheets().at(-1)];
  return [lowest === ground ? lowest : undefined, top].find((id) => id !== undefined && !standing.has(id));
};

export const stepBackOffClosedSheets = () => {
  const left = closedSheetToStepOff();
  if (steppingBack || left === undefined) return;
  if (left === ground) openAboveGround = openSheets().filter((id) => id !== left);
  stepBack(left);
};

export function stepBack(sheet?: string): void {
  if (steppingBack) return;
  steppingBack = { sheet };
  window.addEventListener(
    "popstate",
    () => {
      steppingBack = null;
      setTimeout(stepBackOffClosedSheets);
    },
    { once: true },
  );
  window.history.back();
}

const topSheetLeft = () => {
  const top = openSheets().at(-1);
  return top !== undefined && !standing.has(top) && steppingBack?.sheet !== top;
};

const onceNoStepBackIsUnderWay = (run: () => void) => {
  if (!steppingBack) run();
  else window.addEventListener("popstate", () => setTimeout(() => onceNoStepBackIsUnderWay(run)), { once: true });
};

export const onceOffClosedSheets = (run: () => void): void => {
  stepBackOffClosedSheets();
  if (!steppingBack) run();
  else onceNoStepBackIsUnderWay(() => onceOffClosedSheets(run));
};

export const noteOnThisStep = (name: string, value: number): void =>
  window.history.replaceState({ ...window.history.state, [name]: value }, "");

export const noteOfThisStep = (name: string): unknown =>
  (window.history.state as Record<string, unknown> | null)?.[name];

let heldPage: { address: string; isOnPage: () => boolean } | null = null;

export const changeAddress = (href: string, changed: () => void = () => {}) =>
  onceNoStepBackIsUnderWay(() => {
    window.history.replaceState(window.history.state, "", href);
    if (heldPage) heldPage.address = window.location.href;
    changed();
  });

type EntryState = SheetHistoryState & { pageBehind?: boolean; waitsForEnter?: boolean };

const heldOnEntry = () => {
  const { pageBehind, kitSheets, waitsForEnter } = (window.history.state ?? {}) as EntryState;
  return {
    ...(pageBehind && { pageBehind }),
    ...(kitSheets && { kitSheets }),
    ...(waitsForEnter && { waitsForEnter }),
  };
};

export const noteEntryWaitsForEnter = (waitsForEnter: boolean): void =>
  window.history.replaceState({ ...window.history.state, waitsForEnter }, "");

export const isEntryWaitingForEnter = (): boolean => heldOnEntry().waitsForEnter === true;

export const keepEntryThrough = (replace: () => void) => {
  const held = heldOnEntry();
  replace();
  window.history.replaceState({ ...window.history.state, ...held }, "");
};

const putPageBehind = (behind: string) => {
  const { state } = window.history;
  const { href } = window.location;
  window.history.replaceState({}, "", behind);
  window.history.pushState({ ...state, pageBehind: true }, "", href);
};

export function holdPage(input: { behind: string; isOnPage: () => boolean }): Close {
  const page = { address: window.location.href, isOnPage: input.isOnPage };
  heldPage = page;
  if (!heldOnEntry().pageBehind)
    onceOffClosedSheets(() => {
      if (heldPage === page && page.isOnPage()) putPageBehind(input.behind);
    });
  return () => {
    if (heldPage === page) heldPage = null;
  };
}

const closeWindowsBeforeGround = () => {
  const landed = openSheets();
  if (ground === null || !standing.has(ground) || landed.length === 0 || landed.includes(ground)) return;
  holdOnEntry([ground, ...landed.slice(0, -1)]);
};

const settleEntryBeforeAnyoneReadsIt = () => {
  if (openAboveGround) holdOnEntry(openAboveGround);
  openAboveGround = null;
  if (heldPage?.isOnPage()) window.history.replaceState(window.history.state, "", heldPage.address);
  closeWindowsBeforeGround();
};
globalThis.window?.addEventListener("popstate", settleEntryBeforeAnyoneReadsIt);

export function closeGroundOnSystemBack(id: string, closeOf: CloseOf): Close {
  ground = id;
  return closeOnSystemBack(id, closeOf);
}

export function closeOnSystemBack(id: string, closeOf: CloseOf): Close {
  standing.add(id);
  let entered = false;
  const enter = () => {
    if (!standing.has(id)) return;
    entered = true;
    if (openSheets().includes(id)) return;
    if (!topSheetLeft()) window.history.pushState(window.history.state, "");
    else holdOnEntry(openSheets().slice(0, -1));
    holdOnEntry(id === ground ? [id, ...openSheets()] : [...openSheets(), id]);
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

export const openSheetLayer = (id: string, closeOf: CloseOf, backOf = closeOf): Close =>
  inTurn(closeOnSystemBack(id, backOf), closeOnEscape(closeOf));

export const openModalLayer = (layer: HTMLElement, id: string, closeOf: CloseOf, backOf = closeOf): Close =>
  inTurn(openSheetLayer(id, closeOf, backOf), holdInertOutside(layer), holdFocus(layer));

const modalLayers = new Set<HTMLElement>();

export const isInExternalModal = (target: EventTarget | null): boolean => {
  const dialog = target instanceof Element ? target.closest('[aria-modal="true"]') : null;
  return dialog !== null && ![...modalLayers].some((layer) => layer.contains(dialog));
};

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

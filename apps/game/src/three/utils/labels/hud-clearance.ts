/**
 * The HUD's side columns mark themselves with this attribute. The map runs on under them, so a world label anchored on
 * the open map but reaching under a column would be cut by it; it shifts sideways to clear the column instead. A label
 * anchored under a column stays put: its object is hidden there too.
 */
const HUD_COLUMN_ATTRIBUTE = "data-hud-column";

/** Spread on a HUD side column's element to mark it. */
export const HUD_COLUMN_MARK = { [HUD_COLUMN_ATTRIBUTE]: "" };

/** The HUD's foot (the order bubbles between the columns) marks itself with this attribute; labels pass under it. */
const HUD_FOOT_ATTRIBUTE = "data-hud-foot";

/** Spread on the HUD's foot element to mark it. */
export const HUD_FOOT_MARK = { [HUD_FOOT_ATTRIBUTE]: "" };

/** A phone's top band (the strip and Next up) marks itself with this attribute: the open map starts under it. */
const HUD_TOP_ATTRIBUTE = "data-hud-top";

/** Spread on the HUD's top band to mark it. */
export const HUD_TOP_MARK = { [HUD_TOP_ATTRIBUTE]: "" };

/** A rectangle on screen, in CSS pixels. */
export interface ScreenArea {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** An open sheet (the HUD kit's HudSheet and the app kit's Sheet) marks itself with this attribute. */
const SHEET_ATTRIBUTE = "data-kit-sheet";

const HUD_HUNG_ATTRIBUTE = "data-hud-hung";

export const HUD_HUNG_MARK = { [HUD_HUNG_ATTRIBUTE]: "" };

/**
 * The map's open area on screen, where what the HUD sends the camera to stays in sight: between the side columns, below
 * their tops and a phone's top band, and above the foot (the order bubbles; a phone's action row, dock and place bar,
 * and a sheet standing on it across the screen's middle, as a phone's does). The whole viewport where the HUD marks
 * nothing.
 */
export function openMapArea(viewport: { width: number; height: number }, root: ParentNode = document): ScreenArea {
  const middle = viewport.width / 2;
  const columns = [...root.querySelectorAll(`[${HUD_COLUMN_ATTRIBUTE}]`)].map((column) =>
    column.getBoundingClientRect(),
  );
  const sheets = [...root.querySelectorAll(`[${SHEET_ATTRIBUTE}]`)]
    .filter((sheet) => !sheet.closest(`[${HUD_TOP_ATTRIBUTE}], [${HUD_HUNG_ATTRIBUTE}]`))
    .map((sheet) => sheet.getBoundingClientRect())
    .filter((sheet) => sheet.height > 0 && sheet.left < middle && sheet.right > middle);
  const feet = [
    ...[...root.querySelectorAll(`[${HUD_FOOT_ATTRIBUTE}]`)].map((foot) => foot.getBoundingClientRect()),
    ...sheets,
  ];
  const tops = [...root.querySelectorAll(`[${HUD_TOP_ATTRIBUTE}]`)].map((top) => top.getBoundingClientRect().bottom);
  const columnsTop = columns.length > 0 ? Math.max(0, Math.min(...columns.map((column) => column.top))) : 0;
  const top = Math.max(columnsTop, ...tops);
  return {
    left: Math.max(0, ...columns.filter((column) => column.right <= middle).map((column) => column.right)),
    right: Math.min(viewport.width, ...columns.filter((column) => column.left >= middle).map((column) => column.left)),
    top,
    bottom: Math.max(top, Math.min(viewport.height, ...feet.map((foot) => foot.top))),
  };
}

const LABEL_GAP = 8;

export const heightClearOfTop = ({ top, bottom }: ScreenArea, reach: number): number =>
  Math.max((top + bottom) / 2, Math.min(top + LABEL_GAP + reach, bottom));

export const followOpenMapArea = (follow: (area: ScreenArea) => void): (() => void) => {
  const read = () => follow(openMapArea({ width: window.innerWidth, height: window.innerHeight }));
  const observer = new ResizeObserver(read);
  const edges = [HUD_COLUMN_ATTRIBUTE, HUD_FOOT_ATTRIBUTE, HUD_TOP_ATTRIBUTE, SHEET_ATTRIBUTE];
  for (const edge of document.querySelectorAll(edges.map((name) => `[${name}]`).join())) observer.observe(edge);
  window.addEventListener("resize", read);
  read();
  return () => {
    observer.disconnect();
    window.removeEventListener("resize", read);
  };
};

const roomFollowers = new Set<() => void>();

export const followHudRoom = (changed: () => void): (() => void) => {
  roomFollowers.add(changed);
  return () => roomFollowers.delete(changed);
};

export const tellHudRoomChanged = (): void => roomFollowers.forEach((changed) => changed());

export const hudRectsLabelsClear = (root: ParentNode = document): DOMRect[] =>
  [...root.querySelectorAll(`[${HUD_COLUMN_ATTRIBUTE}], [${HUD_HUNG_ATTRIBUTE}]`)].map((part) =>
    part.getBoundingClientRect(),
  );

const COVERED = "data-hud-covered";

export const markHudCovered = (surface: HTMLElement, covered: boolean): void => {
  if (surface.hasAttribute(COVERED) === covered) return;
  surface.toggleAttribute(COVERED, covered);
  tellHudRoomChanged();
};

const NOTICE = "data-hud-notice";
export const HUD_NOTICE_MARK = { [NOTICE]: "" };

const visibleRects = (selector: string) =>
  [...document.querySelectorAll(selector)]
    .map((part) => part.getBoundingClientRect())
    .filter((rect) => rect.width && rect.height);

export const teachesBuild = (root: ParentNode = document) =>
  !!root.querySelector('[data-tutorial-dock="barracks"][data-tutorial-status="showing"]');

export const signObstacles = (page: { width: number; height: number }) => {
  if (document.querySelector(`[${COVERED}]`)) return null;
  const notices = visibleRects(`[${NOTICE}]`);
  const controls = visibleRects(
    `[data-hud-part], [${HUD_TOP_ATTRIBUTE}], [${HUD_FOOT_ATTRIBUTE}], [${HUD_HUNG_ATTRIBUTE}], [${SHEET_ATTRIBUTE}], [role="dialog"]`,
  );
  return {
    lesson: teachesBuild(),
    room: { width: page.width, ...openMapArea(page) },
    notices,
    controls: [...controls, ...notices],
  };
};

const TOP_BAND_GAP = 4;

export const hudBandFoot = (root: ParentNode = document): number => {
  const feet = [...root.querySelectorAll(`[${HUD_TOP_ATTRIBUTE}]`)].map((band) => band.getBoundingClientRect().bottom);
  return feet.length > 0 ? Math.max(...feet) + TOP_BAND_GAP : 0;
};

export const hudColumnPartRects = (root: ParentNode = document): DOMRect[] =>
  [...root.querySelectorAll(`[${HUD_COLUMN_ATTRIBUTE}] > *`)]
    .map((part) => part.getBoundingClientRect())
    .filter(({ width, height }) => width > 0 && height > 0);

export const PAGE_INSET = 8;

const isWithin = (value: number, from: number, to: number): boolean => value >= from && value <= to;

const heldOnPage = (centre: number, halfWidth: number, pageWidth: number): number => {
  if (centre + halfWidth <= 0 || centre - halfWidth >= pageWidth) return centre;
  const least = Math.min(pageWidth / 2, halfWidth + PAGE_INSET);
  return Math.min(Math.max(centre, least), pageWidth - least);
};

export const centreBesideHud = (
  anchor: { x: number; y: number },
  width: number,
  pageWidth: number,
  columns: readonly Pick<DOMRect, "left" | "right" | "top" | "bottom">[],
): number => {
  const halfWidth = width / 2;
  let centre = anchor.x;
  for (const column of columns) {
    if (!isWithin(anchor.y, column.top, column.bottom)) continue;
    if (isWithin(anchor.x, column.left, column.right)) return anchor.x;
    centre =
      anchor.x > column.right ? Math.max(centre, column.right + halfWidth) : Math.min(centre, column.left - halfWidth);
  }
  return heldOnPage(centre, halfWidth, pageWidth);
};

import { wordAt } from "../words-table.mjs";
import { LABEL_PARTS_TAKING_A_PRESS } from "./map-labels.mjs";

const OVERLAP_TOLERANCE_PX = 2;
const OVERFLOW_TOLERANCE_PX = 2;
const BUTTON_CLIP_TOLERANCE_PX = 1;
const TILE_OVERFLOW_TOLERANCE_PX = 1;
const TILE_OVERLAP_TOLERANCE_PX = 1;
const VIEWPORT_TOLERANCE_PX = 2;
const STRIP_ROW_TOLERANCE_PX = 4;
const CARD_ROW_TOP_TOLERANCE_PX = 4;
const CARD_HEIGHT_TOLERANCE_PX = 1.5;
const CARD_COL_WIDTH_TOLERANCE_PX = 4;
const CARD_MIN_HEIGHT_PX = 32;
const TABLET_DEAD_VOID_MAX_PX = 180;
const PRESS_GRID_PX = 16;
const DIMMED_AT_MOST = 0.7;

export const isDimmed = (brightnessLeft) => typeof brightnessLeft === "number" && brightnessLeft <= DIMMED_AT_MOST;

export const SWEEP_VIEWPORTS = {
  desktop: { key: "desktop", label: "Desktop", width: 1440, height: 900, form: "desktop" },
  phone: { key: "phone", label: "Phone", width: 390, height: 844, form: "phone" },
  p360: { key: "p360", label: "Phone 360", width: 360, height: 740, form: "phone" },
  p375: { key: "p375", label: "Phone 375", width: 375, height: 812, form: "phone" },
  p412: { key: "p412", label: "Phone 412", width: 412, height: 915, form: "phone" },
  p430: { key: "p430", label: "Phone 430", width: 430, height: 932, form: "phone" },
  tablet: { key: "tablet", label: "Tablet", width: 820, height: 1180, form: "phone" },
};

const VIEWPORT_ALIASES = { p390: "phone" };

export function normalizeViewportKey(viewportKey) {
  return VIEWPORT_ALIASES[viewportKey] ?? viewportKey;
}

export function viewportForm(viewportKey) {
  return SWEEP_VIEWPORTS[normalizeViewportKey(viewportKey)]?.form ?? viewportKey;
}

const CONTROL_SELECTOR = [
  "button",
  "a[href]",
  "input",
  "select",
  "textarea",
  '[role="button"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="slider"]',
  "[data-oath-slots]",
  "[data-held-item]",
  ".ui-window__foot > *",
  ".ui-actions > *",
].join(", ");

const FLOATING_OVERLAY_SELECTOR = '[role="tooltip"], [data-popover-panel], [data-unit-details-popover]';

const IGNORED_OVERFLOW_SELECTOR = `[aria-hidden="true"], .sr-only, ${FLOATING_OVERLAY_SELECTOR}`;

const PAGE_ERRORS = "__sweepPageErrors";

export const KEEP_PAGE_ERRORS = `(() => {
  const errors = (window.${PAGE_ERRORS} = []);
  const keep = (reason) => errors.push(String(reason?.stack ?? reason).slice(0, 400));
  addEventListener("error", (event) => keep(event.error ?? event.message));
  addEventListener("unhandledrejection", (event) => keep(event.reason));
})()`;

export function buildPanelAuditExpression(selector) {
  return `JSON.stringify((() => {
    const isShown = (element) => {
      if (!element || !(element instanceof Element)) return false;
      const style = getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden" || (style.opacity !== "" && Number(style.opacity) === 0)) return false;
      const rect = element.getBoundingClientRect();
      return rect.width >= 1 && rect.height >= 1;
    };

    const isDrawn = (element) => {
      for (let at = element; at; at = at.parentElement) if (getComputedStyle(at).opacity === "0") return false;
      return isShown(element);
    };

    const toBox = (rect) => ({
      left: Math.round(rect.left * 10) / 10,
      top: Math.round(rect.top * 10) / 10,
      right: Math.round(rect.right * 10) / 10,
      bottom: Math.round(rect.bottom * 10) / 10,
      width: Math.round(rect.width * 10) / 10,
      height: Math.round(rect.height * 10) / 10,
    });

    const intersect = (a, b) => {
      const left = Math.max(a.left, b.left);
      const top = Math.max(a.top, b.top);
      const right = Math.min(a.right, b.right);
      const bottom = Math.min(a.bottom, b.bottom);
      return { left, top, right, bottom, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
    };

    const isScrollOverflow = (value) => value === "auto" || value === "scroll";
    const isHardClipOverflow = (value) => value === "hidden" || value === "clip";
    const isClipOverflow = (value) => isHardClipOverflow(value) || isScrollOverflow(value);

    const visibleRectWithin = (element, root, { hardOnly = false } = {}) => {
      let box = element.getBoundingClientRect();
      if (box.width < 1 || box.height < 1) return null;
      let scrolledX = false;
      let scrolledY = false;
      let current = element.parentElement;
      while (current && current !== root.parentElement) {
        const style = getComputedStyle(current);
        const parentBox = current.getBoundingClientRect();
        const overflowX = style.overflowX || style.overflow;
        const overflowY = style.overflowY || style.overflow;
        if (hardOnly) {
          if (isScrollOverflow(overflowX)) scrolledX = true;
          else if (!scrolledX && isHardClipOverflow(overflowX)) {
            box = { left: Math.max(box.left, parentBox.left), right: Math.min(box.right, parentBox.right), top: box.top, bottom: box.bottom, width: 0, height: 0 };
          }
          if (isScrollOverflow(overflowY)) scrolledY = true;
          else if (!scrolledY && isHardClipOverflow(overflowY)) {
            box = { left: box.left, right: box.right, top: Math.max(box.top, parentBox.top), bottom: Math.min(box.bottom, parentBox.bottom), width: 0, height: 0 };
          }
        } else {
          if (isClipOverflow(overflowX)) {
            box = { left: Math.max(box.left, parentBox.left), right: Math.min(box.right, parentBox.right), top: box.top, bottom: box.bottom, width: 0, height: 0 };
          }
          if (isClipOverflow(overflowY)) {
            box = { left: box.left, right: box.right, top: Math.max(box.top, parentBox.top), bottom: Math.min(box.bottom, parentBox.bottom), width: 0, height: 0 };
          }
        }
        box.width = Math.max(0, box.right - box.left);
        box.height = Math.max(0, box.bottom - box.top);
        if (box.width < 1 || box.height < 1) return null;
        if (current === root) break;
        current = current.parentElement;
      }
      return toBox(box);
    };

    const describeElement = (element) => {
      const aria = element.getAttribute("aria-label");
      const dataAttrs = [...element.attributes]
        .filter((attr) => attr.name.startsWith("data-") && attr.name !== "data-tip")
        .slice(0, 2)
        .map((attr) => (attr.value ? attr.name + "=" + attr.value : attr.name))
        .join(" ");
      const text = (element.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 48);
      const tag = element.tagName.toLowerCase();
      return aria || text || dataAttrs || (element.className && typeof element.className === "string" ? tag + "." + element.className.trim().split(/\\s+/)[0] : tag);
    };

    const candidates = [...document.querySelectorAll(${JSON.stringify(selector)})].filter(isShown);
    const panel = candidates[0] ?? null;
    if (!panel) {
      return {
        found: false,
        viewport: {
          width: window.innerWidth,
          height: window.innerHeight,
          scrollWidth: document.documentElement.scrollWidth,
        },
      };
    }

    const panelRect = toBox(panel.getBoundingClientRect());
    const rawControls = [...panel.querySelectorAll(${JSON.stringify(CONTROL_SELECTOR)})].filter((element) => {
      if (!isShown(element)) return false;
      if (element.closest(${JSON.stringify(IGNORED_OVERFLOW_SELECTOR)})) return false;
      const isInteractiveLeaf = element.matches(
        'button, a[href], input, select, textarea, [role="button"], [role="tab"], [role="menuitem"], [role="slider"], [data-oath-slots], [data-held-item]'
      );
      if (!isInteractiveLeaf) {
        const hasInteractiveChild = Boolean(
          element.querySelector('button, a[href], input, select, textarea, [role="button"], [role="tab"], [data-oath-slots], [data-held-item]')
        );
        if (hasInteractiveChild) return false;
      }
      return visibleRectWithin(element, panel) !== null;
    });

    const controlIdMap = new Map();
    rawControls.forEach((element, index) => controlIdMap.set(element, index));

    const isInFixedLayer = (element, root) => {
      let node = element;
      while (node && node !== root) {
        if (getComputedStyle(node).position === "fixed") return true;
        node = node.parentElement;
      }
      return false;
    };

    const controls = rawControls.map((element, index) => {
      const ancestorIds = [];
      let parent = element.parentElement;
      while (parent && parent !== panel.parentElement) {
        if (controlIdMap.has(parent)) ancestorIds.push(controlIdMap.get(parent));
        parent = parent.parentElement;
      }
      return {
        id: index,
        tag: element.tagName.toLowerCase(),
        label: describeElement(element),
        rect: toBox(element.getBoundingClientRect()),
        visibleRect: visibleRectWithin(element, panel),
        ancestorIds,
        fixedLayer: isInFixedLayer(element, panel),
      };
    });

    const overflows = [];
    const seenOverflow = new Set();
    const recordOverflow = (entry) => {
      const key = entry.kind + ":" + entry.label + ":" + entry.rect.left + ":" + entry.rect.top;
      if (seenOverflow.has(key)) return;
      seenOverflow.add(key);
      overflows.push(entry);
    };

    const isPureMediaFrame = (element) => {
      const text = (element.textContent || "").trim();
      if (text.length > 0) return false;
      if (element.querySelector("button, a[href], input, select, [role='button'], [role='tab']")) return false;
      return Boolean(element.querySelector("img, video, canvas, svg"));
    };

    for (const element of panel.querySelectorAll("*")) {
      if (!isDrawn(element)) continue;
      if (element.matches("svg, svg *, canvas, script, style, input[type='range'], img, video")) continue;
      if (element.closest(${JSON.stringify(IGNORED_OVERFLOW_SELECTOR)})) continue;
      const visible = visibleRectWithin(element, panel);
      if (!visible) continue;
      const style = getComputedStyle(element);
      const rawRect = toBox(element.getBoundingClientRect());

      const outsideLeft = visible.left < panelRect.left - ${OVERFLOW_TOLERANCE_PX};
      const outsideRight = visible.right > panelRect.right + ${OVERFLOW_TOLERANCE_PX};
      const outsideTop = visible.top < panelRect.top - ${OVERFLOW_TOLERANCE_PX};
      const outsideBottom = visible.bottom > panelRect.bottom + ${OVERFLOW_TOLERANCE_PX};
      if (outsideLeft || outsideRight || outsideTop || outsideBottom) {
        const edges = [];
        if (outsideLeft) edges.push("left " + Math.round(panelRect.left - visible.left) + "px");
        if (outsideRight) edges.push("right " + Math.round(visible.right - panelRect.right) + "px");
        if (outsideTop) edges.push("top " + Math.round(panelRect.top - visible.top) + "px");
        if (outsideBottom) edges.push("bottom " + Math.round(visible.bottom - panelRect.bottom) + "px");
        recordOverflow({
          kind: "container-overflow",
          tag: element.tagName.toLowerCase(),
          label: describeElement(element),
          detail: edges.join(", "),
          rect: visible,
        });
      }

      if (isPureMediaFrame(element)) continue;
      const hasTransformedChild = [...element.children].some((child) => {
        const transform = getComputedStyle(child).transform;
        return Boolean(transform && transform !== "none");
      });
      if (hasTransformedChild) continue;
      const lineClamp = style.getPropertyValue("-webkit-line-clamp");
      const intentionalEllipsis =
        style.textOverflow === "ellipsis" && (style.whiteSpace === "nowrap" || (lineClamp && lineClamp !== "none"));
      const overflowX = style.overflowX || style.overflow;
      const overflowY = style.overflowY || style.overflow;
      const clipsX = overflowX === "hidden" || overflowX === "clip";
      const clipsY = overflowY === "hidden" || overflowY === "clip";
      const hasText = (element.textContent || "").trim().length > 0;
      const isControl = element.matches("button, a[href], [role='button'], [role='tab'], .ui-chip, .app-chip");
      const isButtonControl = element.matches("button, [role='button']");

      if (
        isButtonControl &&
        hasText &&
        element.clientWidth > 0 &&
        element.scrollWidth > element.clientWidth + ${BUTTON_CLIP_TOLERANCE_PX}
      ) {
        recordOverflow({
          kind: "clipped-x",
          tag: element.tagName.toLowerCase(),
          label: describeElement(element),
          detail: "scrollWidth " + element.scrollWidth + " > clientWidth " + element.clientWidth,
          rect: rawRect,
          clientWidth: element.clientWidth,
          scrollWidth: element.scrollWidth,
        });
      } else if (
        clipsX &&
        !intentionalEllipsis &&
        (hasText || isControl) &&
        element.clientWidth > 0 &&
        element.scrollWidth > element.clientWidth + ${OVERFLOW_TOLERANCE_PX}
      ) {
        recordOverflow({
          kind: "clipped-x",
          tag: element.tagName.toLowerCase(),
          label: describeElement(element),
          detail: "scrollWidth " + element.scrollWidth + " > clientWidth " + element.clientWidth,
          rect: rawRect,
          clientWidth: element.clientWidth,
          scrollWidth: element.scrollWidth,
        });
      }

      if (clipsY && !intentionalEllipsis && hasText && element.clientHeight > 0 && element.scrollHeight > element.clientHeight + ${OVERFLOW_TOLERANCE_PX}) {
        recordOverflow({
          kind: "clipped-y",
          tag: element.tagName.toLowerCase(),
          label: describeElement(element),
          detail: "scrollHeight " + element.scrollHeight + " > clientHeight " + element.clientHeight,
          rect: rawRect,
          clientHeight: element.clientHeight,
          scrollHeight: element.scrollHeight,
        });
      }
    }

    for (const words of panel.querySelectorAll("[data-cut-words]"))
      recordOverflow({
        kind: "cut-words",
        tag: words.tagName.toLowerCase(),
        label: words.textContent.trim(),
        detail: "the page draws it shortened",
        rect: toBox(words.getBoundingClientRect()),
      });

    const clippedControls = [];
    for (const element of panel.querySelectorAll('button, a[href], input, select, textarea, [role="button"], [role="tab"]')) {
      if (!isDrawn(element)) continue;
      if (element.closest(${JSON.stringify(IGNORED_OVERFLOW_SELECTOR)})) continue;
      const raw = toBox(element.getBoundingClientRect());
      const clipped = visibleRectWithin(element, panel, { hardOnly: true });
      if (!clipped) {
        clippedControls.push({ label: describeElement(element), tag: element.tagName.toLowerCase(), detail: "hidden by non-scrollable clip", rect: raw });
        continue;
      }
      const lostX = Math.round((raw.width - clipped.width) * 10) / 10;
      const lostY = Math.round((raw.height - clipped.height) * 10) / 10;
      if (lostX > ${OVERFLOW_TOLERANCE_PX} || lostY > ${OVERFLOW_TOLERANCE_PX}) {
        clippedControls.push({
          label: describeElement(element),
          tag: element.tagName.toLowerCase(),
          detail: "clipped by " + lostX + "x" + lostY + "px inside non-scrollable container",
          rect: raw,
        });
      }
    }

    const strips = [];
    for (const strip of panel.querySelectorAll("[data-oath-slots]")) {
      if (!isShown(strip)) continue;
      if (strip.closest(${JSON.stringify(IGNORED_OVERFLOW_SELECTOR)})) continue;
      const items = [...strip.children]
        .filter((child) => isShown(child) && !child.matches('[role="status"], [role="tooltip"]'))
        .map((child) => ({ label: describeElement(child), rect: toBox(child.getBoundingClientRect()) }));
      if (items.length >= 2) {
        strips.push({ label: describeElement(strip), items });
      }
    }

    const tabBarEl = [...document.querySelectorAll('[aria-label="Places"]')].find(
      (el) => isShown(el) && el !== panel && !panel.contains(el) && !el.contains(panel),
    );
    const tabBar = tabBarEl ? { label: describeElement(tabBarEl), rect: toBox(tabBarEl.getBoundingClientRect()) } : null;

    const coversTheBar = (bar) => {
      const shared = intersect(panelRect, bar);
      return shared.width > ${OVERLAP_TOLERANCE_PX} && shared.height > ${OVERLAP_TOLERANCE_PX};
    };
    const takersBehind = () => {
      const takers = new Set();
      for (let y = ${PRESS_GRID_PX / 2}; y < window.innerHeight; y += ${PRESS_GRID_PX}) {
        for (let x = ${PRESS_GRID_PX / 2}; x < window.innerWidth; x += ${PRESS_GRID_PX}) {
          const hit = document.elementFromPoint(x, y);
          if (hit && !hit.contains(panel) && !panel.contains(hit)) takers.add(describeElement(hit));
        }
      }
      return [...takers];
    };
    const takesItsPress = (button) => {
      const { left, top, width, height } = button.getBoundingClientRect();
      return [[0.5, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]].every(([across, down]) => {
        const hit = document.elementFromPoint(left + width * across, top + height * down);
        return hit !== null && button.contains(hit);
      });
    };
    const closeOf = () => {
      const button = [...panel.querySelectorAll("button")].find(
        (each) => isShown(each) && each.getAttribute("aria-label") === ${JSON.stringify(wordAt("close"))},
      );
      return button ? { rect: toBox(button.getBoundingClientRect()), takesItsPress: takesItsPress(button) } : null;
    };
    const covering = tabBar && coversTheBar(tabBar.rect) ? { takersBehind: takersBehind(), close: closeOf() } : null;

    const floating = [];
    const seenFloating = new Set();
    for (const overlay of document.querySelectorAll(${JSON.stringify(FLOATING_OVERLAY_SELECTOR)})) {
      if (!isShown(overlay)) continue;
      if (seenFloating.has(overlay)) continue;
      seenFloating.add(overlay);
      floating.push({ label: describeElement(overlay), rect: toBox(overlay.getBoundingClientRect()) });
    }

    const describeGrid = (element) => {
      const shelf = element.getAttribute("data-shelf");
      const cls =
        element.className && typeof element.className === "string"
          ? element.className
              .trim()
              .split(/\\s+/)
              [0] || element.tagName.toLowerCase()
          : element.tagName.toLowerCase();
      return shelf ? cls + "[data-shelf=" + shelf + "]" : cls;
    };

    const resolveCardElement = (child) => {
      if (child.tagName === "LI") {
        const flowChildren = [...child.children].filter((el) => {
          if (!isShown(el)) return false;
          const position = getComputedStyle(el).position;
          return position !== "absolute" && position !== "fixed";
        });
        if (flowChildren.length === 1) return flowChildren[0];
      }
      return child;
    };

    const isFramedCard = (element) => {
      if (element.matches("button, a[href], article, li")) return true;
      if (element.querySelector(":scope > section, :scope > .app-panel")) return false;
      const itemStyle = getComputedStyle(element);
      const borderWidth =
        parseFloat(itemStyle.borderTopWidth || "0") +
        parseFloat(itemStyle.borderBottomWidth || "0") +
        parseFloat(itemStyle.borderLeftWidth || "0") +
        parseFloat(itemStyle.borderRightWidth || "0");
      const bg = itemStyle.backgroundColor || "";
      const hasBg = bg !== "" && bg !== "transparent" && bg !== "rgba(0, 0, 0, 0)";
      const hasBgImage = Boolean(itemStyle.backgroundImage && itemStyle.backgroundImage !== "none");
      return borderWidth > 0 || hasBg || hasBgImage;
    };

    const cardGrids = [];
    const gridNodes = [panel, ...panel.querySelectorAll("*")];
    for (const grid of gridNodes) {
      if (!isShown(grid)) continue;
      if (grid.closest(${JSON.stringify(IGNORED_OVERFLOW_SELECTOR)})) continue;
      const gridStyle = getComputedStyle(grid);
      if (gridStyle.display !== "grid" && gridStyle.display !== "inline-grid") continue;
      const shownChildren = [...grid.children].filter(isShown);
      if (shownChildren.length < 2) continue;

      const items = shownChildren.map((child) => {
        const card = resolveCardElement(child);
        const cellRect = toBox(child.getBoundingClientRect());
        const rect = toBox(card.getBoundingClientRect());
        return {
          label: describeElement(card),
          tag: card.tagName.toLowerCase(),
          cellTop: cellRect.top,
          rect,
          framed: isFramedCard(card),
        };
      });

      const isListGrid = grid.tagName === "UL" || grid.tagName === "OL";
      if (!isListGrid) {
        const framedCardCount = items.filter((item) => item.framed && item.rect.height >= ${CARD_MIN_HEIGHT_PX}).length;
        if (framedCardCount < 2) continue;
      }

      cardGrids.push({
        label: describeGrid(grid),
        items: items.map(({ label, tag, cellTop, rect }) => ({ label, tag, cellTop, rect })),
      });
    }

    const hudForm = panel.closest("[data-hud-form]")?.getAttribute("data-hud-form") ?? null;
    let tabletLayout = null;
    if (hudForm === "tablet") {
      const body = panel.querySelector(".ui-frame__body");
      const bodyRect = body && isShown(body) ? toBox(body.getBoundingClientRect()) : null;
      let maxEmptyGapPx = 0;
      if (body && bodyRect && body.scrollHeight <= body.clientHeight + ${OVERFLOW_TOLERANCE_PX}) {
        const contentItems = [
          ...body.querySelectorAll(
            ".ui-table-row, [data-menu-tile], button, p, li"
          ),
        ]
          .filter((el) => isShown(el) && !el.closest(${JSON.stringify(IGNORED_OVERFLOW_SELECTOR)}))
          .map((el) => {
            const r = el.getBoundingClientRect();
            return { top: r.top, bottom: r.bottom };
          })
          .filter((r) => r.bottom > bodyRect.top && r.top < bodyRect.bottom)
          .sort((a, b) => a.top - b.top);
        const merged = [];
        for (const band of contentItems) {
          const prev = merged.at(-1);
          if (!prev || band.top > prev.bottom) merged.push({ top: band.top, bottom: band.bottom });
          else prev.bottom = Math.max(prev.bottom, band.bottom);
        }
        for (let i = 1; i < merged.length; i += 1) {
          maxEmptyGapPx = Math.max(maxEmptyGapPx, Math.round(merged[i].top - merged[i - 1].bottom));
        }
        const lowest = merged.at(-1);
        if (lowest) {
          maxEmptyGapPx = Math.max(maxEmptyGapPx, Math.round(bodyRect.bottom - lowest.bottom));
        }
      }
      const menuTileRows = (() => {
        const tiles = [...panel.querySelectorAll("[data-menu-tile]")].filter(isShown);
        if (tiles.length < 2) return [];
        const rows = [];
        for (const tile of tiles) {
          const top = Math.round(tile.getBoundingClientRect().top);
          const row = rows.find((entry) => Math.abs(entry.top - top) <= 8);
          if (row) row.count += 1;
          else rows.push({ top, count: 1 });
        }
        return rows.sort((a, b) => a.top - b.top).map((entry) => entry.count);
      })();
      const hudRoot = panel.closest("[data-hud-form]");
      const hiddenMapChrome = [...(hudRoot?.querySelectorAll("[data-map-band], [data-map-cluster]") ?? [])].some(
        (el) => getComputedStyle(el).display === "none",
      );
      tabletLayout = {
        hudForm,
        isChat: Boolean(panel.matches("[data-chat-pane]") || panel.querySelector("[data-chat-pane]")),
        hiddenMapChrome,
        maxEmptyGapPx,
        menuTileRows,
      };
    }

    const tileParts = [];
    for (const tile of panel.querySelectorAll("[data-relic-slot]")) {
      if (!isShown(tile)) continue;
      if (tile.closest(${JSON.stringify(IGNORED_OVERFLOW_SELECTOR)})) continue;
      const tileRect = toBox(tile.getBoundingClientRect());
      const parts = [];
      const seenParts = new Set();
      const addPart = (element) => {
        if (!element || seenParts.has(element) || !isShown(element)) return;
        seenParts.add(element);
        const style = getComputedStyle(element);
        const intentionalEllipsis = style.textOverflow === "ellipsis" && style.whiteSpace === "nowrap";
        parts.push({
          label: describeElement(element),
          rect: toBox(element.getBoundingClientRect()),
          clientWidth: element.clientWidth,
          scrollWidth: element.scrollWidth,
          intentionalEllipsis,
        });
      };
      for (const child of tile.querySelectorAll("*")) {
        if (seenParts.has(child) || !isShown(child)) continue;
        if (child.matches("svg, svg *, img")) continue;
        if ([...seenParts].some((part) => part.contains(child))) continue;
        const ownText = [...child.childNodes]
          .filter((node) => node.nodeType === Node.TEXT_NODE)
          .map((node) => node.textContent || "")
          .join("")
          .trim();
        if (ownText.length > 0) addPart(child);
      }
      tileParts.push({
        label: describeElement(tile),
        rect: tileRect,
        parts,
      });
    }

    return {
      found: true,
      notFound: document.querySelector('[data-message="lost"]') !== null,
      pageErrors: (window.${PAGE_ERRORS} ?? []).splice(0),
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
        scrollWidth: document.documentElement.scrollWidth,
      },
      panel: {
        tag: panel.tagName.toLowerCase(),
        label: describeElement(panel),
        rect: panelRect,
      },
      controls,
      overflows,
      cardGrids,
      tabletLayout,
      strips,
      tabBar,
      covering,
      clippedControls,
      floating,
      tileParts,
      labelsTakingAPress: ${LABEL_PARTS_TAKING_A_PRESS}.map(describeElement),
    };
  })())`;
}

function overlapAmount(a, b) {
  const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
}

function areRelated(a, b) {
  return (a.ancestorIds ?? []).includes(b.id) || (b.ancestorIds ?? []).includes(a.id);
}

function isShellCategory(category) {
  return category === "shell-page" || category === "shell-modal";
}

function findControlOverlaps(controls, category) {
  const failures = [];
  const splitFixedLayers = isShellCategory(category);
  for (let i = 0; i < controls.length; i += 1) {
    const first = controls[i];
    const boxA = first.visibleRect ?? first.rect;
    if (!boxA) continue;
    for (let j = i + 1; j < controls.length; j += 1) {
      const second = controls[j];
      if (areRelated(first, second)) continue;
      if (splitFixedLayers && Boolean(first.fixedLayer) !== Boolean(second.fixedLayer)) continue;
      const boxB = second.visibleRect ?? second.rect;
      if (!boxB) continue;
      const overlap = overlapAmount(boxA, boxB);
      if (overlap.x > OVERLAP_TOLERANCE_PX && overlap.y > OVERLAP_TOLERANCE_PX) {
        failures.push({
          kind: "control-overlap",
          first: first.label,
          second: second.label,
          overlap,
          message: `Overlapping controls: "${first.label}" and "${second.label}" intersect by ${overlap.x}x${overlap.y}px`,
        });
      }
    }
  }
  return failures;
}

function findViewportFailures(snapshot, category) {
  const failures = [];
  const { panel, viewport } = snapshot;
  if (!panel?.rect || !viewport) return failures;
  const { rect } = panel;
  if (rect.left < -VIEWPORT_TOLERANCE_PX) {
    failures.push({
      kind: "viewport-overflow",
      edge: "left",
      message: `Panel "${panel.label}" overflows left edge of viewport (left=${rect.left}px)`,
    });
  }
  if (rect.right > viewport.width + VIEWPORT_TOLERANCE_PX) {
    failures.push({
      kind: "viewport-overflow",
      edge: "right",
      message: `Panel "${panel.label}" overflows right edge of viewport (right=${rect.right}px > ${viewport.width}px)`,
    });
  }
  if (isShellCategory(category)) {
    if (typeof viewport.scrollWidth === "number" && viewport.scrollWidth > viewport.width + VIEWPORT_TOLERANCE_PX) {
      failures.push({
        kind: "viewport-overflow",
        edge: "page-x",
        message: `Page "${panel.label}" overflows horizontally (scrollWidth=${viewport.scrollWidth}px > ${viewport.width}px)`,
      });
    }
    return failures;
  }
  if (rect.top < -VIEWPORT_TOLERANCE_PX) {
    failures.push({
      kind: "viewport-overflow",
      edge: "top",
      message: `Panel "${panel.label}" overflows top edge of viewport (top=${rect.top}px)`,
    });
  }
  if (rect.bottom > viewport.height + VIEWPORT_TOLERANCE_PX) {
    failures.push({
      kind: "viewport-overflow",
      edge: "bottom",
      message: `Panel "${panel.label}" overflows bottom edge of viewport (bottom=${rect.bottom}px > ${viewport.height}px)`,
    });
  }
  return failures;
}

function findOverflowFailures(overflows) {
  return (overflows ?? []).map((entry) => ({
    kind: entry.kind,
    label: entry.label,
    detail: entry.detail,
    message:
      entry.kind === "container-overflow"
        ? `Element "${entry.label}" overflows panel container (${entry.detail})`
        : `Element "${entry.label}" is clipped (${entry.detail})`,
  }));
}

function groupGridRows(items) {
  const sorted = [...items]
    .filter((item) => item?.rect && item.rect.width >= 1 && item.rect.height >= 1)
    .sort((a, b) => (a.cellTop ?? a.rect.top) - (b.cellTop ?? b.rect.top) || a.rect.left - b.rect.left);
  const rows = [];
  for (const item of sorted) {
    const top = item.cellTop ?? item.rect.top;
    const current = rows[rows.length - 1];
    if (current && Math.abs(top - current.anchorTop) <= CARD_ROW_TOP_TOLERANCE_PX) {
      current.items.push(item);
    } else {
      rows.push({ anchorTop: top, items: [item] });
    }
  }
  return rows;
}

function hasEqualColumnWidths(items) {
  let minWidth = Infinity;
  let maxWidth = -Infinity;
  for (const item of items) {
    if (item.rect.width < minWidth) minWidth = item.rect.width;
    if (item.rect.width > maxWidth) maxWidth = item.rect.width;
  }
  return maxWidth - minWidth <= CARD_COL_WIDTH_TOLERANCE_PX;
}

function measureHeightSpread(items) {
  let shortest = items[0];
  let tallest = items[0];
  for (const item of items) {
    if (item.rect.height < shortest.rect.height) shortest = item;
    if (item.rect.height > tallest.rect.height) tallest = item;
  }
  const diffPx = Math.round((tallest.rect.height - shortest.rect.height) * 10) / 10;
  return { shortest, tallest, diffPx };
}

function findCardGridHeightFailures(cardGrids) {
  const failures = [];
  for (const grid of cardGrids ?? []) {
    const rows = groupGridRows(grid.items ?? []);
    rows.forEach((row, index) => {
      if (row.items.length < 2) return;
      if (!hasEqualColumnWidths(row.items)) return;
      const { shortest, tallest, diffPx } = measureHeightSpread(row.items);
      if (diffPx > CARD_HEIGHT_TOLERANCE_PX) {
        failures.push({
          kind: "card-grid-unequal-height",
          grid: grid.label,
          row: index + 1,
          tallest: tallest.label,
          shortest: shortest.label,
          diffPx,
          message: `Card grid "${grid.label}" row ${index + 1} has unequal heights: "${tallest.label}" (${tallest.rect.height}px) vs "${shortest.label}" (${shortest.rect.height}px, diff ${diffPx}px > ${CARD_HEIGHT_TOLERANCE_PX}px)`,
        });
      }
    });
  }
  return failures;
}

function findTabletLayoutFailures(snapshot, category) {
  const layout = snapshot.tabletLayout;
  if (!layout || layout.hudForm !== "tablet" || isShellCategory(category)) return [];
  const failures = [];
  if (!layout.isChat && typeof layout.maxEmptyGapPx === "number" && layout.maxEmptyGapPx > TABLET_DEAD_VOID_MAX_PX) {
    failures.push({
      kind: "tablet-dead-void",
      gapPx: layout.maxEmptyGapPx,
      message: `Tablet panel "${snapshot.panel?.label ?? "panel"}" leaves ${layout.maxEmptyGapPx}px of empty vertical void (max ${TABLET_DEAD_VOID_MAX_PX}px)`,
    });
  }
  const rows = layout.menuTileRows ?? [];
  if (rows.length > 1 && rows[rows.length - 1] < rows[0]) {
    failures.push({
      kind: "tablet-uneven-menu",
      rows,
      message: `Tablet menu leaves an uneven trailing row (${rows.join(" + ")} tiles)`,
    });
  }
  if (layout.hiddenMapChrome && snapshot.panel?.rect && snapshot.viewport?.height) {
    if (snapshot.panel.rect.height < snapshot.viewport.height * 0.8) {
      failures.push({
        kind: "tablet-hidden-map-band",
        message: `Tablet panel "${snapshot.panel.label}" hides map chrome while leaving the map visible above it`,
      });
    }
  }
  return failures;
}

function findStripWrapFailures(strips) {
  const failures = [];
  for (const strip of strips ?? []) {
    const items = (strip.items ?? []).filter((item) => item?.rect && item.rect.width >= 1 && item.rect.height >= 1);
    if (items.length < 2) continue;
    const middles = items.map(({ rect }) => rect.top + rect.height / 2);
    const spreadPx = Math.round((Math.max(...middles) - Math.min(...middles)) * 10) / 10;
    if (spreadPx > STRIP_ROW_TOLERANCE_PX) {
      failures.push({
        kind: "strip-wrapped",
        strip: strip.label,
        spreadPx,
        itemCount: items.length,
        message: `Single-row strip "${strip.label}" wrapped across vertical rows (${items.length} items, middles ${spreadPx}px apart > ${STRIP_ROW_TOLERANCE_PX}px)`,
      });
    }
  }
  return failures;
}

function findTabBarOverlapFailures(snapshot, category) {
  if (isShellCategory(category) || category === "overlay-sheet" || !snapshot?.tabBar?.rect) return [];
  if (snapshot.covering) return findCoveringWindowFailures(snapshot);
  const bar = snapshot.tabBar;
  const failures = [];
  if (snapshot.panel?.rect) {
    const overlap = overlapAmount(snapshot.panel.rect, bar.rect);
    if (overlap.x > OVERLAP_TOLERANCE_PX && overlap.y > OVERLAP_TOLERANCE_PX) {
      failures.push({
        kind: "tab-bar-overlap",
        label: snapshot.panel.label,
        overlap,
        message: `Panel "${snapshot.panel.label}" overlaps bottom tab bar "${bar.label}" by ${overlap.x}x${overlap.y}px`,
      });
    }
  }
  const seen = new Set();
  for (const control of snapshot.controls ?? []) {
    const box = control?.visibleRect ?? control?.rect;
    if (!box) continue;
    const overlap = overlapAmount(box, bar.rect);
    if (overlap.x > OVERLAP_TOLERANCE_PX && overlap.y > OVERLAP_TOLERANCE_PX) {
      const key = `${control.label}:${box.top}`;
      if (seen.has(key)) continue;
      seen.add(key);
      failures.push({
        kind: "tab-bar-overlap",
        label: control.label,
        overlap,
        message: `Control "${control.label}" spills onto bottom tab bar "${bar.label}" by ${overlap.x}x${overlap.y}px`,
      });
    }
  }
  for (const strip of snapshot.strips ?? []) {
    for (const item of strip.items ?? []) {
      if (!item?.rect) continue;
      const overlap = overlapAmount(item.rect, bar.rect);
      if (overlap.x > OVERLAP_TOLERANCE_PX && overlap.y > OVERLAP_TOLERANCE_PX) {
        const key = `${strip.label}:${item.label}:${item.rect.top}`;
        if (seen.has(key)) continue;
        seen.add(key);
        failures.push({
          kind: "tab-bar-overlap",
          label: item.label,
          overlap,
          message: `Strip item "${item.label}" in "${strip.label}" spills onto bottom tab bar "${bar.label}" by ${overlap.x}x${overlap.y}px`,
        });
      }
    }
  }
  return failures;
}

function findCoveringWindowFailures({ covering, panel, viewport }) {
  const failures = [];
  const { takersBehind, close, brightnessLeft } = covering;
  if (takersBehind.length > 0)
    failures.push({
      kind: "press-behind-window",
      message: `Behind "${panel.label}", which covers the bottom tab bar, a press still lands on ${takersBehind.slice(0, 3).join(", ")}`,
    });
  if (!isDimmed(brightnessLeft))
    failures.push({
      kind: "page-not-dimmed",
      message: `The page behind "${panel.label}" keeps ${brightnessLeft ?? "an unread share"} of its brightness, more than the ${DIMMED_AT_MOST} allowed behind a window over the bottom tab bar`,
    });
  if (!close || !close.takesItsPress || !isInside(close.rect, panel.rect) || !isInside(close.rect, pageBox(viewport)))
    failures.push({
      kind: "close-out-of-reach",
      message: `The close button of "${panel.label}", which covers the bottom tab bar, is ${close ? "not whole and reachable" : "missing"}`,
    });
  return failures;
}

const pageBox = ({ width, height }) => ({ left: 0, top: 0, right: width, bottom: height });

const isInside = (inner, outer) =>
  inner.left >= outer.left && inner.top >= outer.top && inner.right <= outer.right && inner.bottom <= outer.bottom;

function findClippedControlFailures(clippedControls) {
  return (clippedControls ?? []).map((entry) => ({
    kind: "clipped-interactive",
    label: entry.label,
    detail: entry.detail,
    message: `Interactive control "${entry.label}" is ${entry.detail}`,
  }));
}

function findFloatingOverflowFailures(floating, viewport) {
  if (!viewport) return [];
  const failures = [];
  for (const overlay of floating ?? []) {
    const rect = overlay?.rect;
    if (!rect) continue;
    const edges = [];
    if (rect.left < -VIEWPORT_TOLERANCE_PX) edges.push(`left ${Math.round(-rect.left)}px`);
    if (rect.right > viewport.width + VIEWPORT_TOLERANCE_PX)
      edges.push(`right ${Math.round(rect.right - viewport.width)}px`);
    if (rect.top < -VIEWPORT_TOLERANCE_PX) edges.push(`top ${Math.round(-rect.top)}px`);
    if (rect.bottom > viewport.height + VIEWPORT_TOLERANCE_PX)
      edges.push(`bottom ${Math.round(rect.bottom - viewport.height)}px`);
    if (edges.length > 0) {
      failures.push({
        kind: "floating-overflow",
        label: overlay.label,
        detail: edges.join(", "),
        message: `Floating overlay "${overlay.label}" overflows viewport (${edges.join(", ")})`,
      });
    }
  }
  return failures;
}

function findTileContentFailures(tileParts) {
  const failures = [];
  for (const tile of tileParts ?? []) {
    const box = tile?.rect;
    if (!box) continue;
    const parts = (tile.parts ?? []).filter((part) => part?.rect && part.rect.width >= 1 && part.rect.height >= 1);
    for (const part of parts) {
      const edges = [];
      if (part.rect.left < box.left - TILE_OVERFLOW_TOLERANCE_PX)
        edges.push(`left ${Math.round(box.left - part.rect.left)}px`);
      if (part.rect.right > box.right + TILE_OVERFLOW_TOLERANCE_PX)
        edges.push(`right ${Math.round(part.rect.right - box.right)}px`);
      if (part.rect.top < box.top - TILE_OVERFLOW_TOLERANCE_PX)
        edges.push(`top ${Math.round(box.top - part.rect.top)}px`);
      if (part.rect.bottom > box.bottom + TILE_OVERFLOW_TOLERANCE_PX)
        edges.push(`bottom ${Math.round(part.rect.bottom - box.bottom)}px`);
      if (edges.length > 0) {
        failures.push({
          kind: "tile-content-overflow",
          tile: tile.label,
          part: part.label,
          detail: edges.join(", "),
          message: `Tile "${tile.label}" child "${part.label}" overflows tile bounds (${edges.join(", ")})`,
        });
      }
      if (
        !part.intentionalEllipsis &&
        typeof part.clientWidth === "number" &&
        typeof part.scrollWidth === "number" &&
        part.clientWidth > 0 &&
        part.scrollWidth > part.clientWidth + TILE_OVERFLOW_TOLERANCE_PX
      ) {
        failures.push({
          kind: "tile-text-clipped",
          tile: tile.label,
          part: part.label,
          detail: `scrollWidth ${part.scrollWidth} > clientWidth ${part.clientWidth}`,
          message: `Tile "${tile.label}" text "${part.label}" is clipped horizontally (scrollWidth ${part.scrollWidth} > clientWidth ${part.clientWidth})`,
        });
      }
    }
    for (let i = 0; i < parts.length; i += 1) {
      for (let j = i + 1; j < parts.length; j += 1) {
        const first = parts[i];
        const second = parts[j];
        const overlap = overlapAmount(first.rect, second.rect);
        if (overlap.x > TILE_OVERLAP_TOLERANCE_PX && overlap.y > TILE_OVERLAP_TOLERANCE_PX) {
          failures.push({
            kind: "tile-content-overlap",
            tile: tile.label,
            first: first.label,
            second: second.label,
            overlap,
            message: `Tile "${tile.label}" parts "${first.label}" and "${second.label}" overlap by ${overlap.x}x${overlap.y}px`,
          });
        }
      }
    }
  }
  return failures;
}

function findLabelPressFailures(parts) {
  if (parts.length === 0) return [];
  const named = [...new Set(parts)].slice(0, 3).join(", ");
  return [{ kind: "label-takes-press", message: `A press meant for the map lands on its labels: ${named}` }];
}

export function judgePanelGeometry(snapshot, { category = "hud-surface" } = {}) {
  if (!snapshot || !snapshot.found) {
    return {
      ok: false,
      failures: [{ kind: "missing-panel", message: "Panel did not open or was not visible" }],
    };
  }
  if (snapshot.notFound) {
    return {
      ok: false,
      failures: [{ kind: "not-found-page", message: "Route rendered the NotFound / NothingHere fallback" }],
    };
  }
  const failures = [
    ...(snapshot.pageErrors ?? []).map((message) => ({ kind: "page-error", message })),
    ...findControlOverlaps(snapshot.controls ?? [], category),
    ...findOverflowFailures(snapshot.overflows ?? []),
    ...findViewportFailures(snapshot, category),
    ...findCardGridHeightFailures(snapshot.cardGrids ?? []),
    ...findTabletLayoutFailures(snapshot, category),
    ...findStripWrapFailures(snapshot.strips ?? []),
    ...findTabBarOverlapFailures(snapshot, category),
    ...findClippedControlFailures(snapshot.clippedControls ?? []),
    ...findFloatingOverflowFailures(snapshot.floating ?? [], snapshot.viewport),
    ...findTileContentFailures(snapshot.tileParts ?? []),
    ...findLabelPressFailures(snapshot.labelsTakingAPress ?? []),
  ];
  return { ok: failures.length === 0, failures };
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatViewportLabel(viewportKey) {
  const viewport = SWEEP_VIEWPORTS[viewportKey];
  return viewport ? `${viewport.label} ${viewport.width}x${viewport.height}` : String(viewportKey);
}

function renderViewportCard(item, devBadgeLabel) {
  const statusClass = item.status === "pass" ? "badge--pass" : item.status === "fail" ? "badge--fail" : "badge--skip";
  const sourceClass = item.source === "dev" ? "badge--dev" : "badge--lab";
  const sourceText = item.source === "dev" ? devBadgeLabel : "Local Lab";
  const failuresHtml =
    item.failures?.length > 0
      ? `<ul class="failures">${item.failures.map((f) => `<li><code>${escapeHtml(f.kind)}</code> ${escapeHtml(f.message)}</li>`).join("")}</ul>`
      : item.note
        ? `<p class="note">${escapeHtml(item.note)}</p>`
        : `<p class="clean">0 overlaps · 0 overflows · viewport clean</p>`;
  const imageHtml = item.screenshot
    ? `<a class="shot-link" href="${escapeHtml(item.screenshot)}" target="_blank" rel="noopener"><img loading="lazy" src="${escapeHtml(item.screenshot)}" alt="${escapeHtml(item.label)} ${escapeHtml(item.viewport)}" /></a>`
    : `<div class="shot-empty">No screenshot captured</div>`;
  return `<div class="vp-card vp-card--${escapeHtml(item.status)}" data-status="${escapeHtml(item.status)}" data-source="${escapeHtml(item.source)}" data-viewport="${escapeHtml(item.viewport)}">
    <div class="vp-head">
      <span class="vp-size">${escapeHtml(formatViewportLabel(item.viewport))}</span>
      <span class="badges">
        <span class="badge ${sourceClass}">${sourceText}</span>
        <span class="badge ${statusClass}">${escapeHtml(item.status.toUpperCase())}</span>
      </span>
    </div>
    ${imageHtml}
    ${failuresHtml}
  </div>`;
}

function renderPanelGroup(group, devBadgeLabel) {
  const groupFailed = group.items.some((i) => i.status === "fail");
  const groupSkipped = !groupFailed && group.items.some((i) => i.status === "skipped");
  const groupStatus = groupFailed ? "fail" : groupSkipped ? "skipped" : "pass";
  const badgeClass = groupFailed ? "badge--fail" : groupSkipped ? "badge--skip" : "badge--pass";
  const badgeLabel = groupFailed ? "FAIL" : groupSkipped ? "SKIPPED" : "PASS";
  const groupSources = [...new Set(group.items.map((i) => i.source))].join(" ");
  const groupSection = isShellCategory(group.category) ? "shell" : "hud";
  return `<article class="panel-group panel-group--${groupStatus}" data-group-status="${groupStatus}" data-group-sources="${escapeHtml(groupSources)}" data-group-section="${groupSection}">
        <header class="panel-header">
          <div>
            <h3>${escapeHtml(group.label)} <span class="panel-id">${escapeHtml(group.id)}</span></h3>
            <span class="panel-cat">${escapeHtml(group.category)}</span>
          </div>
          <span class="badge ${badgeClass}">${badgeLabel}</span>
        </header>
        <div class="vp-grid">${group.items.map((item) => renderViewportCard(item, devBadgeLabel)).join("")}</div>
      </article>`;
}

export function renderSweepGalleryHtml(report) {
  const devBadgeLabel = report.devBadgeLabel || "Live Dev";
  const byPanel = new Map();
  for (const result of report.results) {
    if (!byPanel.has(result.id)) {
      byPanel.set(result.id, { id: result.id, label: result.label, category: result.category, items: [] });
    }
    byPanel.get(result.id).items.push(result);
  }
  const allGroups = [...byPanel.values()];
  const hudGroups = allGroups.filter((g) => !isShellCategory(g.category));
  const shellGroups = allGroups.filter((g) => isShellCategory(g.category));
  const passed = report.results.filter((r) => r.status === "pass").length;
  const failed = report.results.filter((r) => r.status === "fail").length;
  const skipped = report.results.filter((r) => r.status === "skipped").length;
  const liveCount = report.results.filter((r) => r.source === "dev" && r.status !== "skipped").length;
  const labCount = report.results.filter((r) => r.source === "lab").length;
  const failingItems = report.results.filter((r) => r.status === "fail");
  const skippedItems = report.results.filter((r) => r.status === "skipped");

  const summaryFailures =
    failingItems.length > 0
      ? `<section class="alert-box">
          <h2>Failing Panels &amp; Pages (${failingItems.length})</h2>
          <ul>${failingItems
            .map(
              (item) =>
                `<li><strong>${escapeHtml(item.label)} (${escapeHtml(item.id)} · ${escapeHtml(item.viewport)} · ${escapeHtml(item.source === "dev" ? devBadgeLabel : "Local Lab")})</strong>: ${escapeHtml(item.failures.map((f) => f.message).join("; "))}</li>`,
            )
            .join("")}</ul>
        </section>`
      : skippedItems.length === 0
        ? `<section class="ok-box"><h2>All ${passed} checked captures passed geometry checks.</h2></section>`
        : "";

  const summarySkipped =
    skippedItems.length > 0
      ? `<section class="warn-box">
          <h2>Skipped Panels &amp; Pages (${skippedItems.length})</h2>
          <p>Pass <code>--fallback-base-url &lt;local-url&gt;</code> to capture lab-only or unavailable dev panels.</p>
          <ul>${skippedItems
            .map(
              (item) =>
                `<li><strong>${escapeHtml(item.label)} (${escapeHtml(item.id)} · ${escapeHtml(item.viewport)})</strong>: ${escapeHtml(item.note || "Skipped")}</li>`,
            )
            .join("")}</ul>
        </section>`
      : "";

  const hudSectionHtml =
    hudGroups.length > 0
      ? `<section class="sweep-section" data-section="hud">
          <h2 class="section-title">In-Game Panels &amp; Sheets <span class="section-count">${hudGroups.length} panels</span></h2>
          ${hudGroups.map((group) => renderPanelGroup(group, devBadgeLabel)).join("\n")}
        </section>`
      : "";

  const shellSectionHtml =
    shellGroups.length > 0
      ? `<section class="sweep-section" data-section="shell">
          <h2 class="section-title">App Shell Pages (realms.party) <span class="section-count">${shellGroups.length} pages</span></h2>
          ${shellGroups.map((group) => renderPanelGroup(group, devBadgeLabel)).join("\n")}
        </section>`
      : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Panel Sweep Gallery — ${escapeHtml(report.targetLabel || report.target)}</title>
<style>
  :root { color-scheme: dark; --bg: #0c0e12; --card: #151922; --line: #283040; --ink: #e8ecf4; --muted: #9aa5b8; --gold: #dfb86b; --pass: #39c172; --fail: #ef5350; --dev: #3b82f6; --lab: #a855f7; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/1.45 system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--ink); padding: 24px; }
  header.top { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 16px; border-bottom: 1px solid var(--line); padding-bottom: 16px; margin-bottom: 20px; }
  h1 { margin: 0; font-size: 24px; color: var(--gold); }
  .meta { color: var(--muted); font-size: 13px; margin-top: 4px; }
  .stats { display: flex; flex-wrap: wrap; gap: 10px; }
  .stat { background: var(--card); border: 1px solid var(--line); border-radius: 8px; padding: 8px 14px; font-weight: 600; }
  .stat--pass { border-color: rgba(57,193,114,.5); color: var(--pass); }
  .stat--fail { border-color: rgba(239,83,80,.6); color: var(--fail); }
  .filters { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 20px; }
  .filters button { background: var(--card); color: var(--ink); border: 1px solid var(--line); border-radius: 6px; padding: 6px 12px; cursor: pointer; font-weight: 600; }
  .filters button.active { background: var(--gold); color: #111; border-color: var(--gold); }
  .alert-box { background: rgba(239,83,80,.12); border: 1px solid rgba(239,83,80,.5); border-radius: 10px; padding: 14px 18px; margin-bottom: 22px; }
  .alert-box h2 { margin: 0 0 8px; font-size: 16px; color: #ff8a80; }
  .alert-box ul, .warn-box ul { margin: 0; padding-left: 18px; }
  .alert-box li, .warn-box li { margin-bottom: 4px; }
  .warn-box { background: rgba(223,184,107,.1); border: 1px solid rgba(223,184,107,.45); border-radius: 10px; padding: 14px 18px; margin-bottom: 22px; }
  .warn-box h2 { margin: 0 0 6px; font-size: 16px; color: var(--gold); }
  .warn-box p { margin: 0 0 8px; color: var(--muted); }
  .ok-box { background: rgba(57,193,114,.12); border: 1px solid rgba(57,193,114,.45); border-radius: 10px; padding: 12px 18px; margin-bottom: 22px; }
  .ok-box h2 { margin: 0; font-size: 15px; color: var(--pass); }
  .sweep-section { margin-bottom: 28px; }
  .section-title { margin: 0 0 14px; font-size: 19px; color: var(--gold); border-bottom: 1px solid var(--line); padding-bottom: 8px; display: flex; align-items: baseline; gap: 10px; }
  .section-count { font-size: 12px; color: var(--muted); font-weight: 500; }
  .panel-group { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 16px; margin-bottom: 18px; }
  .panel-group--fail { border-color: rgba(239,83,80,.65); }
  .panel-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; gap: 12px; }
  .panel-header h3 { margin: 0; font-size: 17px; }
  .panel-id { font-family: ui-monospace, monospace; font-size: 12px; color: var(--muted); font-weight: 400; margin-left: 6px; }
  .panel-cat { font-size: 12px; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; }
  .vp-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 14px; }
  .vp-card { background: #0f131a; border: 1px solid var(--line); border-radius: 10px; padding: 12px; display: flex; flex-direction: column; gap: 10px; }
  .vp-card--fail { border-color: rgba(239,83,80,.7); }
  .vp-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .vp-size { font-weight: 600; font-size: 13px; color: var(--muted); }
  .badges { display: flex; gap: 6px; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; letter-spacing: .04em; }
  .badge--pass { background: rgba(57,193,114,.18); color: var(--pass); border: 1px solid rgba(57,193,114,.45); }
  .badge--fail { background: rgba(239,83,80,.2); color: #ff8a80; border: 1px solid rgba(239,83,80,.55); }
  .badge--skip { background: rgba(154,165,184,.15); color: var(--muted); border: 1px solid var(--line); }
  .badge--dev { background: rgba(59,130,246,.2); color: #93c5fd; border: 1px solid rgba(59,130,246,.45); }
  .badge--lab { background: rgba(168,85,247,.2); color: #d8b4fe; border: 1px solid rgba(168,85,247,.45); }
  .shot-link { display: block; border-radius: 8px; overflow: hidden; border: 1px solid var(--line); background: #05070a; }
  .shot-link img { display: block; width: 100%; height: auto; max-height: 440px; object-fit: contain; }
  .shot-empty { padding: 36px; text-align: center; color: var(--muted); border: 1px dashed var(--line); border-radius: 8px; }
  .failures { margin: 0; padding-left: 18px; color: #ff8a80; font-size: 12.5px; }
  .failures code { background: rgba(239,83,80,.18); padding: 1px 5px; border-radius: 4px; color: #ffcdd2; }
  .clean { margin: 0; color: var(--pass); font-size: 12.5px; }
  .note { margin: 0; color: var(--muted); font-size: 12.5px; }
  .hidden { display: none !important; }
</style>
</head>
<body>
<header class="top">
  <div>
    <h1>Eternum Panel &amp; App Shell Sweep Gallery</h1>
    <div class="meta">Target: <strong>${escapeHtml(report.targetLabel || report.target)}</strong> · Generated: ${escapeHtml(report.generatedAt)} · In-Game: ${hudGroups.length} · App Shell: ${shellGroups.length} · Captures: ${report.results.length}</div>
  </div>
  <div class="stats">
    <span class="stat stat--pass">PASS: ${passed}</span>
    <span class="stat stat--fail">FAIL: ${failed}</span>
    ${skipped > 0 ? `<span class="stat">SKIPPED: ${skipped}</span>` : ""}
    <span class="stat">${escapeHtml(devBadgeLabel)}: ${liveCount}</span>
    <span class="stat">Local Lab: ${labCount}</span>
  </div>
</header>
${summaryFailures}
${summarySkipped}
<div class="filters">
  <button type="button" class="active" data-filter="all">All (${allGroups.length})</button>
  <button type="button" data-filter="fail">Failures Only (${allGroups.filter((g) => g.items.some((i) => i.status === "fail")).length})</button>
  <button type="button" data-filter="hud">In-Game HUD (${hudGroups.length})</button>
  <button type="button" data-filter="shell">App Shell (${shellGroups.length})</button>
  <button type="button" data-filter="dev">${escapeHtml(devBadgeLabel)}</button>
  <button type="button" data-filter="lab">Local Lab</button>
</div>
<main id="gallery">${hudSectionHtml}${shellSectionHtml}</main>
<script>
  const buttons = document.querySelectorAll(".filters button");
  const groups = document.querySelectorAll(".panel-group");
  const sections = document.querySelectorAll(".sweep-section");
  buttons.forEach((button) => {
    button.addEventListener("click", () => {
      buttons.forEach((b) => b.classList.remove("active"));
      button.classList.add("active");
      const mode = button.dataset.filter;
      groups.forEach((group) => {
        if (mode === "all") group.classList.remove("hidden");
        else if (mode === "fail") group.classList.toggle("hidden", group.dataset.groupStatus !== "fail");
        else if (mode === "hud" || mode === "shell") group.classList.toggle("hidden", group.dataset.groupSection !== mode);
        else group.classList.toggle("hidden", !(group.dataset.groupSources || "").split(" ").includes(mode));
      });
      sections.forEach((section) => {
        const visibleCount = section.querySelectorAll(".panel-group:not(.hidden)").length;
        section.classList.toggle("hidden", visibleCount === 0);
      });
    });
  });
</script>
</body>
</html>
`;
}

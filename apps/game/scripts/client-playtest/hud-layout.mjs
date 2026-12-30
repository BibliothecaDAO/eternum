import english from "../../../../packages/types/src/words/locales/en.json" with { type: "json" };
import { blocked, completed, failed } from "./evidence.mjs";
import { outlineAcross } from "./outline-row.mjs";

/**
 * The in-game HUD's layout as a page draws it, every mode's, and the one judgement of it: the playtest reads it on a
 * live map (`hud-layout`), the HUD lab's runner on the lab's states (`capture:hud-lab --hud-layout`).
 *
 * Every part the player sees is read, whatever the mode puts in it: each panel, pill, round order, notice and docked
 * sheet the HUD draws (the HUD sheet's elements: .ui-panel, .ui-pill, .ui-bubble, .ui-notice), a part inside another
 * read as that one, a part not drawn (absent, empty, hidden) left out. Each is named for what it says it is. Each
 * part's enabled controls are hit-tested where a player sees them: on the part of each left in view by the page and by
 * every box that scrolls or clips it (a long feed's rows below its fold are not seen, so not tested), a point near each
 * end and at the centre must reach that control, not something drawn over it. The minimap is read by name: a desktop
 * must draw it. Each of the HUD's regions (issue 5067's top bar, holdings column, rail and commands) counts the parts
 * drawn in it.
 */
export const hudLayoutExpression = (phrases) => `JSON.stringify((() => {
  const shown = (element) => {
    if (!element) return null;
    const style = getComputedStyle(element);
    if (style.visibility === "hidden" || style.display === "none") return null;
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 ? rect : null;
  };
  const box = (rect) => ({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom });
  const within = (a, b) => ({
    left: Math.max(a.left, b.left),
    top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right),
    bottom: Math.min(a.bottom, b.bottom),
  });
  const inView = (element) => {
    let seen = within(box(element.getBoundingClientRect()), { left: 0, top: 0, right: innerWidth, bottom: innerHeight });
    for (let holder = element.parentElement; holder; holder = holder.parentElement) {
      const style = getComputedStyle(holder);
      if (style.overflowX !== "visible" || style.overflowY !== "visible") seen = within(seen, holder.getBoundingClientRect());
    }
    return seen.right - seen.left > 6 && seen.bottom > seen.top ? seen : null;
  };
  const PART = ".ui-panel, .ui-pill, .ui-bubble, .ui-notice, [data-kit-sheet], [data-hud-part], [data-hud-popover]";
  const candidates = [...document.querySelectorAll(PART)].filter((element) => shown(element));
  const outermost = candidates.filter((element) => !candidates.some((other) => other !== element && other.contains(element)));
  const nameOf = (element) =>
    element.getAttribute("aria-label") ||
    element.querySelector(".ui-panel__title, .ui-bubble__word")?.textContent.trim() ||
    element.textContent.trim().slice(0, 24) ||
    element.className.split(" ").find((name) => name.startsWith("ui-")) ||
    element.tagName.toLowerCase();
  const parts = {};
  const outlineAcross = ${outlineAcross};
  const covered = [];
  for (const element of outermost) {
    let name = nameOf(element);
    for (let index = 2; parts[name]; index += 1) name = nameOf(element) + " " + index;
    parts[name] = box(shown(element));
    for (const control of element.querySelectorAll("button:not([disabled]), input:not([disabled]), textarea, select, a[href]")) {
      const at = shown(control) && inView(control);
      if (!at) continue;
      const y = (at.top + at.bottom) / 2;
      const whole = control.getBoundingClientRect();
      const outline = outlineAcross(getComputedStyle(control).clipPath, y - whole.top);
      const left = outline ? Math.max(at.left, whole.left + outline.left) : at.left;
      const right = outline ? Math.min(at.right, whole.left + outline.right) : at.right;
      const points = [[left + 3, y], [(left + right) / 2, y], [right - 3, y]];
      const reached = points.every(([x, py]) => {
        const hit = document.elementFromPoint(x, py);
        return hit === control || control.contains(hit);
      });
      if (!reached) covered.push(name + ": " + (control.getAttribute("aria-label") || control.textContent.trim().slice(0, 24)));
    }
  }
  const standsOver = outermost.flatMap((element) => {
    const figures = [...element.querySelectorAll("[data-stands-out]")].map(shown).filter(Boolean);
    const isUnder = (other, figure) => {
      const shared = within(box(figure), box(shown(other)));
      return shared.right - shared.left > 1 && shared.bottom - shared.top > 1;
    };
    return outermost
      .filter((other) => other !== element && figures.some((figure) => isUnder(other, figure)))
      .map((other) => nameOf(element) + " over " + nameOf(other));
  });
  // A part whose content runs past its right edge (a row too long for its card): a box that does not scroll grows its
  // scroll width by what spills out of it, and a scrolling box keeps its own overflow inside.
  const spilled = outermost.filter((element) => element.scrollWidth > element.clientWidth + 1).map(nameOf);
  const unread = [...document.querySelectorAll("[data-cut-words]")].map((words) => words.textContent.trim());
  const minimap = shown(document.querySelector('section[aria-label=${JSON.stringify(phrases["kit.HUD.minimap"])}]'));
  const REGIONS = {
    "top bar": 'header[aria-label=${JSON.stringify(phrases["kit.HUD.gameControls"])}]',
    holdings: "[data-hud-column]:not([data-hud-rail])",
    rail: "[data-hud-rail]",
    commands: "[data-hud-foot]",
  };
  const regions = {};
  for (const [region, selector] of Object.entries(REGIONS)) {
    const homes = [...document.querySelectorAll(selector)].filter((home) => shown(home));
    if (homes.length > 0) regions[region] = outermost.filter((element) => homes.some((home) => home.contains(element))).length;
  }
  return {
    viewport: { width: innerWidth, height: innerHeight },
    frontier: document.documentElement.classList.contains("frontier-hud"),
    parts,
    minimap: minimap ? box(minimap) : null,
    covered,
    spilled,
    unread,
    standsOver,
    regions,
  };
})())`;

/** The desktop width the HUD lays out its left column from (DESKTOP_MIN_PX); narrower is a phone. */
export const DESKTOP_MIN_WIDTH = 1024;
export const HUD_LAYOUT_EXPRESSION = hudLayoutExpression(english);

/** The most parts one region holds: the working limit of things a player keeps in mind at once. */
const MOST_PARTS_IN_A_REGION = 7;

/**
 * A layout is right when some part is drawn and, on a desktop, the minimap; every drawn part lies whole on the page; no
 * two drawn parts lie over each other; no part's content runs past its edge; every control of every part takes its own
 * clicks; and no region holds more than seven parts.
 */
export function judgeHudLayout(layout) {
  const {
    viewport,
    frontier = false,
    parts = {},
    minimap = null,
    covered = [],
    spilled = [],
    unread = [],
    standsOver = [],
    regions = {},
  } = layout ?? {};
  if (!viewport) return blocked("the HUD's layout was not read");
  if (Object.keys(parts).length === 0) return failed("no HUD part drawn", { layout });
  if (viewport.width >= DESKTOP_MIN_WIDTH && !frontier && !minimap) return failed("not drawn: the minimap", { layout });
  const drawn = Object.entries(parts);
  const outside = drawn.filter(
    ([, box]) => box.left < 0 || box.top < 0 || box.right > viewport.width || box.bottom > viewport.height,
  );
  const overlaps = drawn.flatMap(([name, box], index) =>
    drawn
      .slice(index + 1)
      .filter(([, other]) => overlap(box, other))
      .map(([other]) => `${name} over ${other}`),
  );
  const crowded = Object.entries(regions).filter(([, count]) => count > MOST_PARTS_IN_A_REGION);
  const faults = [
    ...(outside.length > 0 ? [`off the page: ${outside.map(([name]) => name).join(", ")}`] : []),
    ...(overlaps.length > 0 ? [`overlapping: ${overlaps.join(", ")}`] : []),
    ...(spilled.length > 0 ? [`content past its edge: ${spilled.join(", ")}`] : []),
    ...(unread.length > 0 ? [`words cut short or broken: ${unread.join(", ")}`] : []),
    ...(standsOver.length > 0 ? [`a figure or number stands over another part: ${standsOver.join(", ")}`] : []),
    ...(covered.length > 0 ? [`covered controls: ${covered.join(", ")}`] : []),
    ...(crowded.length > 0
      ? [`more than seven parts: ${crowded.map(([region, count]) => `${region} (${count})`).join(", ")}`]
      : []),
  ];
  return faults.length > 0 ? failed(faults.join("; "), { layout }) : completed({ layout });
}

/** Two boxes share more than a hairline (a border's pixel). */
const overlap = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;

export const MAP_LEAST_SHARE = 25;

/** The keyboard's share of a phone's height when it is up (a portrait phone's, about 40%), for the map's share above it. */
const KEYBOARD_SHARE = 0.4;

/**
 * How much of the page shows the map, by hit-testing a grid of points 8 CSS px apart: a point shows the map where the map's
 * canvas is the first thing a press there reaches (its labels take no press, so they count as map). Each point that
 * does not names the HUD part over it (a kit part, a frame or a sheet, else the element's own tag and class), and the
 * points over each part are counted. The share above the keyboard reads only the points above it, as a phone with
 * the keyboard up shows them (the page keeps its height: no interactive-widget, so the keyboard covers its foot). A
 * part that takes no press is not seen by the hit test; the HUD draws its surfaces as parts that do.
 */
export const MAP_SHARE_EXPRESSION = `JSON.stringify((() => {
  const STEP = 8;
  const canvas = document.getElementById("main-canvas");
  const PART = ".ui-panel, .ui-pill, .ui-bubble, .ui-notice, [data-kit-sheet], [data-kit-frame], nav, header, aside";
  const BANDS = ["data-hud-top", "data-hud-foot", "data-hud-column", "data-hud-rail"];
  const bandOf = (element) => {
    const band = element.closest(BANDS.map((name) => "[" + name + "]").join(","));
    return band ? BANDS.find((name) => band.hasAttribute(name)).slice("data-hud-".length) : "page";
  };
  const partOf = (element) => {
    const named = element.closest("[aria-label]");
    const part = element.closest(PART);
    if (part && named && part.contains(named)) return named.getAttribute("aria-label");
    if (part) return part.getAttribute("aria-label") || part.querySelector(".ui-panel__title, .ui-bubble__word")?.textContent.trim() || named?.getAttribute("aria-label") || part.className.split(" ").find((name) => name.startsWith("ui-")) || part.tagName.toLowerCase();
    return named?.getAttribute("aria-label") || element.tagName.toLowerCase() + (typeof element.className === "string" && element.className ? "." + element.className.split(" ")[0] : "");
  };
  const nameOf = (element) => bandOf(element) + ": " + partOf(element);
  const keyboardTop = innerHeight * (1 - ${KEYBOARD_SHARE});
  let total = 0, map = 0, aboveKeyboard = 0, mapAboveKeyboard = 0;
  const parts = {};
  for (let y = STEP / 2; y < innerHeight; y += STEP)
    for (let x = STEP / 2; x < innerWidth; x += STEP) {
      const hit = document.elementFromPoint(x, y);
      const onMap = hit !== null && canvas !== null && hit === canvas;
      total += 1;
      if (y < keyboardTop) aboveKeyboard += 1;
      if (onMap) {
        map += 1;
        if (y < keyboardTop) mapAboveKeyboard += 1;
      } else if (hit) {
        const name = nameOf(hit);
        parts[name] = (parts[name] ?? 0) + 1;
      }
    }
  const share = (count) => Math.round((count / total) * 1000) / 10;
  return {
    viewport: { width: innerWidth, height: innerHeight },
    canvas: canvas !== null,
    map: share(map),
    mapAboveKeyboard: Math.round((mapAboveKeyboard / aboveKeyboard) * 1000) / 10,
    parts: Object.fromEntries(Object.entries(parts).sort(([, a], [, b]) => b - a).map(([name, count]) => [name, share(count)])),
  };
})())`;

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { sharedWords } from "@bibliothecadao/types";

import panelRegistry from "../src/ui/features/frontier/hud/panel-registry.json" with { type: "json" };
import {
  createBrowserSession,
  openPageDevTools,
  setViewport,
  touchAt,
  touchAtPhoneWidth,
} from "./client-playtest/browser-session.mjs";
import { startClient } from "./client-playtest/client-server.mjs";
import {
  buildPanelAuditExpression,
  isDimmed,
  judgePanelGeometry,
  KEEP_PAGE_ERRORS,
  normalizeViewportKey,
  renderSweepGalleryHtml,
  SWEEP_VIEWPORTS,
  viewportForm,
} from "./client-playtest/panel-sweep-audit.mjs";
import { boxOfFace, labelFace, labelFaces } from "./client-playtest/map-labels.mjs";
import { createRunOwner } from "./client-playtest/run-owner.mjs";
import { readUntil } from "./client-playtest/wait.mjs";
import { brightnessLeftBehind } from "./client-playtest/window-dimming.mjs";
import { GAME_PLAYABLE, SETTLE_RESET, settledPage } from "./proof-wait.mjs";
import { shopButton } from "./shop-button.mjs";

const SCRIPTS_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_OUT = resolve(SCRIPTS_DIR, "../../../.context/panel-sweep");
export const PANEL_SWEEP_VIEWPORTS = ["desktop", "phone"];

export function panelSweepParts(count) {
  const groups = groupLocalEntries(Object.entries(panelRegistry).map(([id, entry]) => ({ id, ...entry })));
  return Array.from({ length: count }, (_, part) =>
    groups.filter((_, index) => index % count === part).flatMap((group) => group.map(({ id }) => id)),
  );
}

const RENDERER_MODE = "webgpu-force-webgl";
const ROUTE_WAIT_MS = 20_000;
const PLAYABLE_WAIT_MS = 35_000;
const SHEET_WAIT_MS = 6_000;
const TAP_ANSWER_MS = 900;
const PAGE_ANSWER_MS = 5_000;
const WINDOW_FADE_MS = 2_000;
const SITE_MODEL_BELOW_PLATE = 65;
const NEIGHBOUR_RING = [
  [0, -75],
  [70, -40],
  [70, 40],
  [0, 75],
  [-70, 40],
  [-70, -40],
  [105, 0],
  [-105, 0],
  [65, 70],
  [-65, 70],
  [65, -70],
  [-65, -70],
];

const HUD_DRAWN = `document.querySelector('[aria-label="Armies"], [data-frame-bar], [data-frontier-rail]') !== null`;
const SHEET_LABEL = `document.querySelector('[data-kit-sheet]')?.getAttribute('aria-label') ?? null`;
const ARMY_PICKED = `window.__eternumMapSelection?.army != null && document.querySelector("[data-picked-army], [data-kit-sheet]") !== null`;
export function readPanelSweepOptions(argv, callerDir = process.cwd()) {
  let target = "local";
  let baseUrl = null;
  let fallbackBaseUrl = null;
  let profile = null;
  let outDir = DEFAULT_OUT;
  let only = null;
  let viewports = PANEL_SWEEP_VIEWPORTS;
  let allowFailures = false;
  let label = null;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--target") target = argv[++i];
    else if (arg === "--url" || arg === "--base-url") baseUrl = argv[++i]?.replace(/\/$/, "");
    else if (arg === "--fallback-base-url") fallbackBaseUrl = argv[++i]?.replace(/\/$/, "");
    else if (arg === "--profile") profile = resolve(callerDir, argv[++i]);
    else if (arg === "--out") outDir = resolve(callerDir, argv[++i]);
    else if (arg === "--only") only = argv[++i].split(",").filter(Boolean);
    else if (arg === "--viewports") viewports = argv[++i].split(",").filter(Boolean);
    else if (arg === "--label") label = argv[++i];
    else if (arg === "--no-fail") allowFailures = true;
    else throw new Error(`Unknown option: ${arg}`);
  }

  if (target !== "local" && target !== "dev") throw new Error(`--target must be local or dev, got ${target}`);
  if (target === "dev" && !baseUrl) throw new Error("--target dev requires --url <dev-url>");
  const normalizedViewports = [...new Set(viewports.map(normalizeViewportKey))];
  for (const vp of normalizedViewports) {
    if (!SWEEP_VIEWPORTS[vp]) throw new Error(`Unknown viewport: ${vp}`);
  }
  const allIds = Object.keys(panelRegistry);
  if (only) {
    const unknown = only.filter((id) => !panelRegistry[id]);
    if (unknown.length > 0) throw new Error(`Unknown panel ids: ${unknown.join(", ")}`);
  }
  return {
    target,
    baseUrl,
    fallbackBaseUrl,
    profile,
    outDir,
    panelIds: only ?? allIds,
    viewports: normalizedViewports,
    allowFailures,
    label,
  };
}

function waitForPage(browser, expression, timeoutMs) {
  return readUntil(() => browser.read(`JSON.stringify(Boolean(${expression}))`), Boolean, timeoutMs, { everyMs: 120 });
}

function waitForPanelSettled(browser, selector) {
  browser.read(`JSON.stringify(${SETTLE_RESET})`);
  return waitForPage(browser, settledPage("true", selector), SHEET_WAIT_MS);
}

function waitForArmyPicked(browser) {
  return waitForPage(browser, ARMY_PICKED, SHEET_WAIT_MS);
}

function dismissTutorial(browser) {
  browser.read(`JSON.stringify((() => {
    const skip = [...document.querySelectorAll("button")].find((button) =>
      /skip|dismiss|close/i.test((button.getAttribute("aria-label") || button.textContent || "").trim()) &&
      button.closest("[data-tutorial-dock], [data-site-alert-offer]")
    );
    if (skip) { skip.click(); return true; }
    return false;
  })())`);
}

async function waitForPlayableMap(browser) {
  const ready = await readUntil(
    () =>
      browser.read(`JSON.stringify({
        playable: ${GAME_PLAYABLE},
        hasHud: ${HUD_DRAWN},
      })`),
    (state) => Boolean(state?.playable && state?.hasHud),
    PLAYABLE_WAIT_MS,
    { everyMs: 250 },
  );
  if (ready?.hasHud) dismissTutorial(browser);
  return Boolean(ready?.hasHud);
}

async function waitForSelector(browser, selector, timeoutMs = SHEET_WAIT_MS) {
  return waitForPage(
    browser,
    `[...document.querySelectorAll(${JSON.stringify(selector)})].some((el) => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) > 0 && rect.width >= 1 && rect.height >= 1;
    })`,
    timeoutMs,
  );
}

async function closeOpenSurfaces(browser) {
  for (let i = 0; i < 3; i += 1) browser.press("Escape");
  await waitForPage(browser, `document.querySelector("[data-kit-sheet]") === null`, SHEET_WAIT_MS);
}

function clickElementByExpression(browser, matcherJs) {
  const point = browser.read(`JSON.stringify((() => {
    const el = (${matcherJs})();
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;
    return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) };
  })())`);
  if (!point) return false;
  browser.run(["batch", `mouse move ${point.x} ${point.y}`, "mouse down", "mouse up"]);
  return true;
}

async function openArmySheet(browser, viewportKey) {
  await closeOpenSurfaces(browser);
  const picked = clickElementByExpression(
    browser,
    `() => [...document.querySelectorAll('[aria-label="Armies"] button[aria-pressed]')].find((b) => {
      const r = b.getBoundingClientRect();
      return !b.disabled && r.width > 0 && b.getAttribute("aria-label") !== "Deploy";
    })`,
  );
  if (!picked) return false;
  if (viewportForm(viewportKey) === "phone") {
    await waitForArmyPicked(browser);
    const alreadyOpen = await waitForSelector(browser, "[data-kit-sheet]", 600);
    if (!alreadyOpen) {
      clickElementByExpression(
        browser,
        `() => document.querySelector('[data-picked-army] button[aria-label$=": details"], [data-picked-army] button')`,
      );
    }
  }
  return waitForSelector(browser, "[data-kit-sheet]", SHEET_WAIT_MS);
}

async function openRealmSurface(browser, viewportKey) {
  await closeOpenSurfaces(browser);
  if (viewportForm(viewportKey) === "desktop") {
    return waitForSelector(browser, "section[aria-label='Realm']", SHEET_WAIT_MS);
  }
  clickElementByExpression(browser, `() => document.querySelector('[data-frame-realm]')`);
  return waitForSelector(browser, "section[aria-label='Realm']", SHEET_WAIT_MS);
}

async function openPlaceSurface(browser, target, viewportKey, selector) {
  await closeOpenSurfaces(browser);
  if (viewportForm(viewportKey) === "desktop") {
    if (target === "Chat") {
      clickElementByExpression(browser, `() => document.querySelector("[data-chat-strip]")`);
      return waitForSelector(browser, selector, SHEET_WAIT_MS);
    }
    const clicked = clickElementByExpression(
      browser,
      `() => [...document.querySelectorAll('[role="tab"], button')].find((b) => {
        const label = (b.getAttribute("aria-label") || b.textContent || "").trim();
        const r = b.getBoundingClientRect();
        return r.width > 0 && label === ${JSON.stringify(target)};
      })`,
    );
    if (!clicked) {
      try {
        browser.tapPlace(target);
      } catch {
        return false;
      }
    }
  } else {
    try {
      browser.tapPlace(target);
    } catch {
      return false;
    }
  }
  return waitForSelector(browser, selector, SHEET_WAIT_MS);
}

function openUrl(browser, url) {
  browser.run(["open", "about:blank"], { allowFailure: true });
  try {
    browser.run(["open", url]);
  } catch (error) {
    if (!String(error.message).includes("ERR_ABORTED")) throw error;
  }
}

const SEAL_BUTTON = shopButton(sharedWords.ancientSeal);

async function openShopConfirm(browser, viewportKey, selector) {
  if (!(await openShopSheet(browser, viewportKey, "[data-shop-page]"))) return false;
  await waitForSelector(browser, SEAL_BUTTON);
  const asked = clickElementByExpression(
    browser,
    `() => {
      const card = document.querySelector(${JSON.stringify(SEAL_BUTTON)});
      card?.scrollIntoView({ block: "center" });
      return card;
    }`,
  );
  if (!asked || !(await waitForSelector(browser, selector, SHEET_WAIT_MS))) return false;
  return readUntil(() => browser.read(buttonsUnderATap(selector)), Boolean, SHEET_WAIT_MS, { everyMs: 150 });
}

const buttonsUnderATap = (selector) => `JSON.stringify((() => {
  const buttons = [...document.querySelectorAll(${JSON.stringify(`${selector} button`)})];
  return buttons.length > 0 && buttons.every((button) => {
    const { left, top, width, height } = button.getBoundingClientRect();
    const hit = document.elementFromPoint(left + width / 2, top + height / 2);
    return hit !== null && button.contains(hit);
  });
})())`;

async function openShopSheet(browser, viewportKey, selector) {
  await closeOpenSurfaces(browser);
  if (viewportForm(viewportKey) === "desktop") {
    const opened = clickElementByExpression(
      browser,
      `() => document.querySelector('section[aria-label="Realm"] [data-store="fragments"]') ?? [...document.querySelectorAll('section[aria-label="Realm"] button, button')].find((b) => {
        const text = (b.textContent || "").trim();
        const aria = (b.getAttribute("aria-label") || "").trim();
        return b.getBoundingClientRect().width > 0 && (text.includes("Shop") || /^Shop$/i.test(aria));
      })`,
    );
    if (!opened) return false;
  } else {
    browser.tapPlace("Menu");
    await waitForSelector(browser, 'section[aria-label="Menu"]');
    const opened = clickElementByExpression(
      browser,
      `() => [...document.querySelectorAll('section[aria-label="Menu"] button')].find((b) =>
        /Shop/i.test((b.getAttribute("aria-label") || b.textContent || "").trim())
      )`,
    );
    if (!opened) return false;
  }
  return waitForSelector(browser, selector, SHEET_WAIT_MS);
}

async function openDeploySheet(browser, selector) {
  await closeOpenSurfaces(browser);
  const clicked = clickElementByExpression(
    browser,
    `() => [...document.querySelectorAll('[aria-label="Armies"] button, button')].find((b) => {
      const label = (b.getAttribute("aria-label") || b.textContent || "").trim();
      return !b.disabled && b.getBoundingClientRect().width > 0 && label === "Deploy";
    })`,
  );
  if (!clicked) return false;
  return waitForSelector(browser, selector, SHEET_WAIT_MS);
}

async function openTodaySheet(browser, selector) {
  await closeOpenSurfaces(browser);
  const clicked = clickElementByExpression(browser, `() => document.querySelector('button[aria-label="Today"]')`);
  if (!clicked) return false;
  return waitForSelector(browser, selector, SHEET_WAIT_MS);
}

async function openCartSheet(browser, selector) {
  await closeOpenSurfaces(browser);
  if (!clickElementByExpression(browser, `() => document.querySelector("button[data-cart]")`)) return false;
  return waitForSelector(browser, selector, SHEET_WAIT_MS);
}

async function openSpireSheet(browser, viewportKey, selector) {
  const armyOpened = await openArmySheet(browser, viewportKey);
  if (armyOpened) {
    const clickedSpire = clickElementByExpression(
      browser,
      `() => [...document.querySelectorAll('[data-kit-sheet] button')].find((b) =>
        (b.getAttribute("aria-label") || b.textContent || "").trim() === "Spire"
      )`,
    );
    if (clickedSpire) return waitForSelector(browser, selector, SHEET_WAIT_MS);
  }
  const spireViaNeighbor = await openNeighborSheet(browser, { label: "Spire" });
  if (spireViaNeighbor) return waitForSelector(browser, selector, SHEET_WAIT_MS);
  return false;
}

async function pickFirstArmy(browser, selector) {
  await closeOpenSurfaces(browser);
  const picked = clickElementByExpression(
    browser,
    `() => [...document.querySelectorAll('[aria-label="Armies"] button[aria-pressed]')].find((b) =>
      !b.disabled && b.getBoundingClientRect().width > 0 && b.getAttribute("aria-label") !== "Deploy"
    )`,
  );
  if (!picked) return false;
  return waitForSelector(browser, selector, SHEET_WAIT_MS);
}

function plateOffset(browser, selector, belowPlate = SITE_MODEL_BELOW_PLATE) {
  return browser.read(`JSON.stringify((() => {
    const rect = ${boxOfFace(`document.querySelector(${JSON.stringify(selector)})`)};
    if (!rect) return null;
    return [
      Math.round(rect.left + rect.width / 2 - window.innerWidth / 2),
      Math.round(rect.bottom + ${belowPlate} - window.innerHeight / 2),
    ];
  })())`);
}

async function tapPlateUntilSheet(browser, plateSelector, sheetSelector, fallbackOffsets = []) {
  for (const below of [45, 65, 25, 85, 0]) {
    const offset = await readUntil(() => plateOffset(browser, plateSelector, below), Boolean, 1_500, { everyMs: 150 });
    if (!offset) continue;
    browser.tap(offset);
    if (await waitForSelector(browser, sheetSelector, TAP_ANSWER_MS)) return true;
  }
  for (const offset of fallbackOffsets) {
    browser.tap(offset);
    if (await waitForSelector(browser, sheetSelector, TAP_ANSWER_MS)) return true;
  }
  return false;
}

async function openStructureByPlate(browser, entityId, selector) {
  await closeOpenSurfaces(browser);
  const plateSelector = `${labelFace(`structure:${entityId}`)}, ${labelFace(`:${entityId}`, "$=")}`;
  return tapPlateUntilSheet(browser, plateSelector, selector, [
    [0, -40],
    [-35, -35],
    [0, 0],
  ]);
}

async function openEnemyArmy(browser, entityId, selector) {
  await pickFirstArmy(browser, "[data-picked-army], [data-kit-sheet]");
  return tapPlateUntilSheet(browser, labelFace(`army:${entityId}`), selector);
}

async function openDeepSite(browser, selector) {
  await closeOpenSurfaces(browser);
  return tapPlateUntilSheet(browser, labelFaces("deep-site"), selector, [
    [0, 0],
    [0, 30],
    [0, -30],
  ]);
}

async function openNeighborSheet(browser, { label, anySheet }) {
  await closeOpenSurfaces(browser);
  const selectArmy = () =>
    clickElementByExpression(
      browser,
      `() => [...document.querySelectorAll('[aria-label="Armies"] button[aria-pressed]')].find((b) =>
        !b.disabled && b.getBoundingClientRect().width > 0 && b.getAttribute("aria-label") !== "Deploy"
      )`,
    );
  selectArmy();
  await waitForArmyPicked(browser);
  const armyLabel = browser.read(`JSON.stringify(${SHEET_LABEL})`);
  const armyOffset = await readUntil(() => plateOffset(browser, labelFaces("army")), Boolean, SHEET_WAIT_MS, {
    everyMs: 200,
  });
  if (!armyOffset) return false;
  for (const [dx, dy] of NEIGHBOUR_RING) {
    browser.tap([armyOffset[0] + dx, armyOffset[1] + dy]);
    const openLabel = await readUntil(
      () => browser.read(`JSON.stringify(${SHEET_LABEL})`),
      (shown) => shown !== armyLabel,
      TAP_ANSWER_MS,
      { everyMs: 120 },
    );
    if (!openLabel || openLabel === armyLabel) {
      if (!openLabel) {
        selectArmy();
        await waitForArmyPicked(browser);
      }
      continue;
    }
    if (label && openLabel === label) return true;
    if (anySheet) return true;
    selectArmy();
    await waitForArmyPicked(browser);
  }
  return false;
}

async function openReinforceSheet(browser, devTools, viewportKey, selector) {
  await closeOpenSurfaces(browser);
  const realmOffset = await readUntil(() => plateOffset(browser, labelFace("structure:7")), Boolean, SHEET_WAIT_MS, {
    everyMs: 200,
  });
  const armyOffset = await readUntil(() => plateOffset(browser, labelFaces("army")), Boolean, SHEET_WAIT_MS, {
    everyMs: 200,
  });
  if (!realmOffset || !armyOffset) return false;
  browser.tap(realmOffset);
  await waitForPage(browser, "window.__eternumMapSelection?.structure?.id === 7", SHEET_WAIT_MS);
  if (viewportForm(viewportKey) === "phone") {
    await touchAt(devTools, armyOffset, 700);
  } else {
    browser.rightClick(armyOffset);
  }
  return waitForSelector(browser, selector, SHEET_WAIT_MS);
}

async function triggerArmyLostSheet(browser, selector) {
  await closeOpenSurfaces(browser);
  const selectArmy = () =>
    clickElementByExpression(
      browser,
      `() => [...document.querySelectorAll('[aria-label="Armies"] button[aria-pressed]')].find((b) =>
        !b.disabled && b.getBoundingClientRect().width > 0 && b.getAttribute("aria-label") !== "Deploy"
      )`,
    );
  selectArmy();
  await waitForArmyPicked(browser);
  const openedSite =
    (await tapPlateUntilSheet(browser, labelFace(":711", "$="), "[data-kit-sheet]", [[70, 0]])) ||
    (await openNeighborSheet(browser, { anySheet: true }));
  if (!openedSite) return false;
  let attacked = clickElementByExpression(
    browser,
    `() => [...document.querySelectorAll('[data-kit-sheet] button')].find((b) =>
      /^Attack\\b/i.test((b.getAttribute("aria-label") || b.textContent || "").trim())
    )`,
  );
  if (!attacked) {
    selectArmy();
    await waitForArmyPicked(browser);
    await tapPlateUntilSheet(browser, labelFace(":711", "$="), "[data-kit-sheet]", [[70, 0]]);
    attacked = clickElementByExpression(
      browser,
      `() => [...document.querySelectorAll('[data-kit-sheet] button')].find((b) =>
        /^Attack\\b/i.test((b.getAttribute("aria-label") || b.textContent || "").trim())
      )`,
    );
  }
  if (!attacked) return false;
  return waitForSelector(browser, selector, SHEET_WAIT_MS);
}

async function performAction(browser, devTools, actionSpec, viewportKey, selector) {
  const { action } = actionSpec;
  if (action === "open-army") return openArmySheet(browser, viewportKey);
  if (action === "open-realm") return openRealmSurface(browser, viewportKey);
  if (action === "open-place") return openPlaceSurface(browser, actionSpec.target, viewportKey, selector);
  if (action === "open-shop") return openShopSheet(browser, viewportKey, selector);
  if (action === "open-shop-confirm") return openShopConfirm(browser, viewportKey, selector);
  if (action === "open-deploy") return openDeploySheet(browser, selector);
  if (action === "open-today") return openTodaySheet(browser, selector);
  if (action === "open-cart") return openCartSheet(browser, selector);
  if (action === "open-spire") return openSpireSheet(browser, viewportKey, selector);
  if (action === "pick-army") return pickFirstArmy(browser, selector);
  if (action === "open-structure") return openStructureByPlate(browser, actionSpec.entityId, selector);
  if (action === "open-enemy-army") return openEnemyArmy(browser, actionSpec.entityId, selector);
  if (action === "open-deep-site") return openDeepSite(browser, selector);
  if (action === "open-neighbor-sheet") return openNeighborSheet(browser, actionSpec);
  if (action === "open-reinforce") return openReinforceSheet(browser, devTools, viewportKey, selector);
  if (action === "trigger-army-lost") return triggerArmyLostSheet(browser, selector);
  return false;
}

function buildRouteUrl(baseUrl, targetSpec, viewportKey) {
  const path = viewportForm(viewportKey) === "phone" && targetSpec.phonePath ? targetSpec.phonePath : targetSpec.path;
  return `${baseUrl}${path}`;
}

async function applyViewport(browser, devTools, viewportKey) {
  const vp = SWEEP_VIEWPORTS[viewportKey];
  setViewport(vp);
  browser.run(["set", "viewport", String(vp.width), String(vp.height)]);
  await touchAtPhoneWidth(devTools, vp.width);
}

async function readBrightnessLeft(browser, selector, { covering, panel, viewport }, openShot) {
  const { rect } = covering.close;
  const at = `${Math.round(rect.left + rect.width / 2)} ${Math.round(rect.top + rect.height / 2)}`;
  browser.run(["batch", `mouse move ${at}`, "mouse down", "mouse up"]);
  if (!(await waitForPage(browser, `document.querySelector(${JSON.stringify(selector)}) === null`, SHEET_WAIT_MS)))
    return null;
  const closedShot = openShot.replace(/\.jpg$/, "-closed.jpg");
  return readUntil(
    () => {
      browser.screenshot(closedShot);
      return brightnessLeftBehind(openShot, closedShot, panel.rect, viewport);
    },
    isDimmed,
    WINDOW_FADE_MS,
    { everyMs: 100 },
  );
}

async function captureAndAudit(browser, entry, viewportKey, source, outDir) {
  const snapshot = browser.read(buildPanelAuditExpression(entry.selector));
  const fileName = `${entry.id}-${viewportKey}.jpg`;
  const filePath = join(outDir, fileName);
  browser.screenshot(filePath);
  if (snapshot?.covering?.close)
    snapshot.covering.brightnessLeft = await readBrightnessLeft(browser, entry.selector, snapshot, filePath);
  const judged = judgePanelGeometry(snapshot, { category: entry.category });
  return {
    id: entry.id,
    label: entry.label,
    category: entry.category,
    viewport: viewportKey,
    source,
    status: judged.ok ? "pass" : "fail",
    screenshot: fileName,
    failures: judged.failures,
    panelRect: snapshot?.panel?.rect ?? null,
    controlCount: snapshot?.controls?.length ?? 0,
  };
}

function groupLocalEntries(entries) {
  const groups = new Map();
  for (const entry of entries) {
    const key = entry.local.kind === "lab-game" ? `lab-game:${entry.local.scenario}` : `route:${entry.id}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  }
  return [...groups.values()];
}

function recordMissingPanel(browser, entry, viewportKey, source, outDir, reason) {
  const fileName = `${entry.id}-${viewportKey}.jpg`;
  const filePath = join(outDir, fileName);
  browser.screenshot(filePath);
  return {
    id: entry.id,
    label: entry.label,
    category: entry.category,
    viewport: viewportKey,
    source,
    status: "fail",
    screenshot: fileName,
    failures: [{ kind: "missing-panel", message: reason }],
    panelRect: null,
    controlCount: 0,
  };
}

function recordSkippedPanel(entry, viewportKey, note) {
  return {
    id: entry.id,
    label: entry.label,
    category: entry.category,
    viewport: viewportKey,
    source: "dev",
    status: "skipped",
    screenshot: null,
    note,
    failures: [],
    panelRect: null,
    controlCount: 0,
  };
}

class PageStopped extends Error {}

function pageAnswers(devTools) {
  let answered = false;
  const hear = () => (answered = true);
  void devTools
    .send("Runtime.evaluate", {
      expression: "new Promise((drawn) => requestAnimationFrame(drawn))",
      awaitPromise: true,
    })
    .then(hear, hear);
  return readUntil(() => answered, Boolean, PAGE_ANSWER_MS, { everyMs: 10 });
}

const recordStoppedPage = (entry, viewportKey, source) => ({
  id: entry.id,
  label: entry.label,
  category: entry.category,
  viewport: viewportKey,
  source,
  status: "fail",
  screenshot: null,
  failures: [
    {
      kind: "page-stopped",
      message: `The page stopped answering at ${entry.label}: no surface after it was looked at`,
    },
  ],
  panelRect: null,
  controlCount: 0,
});

async function visitSurface({ devTools, viewportKey, results }, entry, source, visit) {
  const visited = await visit().then(
    (result) => ({ result }),
    (error) => ({ error }),
  );
  if (!(await pageAnswers(devTools))) {
    results.push(recordStoppedPage(entry, viewportKey, source));
    throw new PageStopped();
  }
  if (visited.error) throw visited.error;
  if (visited.result) results.push(visited.result);
}

async function auditOpened({ browser, viewportKey, outDir }, entry, source) {
  if (entry.id !== "army-lost") await waitForPanelSettled(browser, entry.selector);
  return captureAndAudit(browser, entry, viewportKey, source, outDir);
}

const recordMissing = ({ browser, viewportKey, outDir }, entry, source, reason) =>
  recordMissingPanel(browser, entry, viewportKey, source, outDir, reason);

async function openRoute({ browser, viewportKey }, entry, baseUrl, targetSpec) {
  const url = buildRouteUrl(baseUrl, targetSpec, viewportKey);
  const waitTarget = entry.waitFor ?? entry.selector;
  openUrl(browser, url);
  const opened = await waitForSelector(browser, waitTarget, ROUTE_WAIT_MS);
  return { opened, reason: `Expected route selector "${waitTarget}" did not render at ${url}` };
}

async function sweepLocalViewport(sweep, { baseUrl, entries }) {
  const { browser, devTools, viewportKey } = sweep;
  await applyViewport(browser, devTools, viewportKey);
  for (const group of groupLocalEntries(entries)) {
    const lead = group[0];
    if (lead.local.kind === "route") {
      await visitSurface(sweep, lead, "lab", async () => {
        const { opened, reason } = await openRoute(sweep, lead, baseUrl, lead.local);
        return opened ? auditOpened(sweep, lead, "lab") : recordMissing(sweep, lead, "lab", reason);
      });
      continue;
    }
    const { scenario } = lead.local;
    openUrl(browser, `${baseUrl}/lab/game?scenario=${encodeURIComponent(scenario)}&rendererMode=${RENDERER_MODE}`);
    const playable = await waitForPlayableMap(browser);
    for (const entry of group) {
      await visitSurface(sweep, entry, "lab", async () => {
        if (!playable)
          return recordMissing(sweep, entry, "lab", `Lab scenario "${scenario}" did not reach playable map`);
        const opened = await performAction(browser, devTools, entry.local, viewportKey, entry.selector);
        return opened
          ? auditOpened(sweep, entry, "lab")
          : recordMissing(sweep, entry, "lab", `Action "${entry.local.action}" did not open ${entry.label}`);
      });
    }
  }
}

async function enterDevGameIfNeeded(browser, devUrl) {
  openUrl(browser, devUrl);
  await waitForPage(
    browser,
    `document.querySelector("[data-surface='shell'], html[data-screen-holder='place']") !== null || ${HUD_DRAWN}`,
    ROUTE_WAIT_MS,
  );
  const onMap = await readUntil(
    () =>
      browser.read(`JSON.stringify({
        inGame: /\\/g\\/[^/]+\\/[^/]+\\/(map|hex)/.test(location.pathname),
        hasHud: ${HUD_DRAWN},
      })`),
    (s) => Boolean(s?.inGame && s?.hasHud),
    6_000,
    { everyMs: 250 },
  );
  if (onMap?.hasHud) {
    dismissTutorial(browser);
    return true;
  }
  clickElementByExpression(
    browser,
    `() => [...document.querySelectorAll('a, button')].find((el) =>
      /^(Resume|Play|Watch|Spectate|Enter)\\b/i.test((el.getAttribute("aria-label") || el.textContent || "").trim()) &&
      el.getBoundingClientRect().width > 0
    )`,
  );
  return waitForPlayableMap(browser);
}

async function sweepDevViewport(sweep, { devUrl, fallbackBaseUrl, entries }) {
  const { browser, devTools, viewportKey, results } = sweep;
  await applyViewport(browser, devTools, viewportKey);
  const routeEntries = entries.filter((e) => e.dev.kind === "route");
  const hudEntries = entries.filter((e) => e.dev.kind !== "route" && e.dev.action !== "lab-only");
  const fallbackEntries = entries.filter((e) => e.dev.action === "lab-only");
  const fallBackOrMissing = (entry, reason) => {
    if (!fallbackBaseUrl) return recordMissing(sweep, entry, "dev", reason);
    fallbackEntries.push(entry);
    return null;
  };

  for (const entry of routeEntries) {
    await visitSurface(sweep, entry, "dev", async () => {
      const { opened, reason } = await openRoute(sweep, entry, devUrl, entry.dev);
      return opened ? auditOpened(sweep, entry, "dev") : fallBackOrMissing(entry, reason);
    });
  }

  const entered = hudEntries.length > 0 && (await enterDevGameIfNeeded(browser, devUrl));
  for (const entry of hudEntries) {
    await visitSurface(sweep, entry, "dev", async () => {
      if (!entered) return fallBackOrMissing(entry, `Could not enter live game at ${devUrl}`);
      const opened = await performAction(browser, devTools, entry.dev, viewportKey, entry.selector);
      return opened
        ? auditOpened(sweep, entry, "dev")
        : fallBackOrMissing(entry, `Action "${entry.dev.action}" did not open ${entry.label} on live dev`);
    });
  }

  if (fallbackEntries.length === 0) return;
  if (fallbackBaseUrl) {
    await sweepLocalViewport(sweep, { baseUrl: fallbackBaseUrl, entries: fallbackEntries });
    return;
  }
  for (const entry of fallbackEntries) {
    results.push(
      recordSkippedPanel(entry, viewportKey, "Requires local lab fallback (--fallback-base-url) for this state"),
    );
  }
}

export async function runPanelSweep(options) {
  mkdirSync(options.outDir, { recursive: true });
  const owner = createRunOwner();
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => owner.cancel(signal));

  const tempProfile = options.profile ? null : join(options.outDir, ".sweep-profile");
  const profileDir = options.profile ?? tempProfile;
  mkdirSync(profileDir, { recursive: true });

  const selectedEntries = options.panelIds.map((id) => ({ id, ...panelRegistry[id] }));
  const allResults = [];
  let browser = null;
  let devTools = null;

  try {
    let baseUrl = options.baseUrl;
    if (options.target === "local" && !baseUrl) {
      const client = await startClient({ owner, runDir: options.outDir });
      baseUrl = client.baseUrl;
    }

    const sessionName = `panel-sweep-${process.pid}-${Date.now().toString(36)}`;
    browser = createBrowserSession(sessionName, { profile: profileDir, headed: false });
    browser.run(["open", "about:blank"]);
    devTools = await openPageDevTools(browser);
    await devTools.send("Page.addScriptToEvaluateOnNewDocument", { source: KEEP_PAGE_ERRORS });

    for (const viewportKey of options.viewports) {
      const form = viewportForm(viewportKey);
      const vpEntries = selectedEntries.filter((entry) => entry.viewports.includes(form));
      const sweep = { browser, devTools, viewportKey, outDir: options.outDir, results: allResults };
      if (options.target === "local") {
        await sweepLocalViewport(sweep, { baseUrl, entries: vpEntries });
      } else {
        await sweepDevViewport(sweep, {
          devUrl: baseUrl,
          fallbackBaseUrl: options.fallbackBaseUrl,
          entries: vpEntries,
        });
      }
    }
  } catch (error) {
    if (!(error instanceof PageStopped)) throw error;
  } finally {
    try {
      devTools?.close();
    } catch {
      void 0;
    }
    try {
      browser?.close();
    } catch {
      void 0;
    }
    if (tempProfile) rmSync(tempProfile, { recursive: true, force: true });
    await owner.releaseAll();
  }

  const orderIndex = new Map(options.panelIds.map((id, idx) => [id, idx]));
  const vpOrder = new Map(options.viewports.map((vp, idx) => [vp, idx]));
  allResults.sort((a, b) => {
    const diff = (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0);
    if (diff !== 0) return diff;
    return (vpOrder.get(a.viewport) ?? 0) - (vpOrder.get(b.viewport) ?? 0);
  });

  const failures = allResults.filter((r) => r.status === "fail");
  const skipped = allResults.filter((r) => r.status === "skipped");
  const report = {
    ok: failures.length === 0 && skipped.length === 0,
    target: options.target,
    targetLabel: options.label ?? (options.target === "dev" ? `Live Dev (${options.baseUrl})` : "Local Client Lab"),
    devBadgeLabel: options.label ? `${options.label} Live` : "Live Dev",
    generatedAt: new Date().toISOString(),
    viewports: options.viewports,
    total: allResults.length,
    passed: allResults.filter((r) => r.status === "pass").length,
    failed: failures.length,
    skipped: skipped.length,
    results: allResults,
  };

  writeFileSync(join(options.outDir, "sweep.json"), `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(join(options.outDir, "index.html"), renderSweepGalleryHtml(report));

  console.log(
    JSON.stringify(
      {
        outDir: options.outDir,
        ok: report.ok,
        passed: report.passed,
        failed: report.failed,
        skipped: report.skipped,
        failingPanels: failures.map((f) => `${f.id}@${f.viewport}: ${f.failures.map((x) => x.message).join("; ")}`),
        skippedPanels: skipped.map((s) => `${s.id}@${s.viewport}: ${s.note}`),
      },
      null,
      2,
    ),
  );
  return report;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const options = readPanelSweepOptions(process.argv.slice(2), process.env.INIT_CWD ?? process.cwd());
  const report = await runPanelSweep(options);
  process.exitCode = report.ok || options.allowFailures ? 0 : 1;
}

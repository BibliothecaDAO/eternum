import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { TYPE, VIEW_STYLE } from "@/three/ui/ui-kit";
import { column, text } from "@/three/ui/ui-node";
import { UiView } from "@/three/ui/ui-view";

import {
  buildPanelAuditExpression,
  judgePanelGeometry,
  KEEP_PAGE_ERRORS,
} from "../../../../../scripts/client-playtest/panel-sweep-audit.mjs";

const setRect = (element: Element, left: number, top: number, width: number, height: number) => {
  Object.defineProperty(element, "getBoundingClientRect", {
    configurable: true,
    value: () => ({
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      x: left,
      y: top,
      toJSON: () => ({}),
    }),
  });
};

const setMetrics = (
  element: Element,
  {
    clientWidth,
    scrollWidth,
    clientHeight,
    scrollHeight,
  }: { clientWidth: number; scrollWidth: number; clientHeight: number; scrollHeight: number },
) => {
  Object.defineProperty(element, "clientWidth", { configurable: true, value: clientWidth });
  Object.defineProperty(element, "scrollWidth", { configurable: true, value: scrollWidth });
  Object.defineProperty(element, "clientHeight", { configurable: true, value: clientHeight });
  Object.defineProperty(element, "scrollHeight", { configurable: true, value: scrollHeight });
};

const collect = (selector: string) => {
  const run = new Function(`return ${buildPanelAuditExpression(selector)};`);
  return JSON.parse(run() as string);
};

const frontmostAt = (x: number, y: number): Element | null =>
  [...document.body.querySelectorAll("*")].findLast((element) => {
    const { left, top, right, bottom } = element.getBoundingClientRect();
    return !element.closest("[inert]") && x >= left && x < right && y >= top && y < bottom;
  }) ?? null;

beforeEach(() => {
  Object.defineProperty(document, "elementFromPoint", { configurable: true, value: frontmostAt });
});

afterEach(() => {
  document.body.innerHTML = "";
  Reflect.deleteProperty(document, "elementFromPoint");
});

describe("panel sweep in-browser collector", () => {
  it("fails the panel shown when the page threw or left a promise refused, and not the next one", () => {
    document.body.innerHTML = `<section aria-label="Settings"></section>`;
    setRect(document.querySelector("section")!, 0, 0, 340, 260);
    new Function(KEEP_PAGE_ERRORS)();
    window.dispatchEvent(new ErrorEvent("error", { message: "the window broke" }));
    window.dispatchEvent(Object.assign(new Event("unhandledrejection"), { reason: "the read was refused" }));
    expect(judgePanelGeometry(collect("section")).failures).toEqual([
      { kind: "page-error", message: "the window broke" },
      { kind: "page-error", message: "the read was refused" },
    ]);
    expect(judgePanelGeometry(collect("section"))).toEqual({ ok: true, failures: [] });
  });

  it("fails a surface while a part of the map's labels takes a press, and passes once the map gets it", () => {
    document.body.innerHTML = `
      <section aria-label="Settings"></section>
      <div data-game-layer="labels" style="pointer-events: none"><b style="pointer-events: auto">Knights</b></div>
    `;
    setRect(document.querySelector("section")!, 0, 0, 340, 260);
    expect(judgePanelGeometry(collect("section")).failures).toEqual([
      { kind: "label-takes-press", message: "A press meant for the map lands on its labels: Knights" },
    ]);
    document.querySelector("b")!.style.pointerEvents = "none";
    expect(judgePanelGeometry(collect("section"))).toEqual({ ok: true, failures: [] });
  });

  it("collects overlapping Oath sockets and Use Refill in the Army footer and fails", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 900 });
    document.body.innerHTML = `
      <section data-kit-sheet="" aria-label="1,498 Knights">
        <div class="ui-window__foot">
          <div class="ui-actions__note">
            <div data-oath-slots="4" aria-label="Oath slots">
              <button type="button" aria-label="Oath slot 1">+</button>
            </div>
          </div>
          <span class="army-foot__verbs">
            <button type="button" data-held-item="StaminaRefill" data-held-item-press="use">Use Refill</button>
            <button type="button" aria-label="Remove">X</button>
          </span>
        </div>
      </section>
    `;
    const sheet = document.querySelector("[data-kit-sheet]")!;
    const foot = document.querySelector(".ui-window__foot")!;
    const note = document.querySelector(".ui-actions__note")!;
    const oaths = document.querySelector("[data-oath-slots]")!;
    const openSlot = document.querySelector("[data-oath-slots] button")!;
    const verbs = document.querySelector(".army-foot__verbs")!;
    const refill = document.querySelector("[data-held-item=StaminaRefill][data-held-item-press=use]")!;
    const remove = document.querySelector('button[aria-label="Remove"]')!;

    setRect(sheet, 1080, 120, 340, 260);
    setRect(foot, 1080, 320, 340, 60);
    setRect(note, 1096, 332, 156, 36);
    setRect(oaths, 1096, 332, 156, 36);
    setRect(openSlot, 1096, 332, 36, 36);
    setRect(verbs, 1210, 332, 200, 36);
    setRect(refill, 1210, 332, 160, 36);
    setRect(remove, 1378, 332, 32, 36);

    const snapshot = collect("[data-kit-sheet]");
    expect(snapshot.found).toBe(true);
    expect(snapshot.controls.length).toBeGreaterThanOrEqual(3);
    const verdict = judgePanelGeometry(snapshot);
    expect(verdict.ok).toBe(false);
    expect(verdict.failures.some((f: { kind: string }) => f.kind === "control-overlap")).toBe(true);
  });

  it.each([
    { opacity: "1", kinds: ["clipped-x"] },
    { opacity: "0", kinds: [] },
  ])("judges a cut word by whether its page draws it: opacity $opacity", ({ opacity, kinds }) => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 900 });
    document.body.innerHTML = `
      <section data-kit-sheet="" aria-label="Season">
        <div id="page" style="opacity: ${opacity}"><span id="word" style="overflow: hidden">Glory</span></div>
      </section>
    `;
    setRect(document.querySelector("[data-kit-sheet]")!, 1080, 120, 340, 300);
    setRect(document.querySelector("#page")!, 1080, 120, 340, 300);
    setRect(document.querySelector("#word")!, 1096, 140, 40, 20);
    setMetrics(document.querySelector("#word")!, {
      clientWidth: 40,
      scrollWidth: 90,
      clientHeight: 20,
      scrollHeight: 20,
    });

    const verdict = judgePanelGeometry(collect("[data-kit-sheet]"));
    expect(verdict.failures.map((f: { kind: string }) => f.kind)).toEqual(kinds);
  });

  it("fails a word a page drawn as one scene shortens, though its unseen element holds all of it", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 844 });
    giveTestPageAnInterfaceSurface();
    const page = document.createElement("section");
    page.dataset.kitSheet = "";
    document.body.append(page);
    setRect(page, 0, 0, 390, 300);
    const view = new UiView(page, VIEW_STYLE);
    const words = (word: string, options = {}) => text(word, TYPE.label, [1, 1, 1, 1], { lines: 1, ...options });
    view.show(() =>
      column(
        [
          column([words("Gems"), words("Gather gems"), words("Ada Lovelace", { writtenByPlayer: true })], {
            width: 60,
          }),
        ],
        {
          align: "start",
        },
      ),
    );
    const { failures } = judgePanelGeometry(collect("[data-kit-sheet]"));
    view.dispose();
    expect(failures.map(({ kind, label }: { kind: string; label: string }) => [kind, label])).toEqual([
      ["cut-words", "Gather gems"],
    ]);
  });

  it("collects clipped buttons and container spillover while allowing intentional ellipsis", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 900 });
    document.body.innerHTML = `
      <section data-kit-sheet="" aria-label="Shop">
        <span id="ellipsis" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">Long title</span>
        <button id="clipped" type="button" style="overflow: hidden;">Buy Welcome Pack Now</button>
        <button id="spilled" type="button">Outside</button>
      </section>
    `;
    const sheet = document.querySelector("[data-kit-sheet]")!;
    const ellipsis = document.querySelector("#ellipsis")!;
    const clipped = document.querySelector("#clipped")!;
    const spilled = document.querySelector("#spilled")!;

    setRect(sheet, 1080, 120, 340, 300);
    setRect(ellipsis, 1096, 140, 120, 20);
    setMetrics(ellipsis, { clientWidth: 120, scrollWidth: 200, clientHeight: 20, scrollHeight: 20 });
    setRect(clipped, 1096, 180, 140, 36);
    setMetrics(clipped, { clientWidth: 140, scrollWidth: 210, clientHeight: 36, scrollHeight: 36 });
    setRect(spilled, 1390, 240, 80, 36);
    setMetrics(spilled, { clientWidth: 80, scrollWidth: 80, clientHeight: 36, scrollHeight: 36 });

    const snapshot = collect("[data-kit-sheet]");
    const verdict = judgePanelGeometry(snapshot);
    expect(verdict.ok).toBe(false);
    expect(verdict.failures.map((f: { kind: string }) => f.kind)).toEqual(["clipped-x", "container-overflow"]);
    expect(verdict.failures.some((f: { label?: string }) => f.label === "Long title")).toBe(false);
  });

  it("rejects shell captures that fell through to the lost page's card", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 900 });
    document.body.innerHTML = `
      <div data-surface="shell">
        <main data-band="body">
          <div data-message="lost">Nothing here</div>
        </main>
      </div>
    `;
    const shell = document.querySelector('[data-surface="shell"]')!;
    const main = document.querySelector("main")!;
    const card = document.querySelector('[data-message="lost"]')!;
    setRect(shell, 0, 0, 1440, 900);
    setRect(main, 0, 64, 1440, 836);
    setRect(card, 400, 200, 640, 300);

    const snapshot = collect('[data-surface="shell"]');
    expect(snapshot.notFound).toBe(true);
    const verdict = judgePanelGeometry(snapshot, { category: "shell-page" });
    expect(verdict.ok).toBe(false);
    expect(verdict.failures[0].kind).toBe("not-found-page");
  });

  it("collects li > button cards in a card grid and fails on unequal row heights", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 900 });
    document.body.innerHTML = `
      <div data-surface="shell">
        <ul class="cosmetics__cards" data-shelf="locked" style="display: grid;">
          <li><button type="button" id="card-a">Card A</button></li>
          <li><button type="button" id="card-b">Card B</button></li>
        </ul>
      </div>
    `;
    const shell = document.querySelector('[data-surface="shell"]')!;
    const grid = document.querySelector("ul")!;
    const [liA, liB] = [...document.querySelectorAll("li")];
    const cardA = document.querySelector("#card-a")!;
    const cardB = document.querySelector("#card-b")!;

    setRect(shell, 0, 0, 1440, 900);
    setRect(grid, 520, 420, 772, 198.2);
    setRect(liA, 520, 420, 380, 198.2);
    setRect(liB, 912, 420, 380, 198.2);
    setRect(cardA, 520, 420, 380, 198.2);
    setRect(cardB, 912, 420, 380, 175.8);

    const unequal = judgePanelGeometry(collect('[data-surface="shell"]'), { category: "shell-page" });
    expect(unequal.ok).toBe(false);
    expect(unequal.failures[0]).toMatchObject({
      kind: "card-grid-unequal-height",
      grid: "cosmetics__cards[data-shelf=locked]",
      diffPx: 22.4,
    });

    setRect(cardB, 912, 420, 380, 198.2);
    const equal = judgePanelGeometry(collect('[data-surface="shell"]'), { category: "shell-page" });
    expect(equal).toEqual({ ok: true, failures: [] });
  });

  it("collects tablet dead void, undersized Today drop, and uneven Menu rows", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 820 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 1180 });
    document.body.innerHTML = `
      <div data-hud-form="tablet">
        <section class="ui-frame" aria-label="Research">
          <div class="ui-frame__body">
            <button type="button">Node A</button>
          </div>
        </section>
      </div>
    `;
    const research = document.querySelector("section[aria-label='Research']")!;
    const body = document.querySelector(".ui-frame__body")!;
    const node = document.querySelector("section[aria-label='Research'] button")!;
    setRect(research, 8, 250, 804, 850);
    setRect(body, 8, 300, 804, 740);
    setMetrics(body, { clientWidth: 804, scrollWidth: 804, clientHeight: 740, scrollHeight: 740 });
    setRect(node, 24, 320, 220, 80);

    const voidVerdict = judgePanelGeometry(collect("section[aria-label='Research']"));
    expect(voidVerdict.ok).toBe(false);
    expect(voidVerdict.failures[0].kind).toBe("tablet-dead-void");

    document.body.innerHTML = `
      <div data-hud-form="tablet">
        <section class="ui-frame" aria-label="Menu">
          <div class="ui-frame__body">
            <button type="button" data-menu-tile>1</button>
            <button type="button" data-menu-tile>2</button>
            <button type="button" data-menu-tile>3</button>
            <button type="button" data-menu-tile>4</button>
            <button type="button" data-menu-tile>5</button>
          </div>
        </section>
      </div>
    `;
    const menu = document.querySelector("section[aria-label='Menu']")!;
    const menuBody = document.querySelector(".ui-frame__body")!;
    const tiles = [...document.querySelectorAll("[data-menu-tile]")];
    setRect(menu, 8, 860, 804, 240);
    setRect(menuBody, 8, 910, 804, 180);
    setMetrics(menuBody, { clientWidth: 804, scrollWidth: 804, clientHeight: 180, scrollHeight: 180 });
    tiles.forEach((tile, idx) => {
      const row = idx < 3 ? 0 : 1;
      const col = idx < 3 ? idx : idx - 3;
      setRect(tile, 20 + col * 250, 920 + row * 80, 240, 72);
    });

    const menuVerdict = judgePanelGeometry(collect("section[aria-label='Menu']"));
    expect(menuVerdict.ok).toBe(false);
    expect(menuVerdict.failures[0].kind).toBe("tablet-uneven-menu");

    document.body.innerHTML = `
      <div data-hud-form="tablet">
        <div data-map-band style="display: none;"></div>
        <section class="ui-frame" aria-label="Research">
          <div class="ui-frame__body">
            <button type="button">Node A</button>
          </div>
        </section>
      </div>
    `;
    const compactResearch = document.querySelector("section[aria-label='Research']")!;
    const compactBody = document.querySelector(".ui-frame__body")!;
    const compactNode = document.querySelector("section[aria-label='Research'] button")!;
    setRect(compactResearch, 8, 660, 804, 440);
    setRect(compactBody, 8, 700, 804, 380);
    setMetrics(compactBody, { clientWidth: 804, scrollWidth: 804, clientHeight: 380, scrollHeight: 380 });
    setRect(compactNode, 24, 720, 220, 320);

    const hiddenMapVerdict = judgePanelGeometry(collect("section[aria-label='Research']"));
    expect(hiddenMapVerdict.ok).toBe(false);
    expect(hiddenMapVerdict.failures[0].kind).toBe("tablet-hidden-map-band");
  });

  it("collects B4 wrapped Oath slots, bottom tab bar spill, truncated primary buttons, clipped rows, and off-screen tooltips", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 360 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 740 });
    document.body.innerHTML = `
      <section data-picked-army="1,498 Knights" aria-label="Army Tray">
        <div data-oath-slots="5" aria-label="5 Oath slots">
          <span class="oath-socket" aria-label="Enlightenment">E</span>
          <button type="button" class="oath-socket" aria-label="Open">+</button>
          <span class="oath-socket" aria-label="Locked 1">L</span>
          <span class="oath-socket" aria-label="Locked 2">L</span>
          <span class="oath-socket" aria-label="Locked 3">L</span>
        </div>
        <button id="primary-clip" type="button">Continue with Google</button>
        <div id="clip-box" style="overflow: hidden;">
          <button id="dropped-row" type="button">Lore row</button>
        </div>
      </section>
      <nav aria-label="Places" class="frontier-tab-bar">Places</nav>
      <div role="tooltip" id="tip-offscreen">Offscreen tip</div>
      <div data-popover-panel="quick-attack" id="popover-offscreen">Forecast</div>
    `;
    const tray = document.querySelector("[data-picked-army]")!;
    const strip = document.querySelector("[data-oath-slots]")!;
    const slots = [...strip.children];
    const primaryClip = document.querySelector("#primary-clip")!;
    const clipBox = document.querySelector("#clip-box")!;
    const droppedRow = document.querySelector("#dropped-row")!;
    const tabBar = document.querySelector(".frontier-tab-bar")!;
    const tip = document.querySelector("#tip-offscreen")!;
    const popover = document.querySelector("#popover-offscreen")!;

    setRect(tray, 8, 504, 344, 162);
    setRect(strip, 20, 560, 36, 196);
    slots.forEach((slot, i) => setRect(slot, 20, 560 + i * 40, 36, 36));
    setRect(primaryClip, 140, 560, 140, 36);
    setMetrics(primaryClip, { clientWidth: 140, scrollWidth: 185, clientHeight: 36, scrollHeight: 36 });
    setRect(clipBox, 140, 600, 140, 20);
    setRect(droppedRow, 140, 630, 140, 36);
    setRect(tabBar, 8, 672, 344, 60);
    setRect(tip, 290, 480, 120, 28);
    setRect(popover, 280, 200, 120, 140);

    const verdict = judgePanelGeometry(collect("[data-picked-army]"));
    expect(verdict.ok).toBe(false);
    const kinds = new Set(verdict.failures.map((f: { kind: string }) => f.kind));
    expect(kinds.has("strip-wrapped")).toBe(true);
    expect(kinds.has("tab-bar-overlap")).toBe(true);
    expect(kinds.has("clipped-x")).toBe(true);
    expect(kinds.has("clipped-interactive")).toBe(true);
    expect(verdict.failures.filter((f: { kind: string }) => f.kind === "floating-overflow")).toHaveLength(2);
  });

  it("allows scrollable controls clipped by overflow-y: auto above the tab bar and fullscreen overlay-sheet modals", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 844 });
    document.body.innerHTML = `
      <section data-kit-sheet aria-label="Research" style="overflow: hidden;">
        <div id="scroll-body" style="overflow-y: auto;">
          <button id="off-fold" type="button">Supply yard</button>
          <button id="partial-fold" type="button">Notifications</button>
        </div>
      </section>
      <nav aria-label="Places" class="frontier-tab-bar">Places</nav>
    `;
    const sheet = document.querySelector("[data-kit-sheet]")!;
    const body = document.querySelector("#scroll-body")!;
    const offFold = document.querySelector("#off-fold")!;
    const partialFold = document.querySelector("#partial-fold")!;
    const tabBar = document.querySelector(".frontier-tab-bar")!;

    setRect(sheet, 8, 156, 374, 608);
    setRect(body, 8, 220, 374, 544);
    setRect(offFold, 24, 820, 140, 44);
    setRect(partialFold, 24, 740, 140, 64);
    setRect(tabBar, 8, 776, 374, 60);

    const hudVerdict = judgePanelGeometry(collect("[data-kit-sheet]"), { category: "hud-surface" });
    expect(hudVerdict).toEqual({ ok: true, failures: [] });

    setRect(sheet, 0, 0, 390, 844);
    const overlayVerdict = judgePanelGeometry(collect("[data-kit-sheet]"), { category: "overlay-sheet" });
    expect(overlayVerdict).toEqual({ ok: true, failures: [] });
  });

  it("reads what still takes a press behind a window over the tab bar, and whether its close does", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 844 });
    document.body.innerHTML = `
      <main><button type="button">Behind</button><nav aria-label="Places">Places</nav></main>
      <div id="layer"><section aria-label="Letters"><button type="button" aria-label="Close"></button></section></div>
      <aside></aside>
    `;
    const [behind, close] = [...document.querySelectorAll("button")];
    setRect(behind!, 0, 0, 390, 20);
    setRect(document.querySelector("nav")!, 8, 776, 374, 60);
    setRect(document.querySelector("section")!, 10, 20, 370, 810);
    setRect(close!, 320, 40, 44, 44);
    const covering = () => collect("section").covering;
    expect(covering()).toMatchObject({ takersBehind: ["Behind", "Places"], close: { takesItsPress: true } });

    document.querySelector("main")!.setAttribute("inert", "");
    setRect(document.querySelector("#layer")!, 0, 0, 390, 844);
    expect(covering()).toMatchObject({ takersBehind: [], close: { takesItsPress: true } });

    setRect(document.querySelector("aside")!, 330, 30, 30, 30);
    expect(covering()).toMatchObject({ takersBehind: ["aside"], close: { takesItsPress: false } });
  });

  it("measures RealmCard cells even alongside an absolute LandingDelta and catches a 2.3px mismatch", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 430 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 932 });
    document.body.innerHTML = `
      <section class="frontier-realm-card" aria-label="Realm">
        <ul class="frontier-realm-card__cells" style="display: grid;">
          <li data-store="essence">
            <span id="delta" style="position: absolute;">+100</span>
            <button id="essence-cell" type="button" class="frontier-realm-card__cell">Essence</button>
          </li>
          <li data-store="lords">
            <span id="lords-cell" role="img" class="frontier-realm-card__cell" aria-label="LORDS">LORDS</span>
          </li>
        </ul>
      </section>
    `;
    const card = document.querySelector(".frontier-realm-card")!;
    const grid = document.querySelector(".frontier-realm-card__cells")!;
    const [liA, liB] = [...document.querySelectorAll("li")];
    const delta = document.querySelector("#delta")!;
    const essenceCell = document.querySelector("#essence-cell")!;
    const lordsCell = document.querySelector("#lords-cell")!;

    setRect(card, 8, 60, 414, 180);
    setRect(grid, 18, 120, 394, 80);
    setRect(liA, 18, 120, 197, 78.3);
    setRect(liB, 215, 120, 197, 78.3);
    setRect(delta, 160, 100, 32, 18);
    setRect(essenceCell, 18, 120, 197, 76);
    setRect(lordsCell, 215, 120, 197, 78.3);

    const realmFail = judgePanelGeometry(collect(".frontier-realm-card"));
    expect(realmFail.ok).toBe(false);
    expect(realmFail.failures[0]).toMatchObject({
      kind: "card-grid-unequal-height",
      grid: "frontier-realm-card__cells",
      diffPx: 2.3,
    });

    setRect(essenceCell, 18, 120, 197, 78.3);
    expect(judgePanelGeometry(collect(".frontier-realm-card"))).toEqual({ ok: true, failures: [] });
  });

  it("collects relic-slot tile parts and fails when its words overflow it or run over each other", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 360 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });
    document.body.innerHTML = `
      <section data-kit-sheet="" aria-label="1,000 Knights">
        <div class="relic-dock__grid" style="display: grid;">
          <button type="button" data-relic-slot="Blade" aria-label="Common Blade">
            <span>Blade</span>
            <span>3m</span>
          </button>
        </div>
      </section>
    `;
    const sheet = document.querySelector("[data-kit-sheet]")!;
    const grid = document.querySelector(".relic-dock__grid")!;
    const tile = document.querySelector("[data-relic-slot]")!;
    const [name, duration] = tile.querySelectorAll("span");

    setRect(sheet, 8, 220, 344, 420);
    setRect(grid, 20, 360, 320, 36);
    setRect(tile, 20, 360, 58, 36);
    setRect(name, 24, 376, 50, 13);
    setRect(duration, 40, 384, 18, 18);
    setMetrics(name, { clientWidth: 50, scrollWidth: 34, clientHeight: 13, scrollHeight: 13 });
    setMetrics(duration, { clientWidth: 18, scrollWidth: 18, clientHeight: 18, scrollHeight: 18 });

    const broken = judgePanelGeometry(collect("[data-kit-sheet]"));
    expect(broken.ok).toBe(false);
    expect(broken.failures.some((f: { kind: string }) => f.kind === "tile-content-overflow")).toBe(true);
    expect(broken.failures.some((f: { kind: string }) => f.kind === "tile-content-overlap")).toBe(true);

    setRect(grid, 20, 360, 320, 70);
    setRect(tile, 20, 360, 58, 70);
    setRect(name, 24, 392, 50, 14);
    setRect(duration, 40, 408, 18, 13);
    setMetrics(duration, { clientWidth: 18, scrollWidth: 18, clientHeight: 13, scrollHeight: 13 });

    const clean = judgePanelGeometry(collect("[data-kit-sheet]"));
    expect(clean).toEqual({ ok: true, failures: [] });
  });
});

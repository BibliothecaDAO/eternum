import { afterEach, describe, expect, it } from "vitest";

import {
  buildPanelAuditExpression,
  judgePanelGeometry,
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

afterEach(() => {
  document.body.innerHTML = "";
});

describe("panel sweep in-browser collector", () => {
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
            <button type="button" data-use-stamina-refill="">Use Refill</button>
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
    const refill = document.querySelector("[data-use-stamina-refill]")!;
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

  it("rejects shell captures that fell through to the NotFound / NothingHere state card", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 900 });
    document.body.innerHTML = `
      <div data-surface="shell">
        <main data-band="body">
          <div data-state-card="not-found">Nothing here</div>
        </main>
      </div>
    `;
    const shell = document.querySelector('[data-surface="shell"]')!;
    const main = document.querySelector("main")!;
    const card = document.querySelector('[data-state-card="not-found"]')!;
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
        <ul class="card-grid cosmetics__cards" data-shelf="locked" style="display: grid;">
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
});

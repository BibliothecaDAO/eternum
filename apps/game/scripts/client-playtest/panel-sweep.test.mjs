import { describe, expect, it } from "vitest";

import panelRegistry from "../../src/ui/features/frontier/hud/panel-registry.json" with { type: "json" };
import { readPanelSweepOptions } from "../run-panel-sweep.mjs";
import {
  buildPanelAuditExpression,
  judgePanelGeometry,
  renderSweepGalleryHtml,
  SWEEP_VIEWPORTS,
} from "./panel-sweep-audit.mjs";

const DESKTOP_VIEWPORT = {
  width: SWEEP_VIEWPORTS.desktop.width,
  height: SWEEP_VIEWPORTS.desktop.height,
  scrollWidth: SWEEP_VIEWPORTS.desktop.width,
};

const box = (left, top, width, height) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
  width,
  height,
});

describe("judgePanelGeometry", () => {
  it("passes a clean panel with non-overlapping controls inside the viewport", () => {
    const snapshot = {
      found: true,
      viewport: DESKTOP_VIEWPORT,
      panel: { tag: "section", label: "Army", rect: box(1080, 120, 340, 420) },
      controls: [
        {
          id: 0,
          tag: "div",
          label: "Oath slots",
          rect: box(1096, 488, 156, 36),
          visibleRect: box(1096, 488, 156, 36),
          ancestorIds: [],
        },
        {
          id: 1,
          tag: "button",
          label: "Oath slot 1",
          rect: box(1096, 488, 36, 36),
          visibleRect: box(1096, 488, 36, 36),
          ancestorIds: [0],
        },
        {
          id: 2,
          tag: "button",
          label: "Use Refill",
          rect: box(1260, 488, 108, 36),
          visibleRect: box(1260, 488, 108, 36),
          ancestorIds: [],
        },
        {
          id: 3,
          tag: "button",
          label: "Remove",
          rect: box(1376, 488, 32, 36),
          visibleRect: box(1376, 488, 32, 36),
          ancestorIds: [],
        },
      ],
      overflows: [],
    };
    expect(judgePanelGeometry(snapshot)).toEqual({ ok: true, failures: [] });
  });

  it("fails when Oath sockets overlap Use Refill in the desktop Army footer", () => {
    const snapshot = {
      found: true,
      viewport: DESKTOP_VIEWPORT,
      panel: { tag: "section", label: "Army", rect: box(1080, 120, 340, 420) },
      controls: [
        {
          id: 0,
          tag: "div",
          label: "Oath slots",
          rect: box(1096, 488, 156, 36),
          visibleRect: box(1096, 488, 156, 36),
          ancestorIds: [],
        },
        {
          id: 1,
          tag: "button",
          label: "Use Refill (2)",
          rect: box(1210, 488, 168, 36),
          visibleRect: box(1210, 488, 168, 36),
          ancestorIds: [],
        },
        {
          id: 2,
          tag: "button",
          label: "Remove",
          rect: box(1386, 488, 32, 36),
          visibleRect: box(1386, 488, 32, 36),
          ancestorIds: [],
        },
      ],
      overflows: [],
    };
    const result = judgePanelGeometry(snapshot);
    expect(result.ok).toBe(false);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0].kind).toBe("control-overlap");
    expect(result.failures[0].message).toContain("Oath slots");
    expect(result.failures[0].message).toContain("Use Refill (2)");
  });

  it("fails on clipped text overflow and container spillover", () => {
    const snapshot = {
      found: true,
      viewport: DESKTOP_VIEWPORT,
      panel: { tag: "section", label: "Shop", rect: box(1080, 120, 340, 500) },
      controls: [],
      overflows: [
        {
          kind: "clipped-x",
          tag: "button",
          label: "Buy Welcome Pack",
          detail: "scrollWidth 210 > clientWidth 160",
          rect: box(1100, 300, 160, 36),
        },
        {
          kind: "container-overflow",
          tag: "button",
          label: "Delete",
          detail: "right 24px",
          rect: box(1412, 488, 32, 36),
        },
      ],
    };
    const result = judgePanelGeometry(snapshot);
    expect(result.ok).toBe(false);
    expect(result.failures.map((f) => f.kind)).toEqual(["clipped-x", "container-overflow"]);
  });

  it("fails when a HUD sheet exceeds viewport bounds and enforces horizontal bounds on shell pages", () => {
    const hudOverflow = judgePanelGeometry({
      found: true,
      viewport: { width: 390, height: 844, scrollWidth: 390 },
      panel: { tag: "section", label: "Deploy", rect: box(0, 200, 412, 680) },
      controls: [],
      overflows: [],
    });
    expect(hudOverflow.ok).toBe(false);
    expect(hudOverflow.failures.map((f) => f.edge)).toEqual(["right", "bottom"]);

    const shellTallOk = judgePanelGeometry(
      {
        found: true,
        viewport: { width: 390, height: 844, scrollWidth: 390 },
        panel: { tag: "div", label: "Shop", rect: box(0, 0, 390, 1800) },
        controls: [],
        overflows: [],
      },
      { category: "shell-page" },
    );
    expect(shellTallOk.ok).toBe(true);

    const shellWideFail = judgePanelGeometry(
      {
        found: true,
        viewport: { width: 390, height: 844, scrollWidth: 430 },
        panel: { tag: "div", label: "Cosmetics", rect: box(0, 0, 390, 1200) },
        controls: [],
        overflows: [],
      },
      { category: "shell-page" },
    );
    expect(shellWideFail.ok).toBe(false);
    expect(shellWideFail.failures[0].edge).toBe("page-x");

    const shellFixedDockOk = judgePanelGeometry(
      {
        found: true,
        viewport: DESKTOP_VIEWPORT,
        panel: { tag: "div", label: "Cosmetics", rect: box(0, 0, 1440, 1200) },
        controls: [
          {
            id: 0,
            tag: "button",
            label: "Wonder",
            rect: box(900, 820, 320, 120),
            visibleRect: box(900, 820, 320, 120),
            ancestorIds: [],
            fixedLayer: false,
          },
          {
            id: 1,
            tag: "button",
            label: "Chat strip",
            rect: box(1040, 848, 220, 36),
            visibleRect: box(1040, 848, 220, 36),
            ancestorIds: [],
            fixedLayer: true,
          },
        ],
        overflows: [],
      },
      { category: "shell-page" },
    );
    expect(shellFixedDockOk.ok).toBe(true);
  });

  it("fails when a card grid row has cards with unequal heights and passes when heights match", () => {
    const unequal = judgePanelGeometry(
      {
        found: true,
        viewport: DESKTOP_VIEWPORT,
        panel: { tag: "div", label: "Cosmetics", rect: box(0, 0, 1440, 1100) },
        controls: [],
        overflows: [],
        cardGrids: [
          {
            label: "cosmetics__cards[data-shelf=locked]",
            explicit: true,
            items: [
              { label: "Card A", tag: "button", cellTop: 420, rect: box(520, 420, 380, 198.2) },
              { label: "Card B", tag: "button", cellTop: 420, rect: box(912, 420, 380, 175.8) },
              { label: "Card C", tag: "button", cellTop: 630, rect: box(520, 630, 380, 175.8) },
              { label: "Card D", tag: "button", cellTop: 630, rect: box(912, 630, 380, 198.2) },
            ],
          },
        ],
      },
      { category: "shell-page" },
    );
    expect(unequal.ok).toBe(false);
    expect(unequal.failures).toHaveLength(2);
    expect(unequal.failures[0]).toMatchObject({
      kind: "card-grid-unequal-height",
      grid: "cosmetics__cards[data-shelf=locked]",
      row: 1,
      tallest: "Card A",
      shortest: "Card B",
      diffPx: 22.4,
    });
    expect(unequal.failures[1]).toMatchObject({
      kind: "card-grid-unequal-height",
      row: 2,
      tallest: "Card D",
      shortest: "Card C",
      diffPx: 22.4,
    });

    const equal = judgePanelGeometry(
      {
        found: true,
        viewport: DESKTOP_VIEWPORT,
        panel: { tag: "div", label: "Cosmetics", rect: box(0, 0, 1440, 1100) },
        controls: [],
        overflows: [],
        cardGrids: [
          {
            label: "cosmetics__cards[data-shelf=locked]",
            explicit: true,
            items: [
              { label: "Card A", tag: "button", cellTop: 420, rect: box(520, 420, 380, 198.2) },
              { label: "Card B", tag: "button", cellTop: 420, rect: box(912, 420, 380, 198.2) },
              { label: "Card C", tag: "button", cellTop: 630, rect: box(520, 630, 380, 198.2) },
              { label: "Card D", tag: "button", cellTop: 630, rect: box(912, 630, 380, 198.2) },
            ],
          },
        ],
      },
      { category: "shell-page" },
    );
    expect(equal).toEqual({ ok: true, failures: [] });

    const crossRowMismatch = judgePanelGeometry(
      {
        found: true,
        viewport: { width: 430, height: 932, scrollWidth: 430 },
        panel: { tag: "div", label: "Cosmetics", rect: box(0, 0, 430, 932) },
        controls: [],
        overflows: [],
        cardGrids: [
          {
            label: "cosmetics__cards[data-shelf=locked]",
            explicit: true,
            equalRows: true,
            items: [
              { label: "Season 1", tag: "button", cellTop: 420, rect: box(16, 420, 190, 182) },
              { label: "Golden Devcon", tag: "button", cellTop: 420, rect: box(216, 420, 190, 182) },
              { label: "Devcon", tag: "button", cellTop: 612, rect: box(16, 612, 190, 160) },
              { label: "Wonder", tag: "button", cellTop: 612, rect: box(216, 612, 190, 160) },
            ],
          },
        ],
      },
      { category: "shell-page" },
    );
    expect(crossRowMismatch.ok).toBe(false);
    expect(crossRowMismatch.failures).toEqual([
      expect.objectContaining({
        kind: "card-grid-unequal-height",
        grid: "cosmetics__cards[data-shelf=locked]",
        tallest: "Season 1",
        shortest: "Devcon",
        diffPx: 22,
      }),
    ]);

    const realmMismatch = judgePanelGeometry({
      found: true,
      viewport: { width: 430, height: 932, scrollWidth: 430 },
      panel: { tag: "section", label: "Realm", rect: box(8, 60, 414, 240) },
      controls: [],
      overflows: [],
      cardGrids: [
        {
          label: "frontier-realm-card__cells",
          explicit: true,
          items: [
            { label: "Essence", tag: "button", cellTop: 120, rect: box(16, 120, 78, 76) },
            { label: "LORDS", tag: "span", cellTop: 120, rect: box(328, 120, 78, 78.3) },
          ],
        },
      ],
    });
    expect(realmMismatch.ok).toBe(false);
    expect(realmMismatch.failures[0]).toMatchObject({
      kind: "card-grid-unequal-height",
      grid: "frontier-realm-card__cells",
      diffPx: 2.3,
    });

    const singleColumnStack = judgePanelGeometry(
      {
        found: true,
        viewport: { width: 390, height: 844, scrollWidth: 390 },
        panel: { tag: "div", label: "Shop", rect: box(0, 0, 390, 844) },
        controls: [],
        overflows: [],
        cardGrids: [
          {
            label: "shop-packs-grid",
            explicit: true,
            items: [
              { label: "Pack A", tag: "li", cellTop: 120, rect: box(16, 120, 358, 96) },
              { label: "Pack B", tag: "li", cellTop: 228, rect: box(16, 228, 358, 72) },
            ],
          },
        ],
      },
      { category: "shell-page" },
    );
    expect(singleColumnStack).toEqual({ ok: true, failures: [] });

    const independentRows = judgePanelGeometry(
      {
        found: true,
        viewport: { width: 820, height: 1180, scrollWidth: 820 },
        panel: { tag: "div", label: "Profile", rect: box(0, 0, 820, 1180) },
        controls: [],
        overflows: [],
        cardGrids: [
          {
            label: "profile-realms-grid",
            explicit: true,
            equalRows: false,
            items: [
              { label: "Realm A", tag: "a", cellTop: 120, rect: box(16, 120, 384, 84) },
              { label: "Realm B", tag: "a", cellTop: 120, rect: box(410, 120, 384, 84) },
              { label: "Realm C", tag: "a", cellTop: 214, rect: box(16, 214, 384, 64) },
              { label: "Realm D", tag: "a", cellTop: 214, rect: box(410, 214, 384, 64) },
            ],
          },
        ],
      },
      { category: "shell-page" },
    );
    expect(independentRows).toEqual({ ok: true, failures: [] });
  });

  it("fails on B4 Oath slot column collapse and bottom tab bar spill, and passes when slots sit on one row above the tab bar", () => {
    const phone360 = { width: 360, height: 740, scrollWidth: 360 };
    const tabBar = { label: "Places", rect: box(8, 672, 344, 60) };
    const broken = judgePanelGeometry({
      found: true,
      viewport: phone360,
      panel: { tag: "section", label: "Army Tray", rect: box(8, 504, 344, 162) },
      tabBar,
      controls: [
        {
          id: 0,
          tag: "button",
          label: "Refill",
          rect: box(132, 654, 200, 36),
          visibleRect: box(132, 654, 200, 36),
          ancestorIds: [],
        },
      ],
      strips: [
        {
          label: "5 Oath slots",
          items: [
            { label: "Enlightenment", rect: box(20, 580, 36, 36) },
            { label: "Open slot", rect: box(20, 620, 36, 36) },
            { label: "Locked", rect: box(20, 660, 36, 36) },
            { label: "Locked", rect: box(20, 700, 36, 36) },
          ],
        },
      ],
      overflows: [],
    });
    expect(broken.ok).toBe(false);
    expect(broken.failures.some((f) => f.kind === "strip-wrapped")).toBe(true);
    expect(broken.failures.some((f) => f.kind === "tab-bar-overlap")).toBe(true);

    const fixed = judgePanelGeometry({
      found: true,
      viewport: phone360,
      panel: { tag: "section", label: "Army Tray", rect: box(8, 540, 344, 126) },
      tabBar,
      controls: [
        {
          id: 0,
          tag: "button",
          label: "Refill ×2",
          rect: box(246, 618, 94, 32),
          visibleRect: box(246, 618, 94, 32),
          ancestorIds: [],
        },
      ],
      strips: [
        {
          label: "5 Oath slots",
          items: [
            { label: "Oaths 0/1", rect: box(220, 624, 60, 20) },
            { label: "Enlightenment", rect: box(20, 616, 36, 36) },
            { label: "Open slot", rect: box(60, 616, 36, 36) },
            { label: "Locked", rect: box(100, 616, 36, 36) },
            { label: "Locked", rect: box(140, 616, 36, 36) },
            { label: "Locked", rect: box(180, 616, 36, 36) },
          ],
        },
      ],
      overflows: [],
    });
    expect(fixed).toEqual({ ok: true, failures: [] });
  });

  it("fails on clipped interactive controls inside non-scrollable ancestors and off-screen floating overlays", () => {
    const result = judgePanelGeometry({
      found: true,
      viewport: { width: 360, height: 740, scrollWidth: 360 },
      panel: { tag: "section", label: "Castle", rect: box(8, 120, 344, 420) },
      controls: [],
      overflows: [],
      clippedControls: [
        { label: "Lore", tag: "button", detail: "hidden by non-scrollable clip", rect: box(20, 560, 120, 36) },
      ],
      floating: [{ label: "Hint", rect: box(280, 100, 120, 32) }],
    });
    expect(result.ok).toBe(false);
    expect(result.failures.map((f) => f.kind)).toEqual(["clipped-interactive", "floating-overflow"]);
  });

  it("ignores scrolled controls clipped above the tab bar and fullscreen overlay-sheet modals", () => {
    const phone = { width: 390, height: 844, scrollWidth: 390 };
    const tabBar = { label: "Places", rect: box(8, 776, 374, 60) };
    const scrolled = judgePanelGeometry({
      found: true,
      viewport: phone,
      panel: { tag: "section", label: "Settings", rect: box(8, 342, 374, 422) },
      tabBar,
      controls: [
        {
          id: 0,
          tag: "button",
          label: "Notifications",
          rect: box(24, 740, 120, 64),
          visibleRect: box(24, 740, 120, 24),
          ancestorIds: [],
        },
      ],
      overflows: [],
    });
    expect(scrolled).toEqual({ ok: true, failures: [] });

    const modal = judgePanelGeometry(
      {
        found: true,
        viewport: phone,
        panel: { tag: "section", label: "The mist lifted", rect: box(0, 0, 390, 844) },
        tabBar,
        controls: [],
        overflows: [],
      },
      { category: "overlay-sheet" },
    );
    expect(modal).toEqual({ ok: true, failures: [] });
  });

  it("fails when the panel never opens or renders the NotFound fallback", () => {
    const missing = judgePanelGeometry({ found: false, viewport: DESKTOP_VIEWPORT });
    expect(missing.ok).toBe(false);
    expect(missing.failures[0].kind).toBe("missing-panel");

    const notFound = judgePanelGeometry(
      {
        found: true,
        notFound: true,
        viewport: DESKTOP_VIEWPORT,
        panel: { tag: "div", label: "Shell", rect: box(0, 0, 1440, 900) },
      },
      { category: "shell-page" },
    );
    expect(notFound.ok).toBe(false);
    expect(notFound.failures[0].kind).toBe("not-found-page");
  });

  it("fails on tablet dead voids, undersized Today popovers, and uneven Menu rows, and passes balanced tablet panels", () => {
    const tabletViewport = {
      width: SWEEP_VIEWPORTS.tablet.width,
      height: SWEEP_VIEWPORTS.tablet.height,
      scrollWidth: SWEEP_VIEWPORTS.tablet.width,
    };

    const researchVoid = judgePanelGeometry({
      found: true,
      viewport: tabletViewport,
      panel: { tag: "section", label: "Research", rect: box(8, 250, 804, 850) },
      controls: [],
      overflows: [],
      tabletLayout: { hudForm: "tablet", isChat: false, inTopBarDrop: false, maxEmptyGapPx: 260, menuTileRows: [] },
    });
    expect(researchVoid.ok).toBe(false);
    expect(researchVoid.failures[0]).toMatchObject({ kind: "tablet-dead-void", gapPx: 260 });

    const todayCorner = judgePanelGeometry({
      found: true,
      viewport: tabletViewport,
      panel: { tag: "section", label: "Today", rect: box(8, 64, 380, 260) },
      controls: [],
      overflows: [],
      tabletLayout: { hudForm: "tablet", isChat: false, inTopBarDrop: true, maxEmptyGapPx: 12, menuTileRows: [] },
    });
    expect(todayCorner.ok).toBe(false);
    expect(todayCorner.failures[0]).toMatchObject({ kind: "tablet-undersized-popover" });

    const unevenMenu = judgePanelGeometry({
      found: true,
      viewport: tabletViewport,
      panel: { tag: "section", label: "Menu", rect: box(8, 860, 804, 240) },
      controls: [],
      overflows: [],
      tabletLayout: { hudForm: "tablet", isChat: false, inTopBarDrop: false, maxEmptyGapPx: 12, menuTileRows: [3, 2] },
    });
    expect(unevenMenu.ok).toBe(false);
    expect(unevenMenu.failures[0]).toMatchObject({ kind: "tablet-uneven-menu", rows: [3, 2] });

    const balancedToday = judgePanelGeometry({
      found: true,
      viewport: tabletViewport,
      panel: { tag: "section", label: "Today", rect: box(8, 64, 804, 240) },
      controls: [],
      overflows: [],
      tabletLayout: { hudForm: "tablet", isChat: false, inTopBarDrop: true, maxEmptyGapPx: 14, menuTileRows: [] },
    });
    expect(balancedToday).toEqual({ ok: true, failures: [] });

    const balancedMenu = judgePanelGeometry({
      found: true,
      viewport: tabletViewport,
      panel: { tag: "section", label: "Menu", rect: box(8, 920, 804, 176) },
      controls: [],
      overflows: [],
      tabletLayout: { hudForm: "tablet", isChat: false, inTopBarDrop: false, maxEmptyGapPx: 12, menuTileRows: [5] },
    });
    expect(balancedMenu).toEqual({ ok: true, failures: [] });

    const chatAllowed = judgePanelGeometry({
      found: true,
      viewport: tabletViewport,
      panel: { tag: "section", label: "Chat", rect: box(8, 250, 804, 850) },
      controls: [],
      overflows: [],
      tabletLayout: { hudForm: "tablet", isChat: true, inTopBarDrop: false, maxEmptyGapPx: 400, menuTileRows: [] },
    });
    expect(chatAllowed).toEqual({ ok: true, failures: [] });
  });
});

describe("panel sweep CLI, expression, and gallery", () => {
  it("parses local and dev options and rejects invalid flags", () => {
    const local = readPanelSweepOptions(
      ["--only", "army-tray,army,shop", "--viewports", "p360,p375,p390,phone,p412,p430,tablet"],
      "/work",
    );
    expect(local).toMatchObject({
      target: "local",
      panelIds: ["army-tray", "army", "shop"],
      viewports: ["p360", "p375", "phone", "p412", "p430", "tablet"],
    });

    const tablet = readPanelSweepOptions(["--only", "research,season,menu,today", "--viewports", "tablet"], "/work");
    expect(tablet).toMatchObject({
      target: "local",
      panelIds: ["research", "season", "menu", "today"],
      viewports: ["tablet"],
    });

    const dev = readPanelSweepOptions(
      ["--target", "dev", "--url", "https://play.dev-realms.party/", "--label", "Dev R31", "--out", "out"],
      "/work",
    );
    expect(dev).toMatchObject({
      target: "dev",
      baseUrl: "https://play.dev-realms.party",
      label: "Dev R31",
      outDir: "/work/out",
    });

    expect(() => readPanelSweepOptions(["--target", "dev"])).toThrow("--target dev requires --url");
    expect(() => readPanelSweepOptions(["--only", "nonexistent"])).toThrow("Unknown panel ids: nonexistent");
  });

  it("builds a valid browser audit expression and renders a filterable gallery", () => {
    expect(Object.keys(panelRegistry).length).toBeGreaterThanOrEqual(22);
    const expr = buildPanelAuditExpression("[data-kit-sheet]");
    expect(expr).toContain("[data-oath-slots]");
    expect(expr).toContain("[data-held-item]");
    expect(expr).toContain("[data-relic-slot]");

    const html = renderSweepGalleryHtml({
      target: "dev",
      targetLabel: "Live Dev (https://play.dev-realms.party)",
      devBadgeLabel: "Live Dev",
      generatedAt: "2026-11-29T12:00:00Z",
      results: [
        {
          id: "army",
          label: "Army",
          category: "hud-surface",
          viewport: "desktop",
          source: "dev",
          status: "fail",
          screenshot: "army-desktop.jpg",
          failures: [{ kind: "control-overlap", message: "Oath slots overlap Use Refill" }],
        },
        {
          id: "shop",
          label: "Shop Sheet",
          category: "hud-surface",
          viewport: "phone",
          source: "lab",
          status: "pass",
          screenshot: "shop-phone.jpg",
          failures: [],
        },
        {
          id: "shell-shop",
          label: "Shop Store",
          category: "shell-page",
          viewport: "desktop",
          source: "dev",
          status: "pass",
          screenshot: "shell-shop-desktop.jpg",
          failures: [],
        },
        {
          id: "oath-pick",
          label: "Oath Pick",
          category: "overlay-sheet",
          viewport: "desktop",
          source: "dev",
          status: "skipped",
          screenshot: null,
          note: "Requires local lab fallback (--fallback-base-url)",
          failures: [],
        },
      ],
    });
    expect(html).toContain("Live Dev");
    expect(html).toContain("Local Lab");
    expect(html).toContain(
      `${SWEEP_VIEWPORTS.desktop.label} ${SWEEP_VIEWPORTS.desktop.width}x${SWEEP_VIEWPORTS.desktop.height}`,
    );
    expect(html).toContain(
      `${SWEEP_VIEWPORTS.phone.label} ${SWEEP_VIEWPORTS.phone.width}x${SWEEP_VIEWPORTS.phone.height}`,
    );
    expect(html).toContain("In-Game Panels &amp; Sheets");
    expect(html).toContain("App Shell Pages (realms.party)");
    expect(html).toContain("Skipped Panels &amp; Pages (1)");
    expect(html).toContain("Oath slots overlap Use Refill");
    expect(html).toContain("army-desktop.jpg");
    expect(html).toContain("shell-shop-desktop.jpg");
  });

  it("fails when relic tile text overlaps icon/tier or overflows tile bounds and passes when clean", () => {
    const broken = judgePanelGeometry({
      found: true,
      viewport: { width: 360, height: 740, scrollWidth: 360 },
      panel: { tag: "section", label: "1,000 Knights", rect: box(8, 220, 344, 420) },
      controls: [],
      overflows: [],
      tileParts: [
        {
          label: "Common Blade",
          rect: box(20, 360, 58, 36),
          parts: [
            { role: "visual", label: "span.relic-slot__art", rect: box(37, 364, 24, 24) },
            { role: "visual", label: "I", rect: box(66, 356, 16, 13) },
            { role: "text", label: "3m", rect: box(40, 384, 18, 18), clientWidth: 18, scrollWidth: 18 },
          ],
        },
      ],
    });
    expect(broken.ok).toBe(false);
    expect(broken.failures.map((f) => f.kind)).toEqual([
      "tile-content-overflow",
      "tile-content-overflow",
      "tile-content-overlap",
    ]);
    expect(broken.failures[0].detail).toContain("right");
    expect(broken.failures[0].detail).toContain("top");
    expect(broken.failures[1].detail).toContain("bottom");
    expect(broken.failures[2].message).toContain("3m");

    const clean = judgePanelGeometry({
      found: true,
      viewport: { width: 360, height: 740, scrollWidth: 360 },
      panel: { tag: "section", label: "1,000 Knights", rect: box(8, 220, 344, 420) },
      controls: [],
      overflows: [],
      tileParts: [
        {
          label: "Common Blade",
          rect: box(20, 360, 58, 70),
          parts: [
            { role: "visual", label: "span.relic-slot__art", rect: box(29, 367, 22, 22) },
            { role: "visual", label: "I", rect: box(53, 371, 16, 13) },
            { role: "text", label: "Blade", rect: box(24, 392, 50, 14), clientWidth: 50, scrollWidth: 34 },
            { role: "text", label: "3m", rect: box(40, 408, 18, 13), clientWidth: 18, scrollWidth: 18 },
          ],
        },
      ],
    });
    expect(clean).toEqual({ ok: true, failures: [] });
  });
});

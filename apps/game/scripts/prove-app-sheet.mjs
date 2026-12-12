/**
 * The app sheet's captures: the app's real pages over the app lab's fixtures (/lab/app/<screen>/<page>), each element of
 * the app sheet (/lab/kit/app, by its `data-sheet-element`). The pages the sheet has moved (Play, with a Blitz on, the
 * next one scheduled, none left in the season, and only Eternum before and after it opens, each mode's card, the lead
 * and every age's column, checked live or idle and shot on its own; the Blitz
 * lobby, Season, Results sealed and opened, What's new) are shot at 1920×1080 and on a phone at 390×844, and checked; so are
 * the account's pages (`account`: Connect's steps, You, Settings and what its rows open, each window closed from its
 * cross) and the doorway into a game at
 * each of its holds (`doorway`).
 *
 *   pnpm --dir apps/game prove:app <base-url> <out-dir> [pages|account|doorway|sheet|end-map|qa1|recap|boards|own-row|board-load|phone] [--state <signed-in.json>]
 *
 * `boards` measures every board's columns, row by row, on Season and Results, desktop and phone (BOARD_PAGES), and its
 * scroll: every place in an area its rows tall, the player's own row waiting at its foot while its place is below.
 *
 * `own-row` presses every board's own row as a player does, desktop and phone: waiting at the foot at rest, at the top
 * once scrolled past, its place brought to the middle when pressed there, its row's own action pressed in place
 * (OWN_ROW_BOARDS).
 *
 * `phone` plays every surface that had a Back link or a row arrow, Frontier's Season board and its Chat while typing as a
 * phone: touch, a safe area, drags, the system back and the on-screen keyboard (prove-app-phone.mjs).
 *
 * `qa1` presses qa-app-1's findings on the real pages over the fixtures, desktop and phone (QA1_CASES).
 *
 * `recap` shoots and checks a Frontier season's end over the HUD and on Results (RECAP_PAGES).
 *
 * `end-map` runs on the live stack the client is served against, alone: the newest finished game's Results, its "See
 * the end map" pressed, and the map it opens held until its scene is ready, watched and never played.
 */
import { readFileSync } from "node:fs";
import { loadavg } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spendsFragments } from "@bibliothecadao/eternum/game-client";

import { openPageDevTools } from "./client-playtest/browser-session.mjs";
import { holdSize, LANDSCAPE_PHONE, PLAYTEST_SIZES, PROOF_SIZES, shootBox, shootPage } from "./proof-sizes.mjs";
import { phoneRecords } from "./prove-app-phone.mjs";
import { PAGE_AT_REST, waitFor } from "./proof-wait.mjs";
import { clickAsPlayer, pathOf, runProof } from "./prove-run.mjs";
import { wordAt } from "./words-table.mjs";

const VIEWPORT = ["1920", "1080"];
const PHONE = ["390", "844"];
const LAPTOP = ["1440", "900"];
const READY_MS = 30_000;

/**
 * The pages on the app sheet, each over the fixture state it is checked in, with the place lit in the bar while it is
 * open.
 */
const SHEET_PAGES = {
  play: { path: "home", place: "Play", cards: { lead: "live" } },
  season: { path: "season-running/season", place: "Season" },
  shop: { path: "realm-vault/shop", place: "Shop" },
  results: { path: "season-over/results/0x5245414c4d53-3", place: "You" },
  "whats-new": { path: "home/scroll", place: null },
};

/** The socials realms.world links, in its order, each with its official mark (src/shell/community.ts). */
const SOCIALS = ["X", "Discord", "Telegram", "CoinGecko", "GitHub"].map(
  (name) => `${name} /tokens/brand-${name.toLowerCase()}.svg`,
);

/**
 * The bars at their limits: on the desktop, the longest name an account takes beside Play's install notice, at the
 * desktop's narrowest width and a laptop's; on a phone, the places and Play's install notice at the narrowest phone the
 * app is held to.
 */
const BAR_CASES = [
  { name: "bar-long-name-1024", path: "long-name", viewport: ["1024", "768"], desktop: true, place: "Play" },
  { name: "bar-long-name-1440", path: "long-name", viewport: ["1440", "900"], desktop: true, place: "Play" },
  { name: "tabs-phone-360", path: "home/scroll", viewport: ["360", "640"], desktop: false, place: null },
  { name: "notice-phone-360", path: "home", viewport: ["360", "640"], desktop: false, place: "Play" },
];

/**
 * The account's pages (Connect's steps, You, Settings), each at its fixture state and, where a row opens a step, with
 * that row pressed as a player presses it: shot on the desktop and on a phone, and checked as a page on the app sheet.
 * Connect's steps open in its window over Play, whose place stays lit.
 */
const ACCOUNT_PAGES = {
  you: { path: "home/profile", place: "You" },
  // Signed out, You's place reads Connect, and it is the one lit on You's page.
  "you-signed-out": { path: "first-visit/profile", place: "Connect" },
  "you-unnamed": { path: "unnamed/profile", place: "You" },
  settings: { path: "home/profile/settings", place: "You" },
  "settings-name": { path: "home/profile/settings", place: "You", press: "Name" },
  "settings-portrait": { path: "home/profile/settings", place: "You", press: "Portrait" },
  "settings-wallet-none": { path: "wallet-none/profile", hash: "#wallet", place: "You" },
  "settings-wallet-linked": { path: "wallet-ready/profile", hash: "#wallet", place: "You" },
  "settings-sign-out": { path: "home/profile/settings", place: "You", press: "Sign out" },
  "connect-start": { path: "first-visit/connect/start", place: "Play" },
  "connect-code": { path: "first-visit/connect/code", place: "Play" },
  "connect-handoff": { path: "first-visit/connect/handoff", place: "Play" },
  "connect-name": { path: "first-visit/connect/name", place: "Play" },
  "connect-name-refused": { path: "first-visit/connect/name-refused", place: "Play" },
  "connect-name-email": { path: "first-visit/connect/name-email", place: "Play" },
};

/** What holds for a page drawn whole: it did not fall to the error boundary, and it does not scroll sideways. */
const pageChecks = (b) => [
  {
    check: "drawn, not the error boundary",
    ok: b.evaluate(`!document.body.innerText.includes(${JSON.stringify(wordAt("errorScreen.failedTitle"))})`),
  },
  { check: "no horizontal overflow", ok: b.evaluate("document.documentElement.scrollWidth <= innerWidth") },
];

const shoot = async (b, baseUrl, out, { name, path, act, more, stills = [] }) => {
  b.run("open", `${baseUrl}${path}`, "--ignore-https-errors");
  const record = { name, ready: await waitFor(b, DRAWN, READY_MS), presses: [], checks: [] };
  if (!record.ready) return record;
  await waitFor(b, PAGE_AT_REST, READY_MS);
  await act?.(b, record);
  b.run("screenshot", join(out, `${name}.png`));
  record.checks.push(...pageChecks(b), ...(more?.(b) ?? []));
  // An element below the first screen is brought into view first, as a player scrolls to it (a page may scroll in its
  // own body, which the element's shot does not scroll), and its painting given time to load.
  for (const still of stills) {
    b.evaluate(`document.querySelector(${JSON.stringify(still.selector)})?.scrollIntoView({ block: "start" })`);
    await waitFor(b, picturesLoaded(still.selector), READY_MS);
    b.run("screenshot", still.selector, join(out, `${name}-${still.name}.png`));
  }
  return record;
};

const DRAWN = `document.querySelector("[data-layout]") !== null`;
const picturesLoaded = (selector) =>
  `[...(document.querySelector(${JSON.stringify(selector)})?.querySelectorAll("img") ?? [])].every((image) => image.complete)`;

/** The doorway into a game at each of its holds (the app lab's fixtures): the places stand, none of them lit. */
const DOORWAY_STATES = {
  map: "loading",
  "sign-in": "step",
  waiting: "step",
  preparing: "loading",
  "map-failed": "step",
  devices: "step",
  ended: "step",
};

const RELEASE = JSON.parse(
  readFileSync(new URL("../../../contracts/l3/world-native/schema/release-definition.json", import.meta.url), "utf8"),
);
const SEASON_SPENDS_FRAGMENTS = spendsFragments({ command_mask: BigInt(RELEASE.definition.rules.command_mask) });
const FRAGMENTS_SHOP = "/lab/app/fragments/shop?capture=1";

const OPENING_PAGES = [
  ...[
    ["preseason", "[data-season-countdown]"],
    ["preseason-member", "[data-season-countdown]"],
    ["preseason-chosen", "[data-seal-code=open]"],
    ["preseason-sealed", "[data-seal-code=held]"],
    ["preseason-invited", "[data-shared-invite]", "/s/MRGHT234"],
    ["preseason-invited-pick", "[data-aspect-invited]"],
    ["preseason-testnet", "[data-preseason-testnet]"],
    ["preseason-testnet-chosen", "[data-preseason-testnet]"],
  ].map(([screen, shown, page = ""]) => ({
    name: `countdown-${screen}`,
    path: `/lab/app/${screen}${page}?capture=1`,
    shown,
  })),
  ...[
    ["aspect-kept", "[data-order]"],
    ["realm-side", "[data-realm-side-warning]"],
  ].map(([state, shown]) => ({
    name: `entry-${state}`,
    path: `/lab/app/wallet-ready/doorway/${state}?capture=1`,
    shown,
  })),
  ...(SEASON_SPENDS_FRAGMENTS
    ? [
        { name: "fragments-packs", path: FRAGMENTS_SHOP, shown: "[data-fragment-packs]" },
        {
          name: "fragments-pay",
          path: FRAGMENTS_SHOP,
          pressing: { after: "[data-fragment-packs]", selector: '[data-offer-buy="fragments:1000"]' },
          shown: "[data-shop-checkout-drawer]",
        },
      ]
    : []),
];

const isShown = (selector) => `document.querySelector(${JSON.stringify(selector)}) !== null`;

const openingPages = (desktop) =>
  OPENING_PAGES.map(({ name, path, shown, pressing }) => ({
    name: desktop ? name : `phone-${name}`,
    path,
    act: async (b, record) => {
      if (pressing) {
        await waitFor(b, isShown(pressing.after), READY_MS);
        record.presses.push({ press: pressing.selector, status: clickAsPlayer(b, pressing.selector) ?? "led" });
      }
      record.checks.push({ check: `${shown} shown`, ok: await waitFor(b, isShown(shown), READY_MS) });
    },
  }));

const doorwayPages = (desktop) =>
  Object.entries(DOORWAY_STATES).map(([state, design]) => ({
    name: `${desktop ? "doorway" : "phone-doorway"}-${state}`,
    path: `/lab/app/home/doorway/${state}?capture=1`,
    more: sheetPageChecks({ desktop, place: null, design }),
  }));

const WINDOW_CLOSES = {
  connect: { path: "first-visit/profile", words: "Connect" },
};

const WINDOW = '[role="dialog"]';
const WINDOW_CROSS = `${WINDOW} button[aria-label="Close"]`;

const openWindow = async (b, record, { words }) =>
  !b.evaluate(isShown(WINDOW)) && (await press(b, record, words)) && (await waitFor(b, isShown(WINDOW), READY_MS));

const openAndCloseWindow = (out, name, opener) => async (b, record) => {
  const opened = await openWindow(b, record, opener);
  record.checks.push({ check: "the window opens from what opens it", ok: opened });
  if (!opened) return;
  b.run("screenshot", join(out, `${name}-open.png`));
  const refused = clickAsPlayer(b, WINDOW_CROSS);
  record.presses.push({ press: "the window's cross", status: refused ?? "led" });
  const closed = refused === null && (await waitFor(b, `!(${isShown(WINDOW)})`, READY_MS));
  record.checks.push({ check: "the window closed from its cross", ok: closed });
};

const windowCloses = (out, desktop) =>
  Object.entries(WINDOW_CLOSES).map(([window, { path, ...opener }]) => {
    const name = `${desktop ? "window" : "phone-window"}-${window}-close`;
    return {
      name,
      path: `/lab/app/${path}?capture=1`,
      act: openAndCloseWindow(out, name, opener),
    };
  });

const accountPages = (desktop) =>
  Object.entries(ACCOUNT_PAGES).map(([page, { path, hash = "", place, press: words }]) => ({
    name: `${desktop ? "account" : "phone-account"}-${page}`,
    path: `/lab/app/${path}?capture=1${hash}`,
    act: words === undefined ? undefined : (b, record) => press(b, record, words),
    more: sheetPageChecks({ desktop, place }),
  }));

/**
 * What holds for each page on the app sheet: nothing drawn spills out of its block, every picture on it loaded (the
 * painting, icons, portraits, the chest), it has at most one gold verb, and its place is the one lit among the places;
 * on the desktop it also stands on its painting and the bar ends on the player, on a phone each place's word reads
 * whole. The glyphs it draws are counted.
 */
const sheetPageChecks = (page) => (b) => {
  const { desktop, place, design = "page" } = page;
  const measure = b.evaluate(`(() => {
    // How far anything a block shows runs past the block's foot or its right side. Decoration (aria-hidden: a stage's
    // rays) may run past and be cut, and a dialog's scrim covers the page by design; content that is cut is the defect
    // this catches, so it counts whole.
    const rectOf = (element) => element.getBoundingClientRect();
    const spillOf = (block) => {
      const box = rectOf(block);
      const scrollsSideways = (element) => ["auto", "scroll"].includes(getComputedStyle(element).overflowX);
      const inSideScroller = (element) => {
        for (let up = element.parentElement; up && up !== block.parentElement; up = up.parentElement)
          if (scrollsSideways(up)) return true;
        return false;
      };
      const inside = [...block.querySelectorAll("*")]
        .filter((element) => !element.closest('[aria-hidden="true"], .app-scrim') && !inSideScroller(element))
        .map(rectOf)
        .filter((rect) => rect.width > 0 && rect.height > 0);
      return Math.max(0, ...inside.map((rect) => Math.max(rect.bottom - box.bottom, rect.right - box.right)));
    };
    const body = document.querySelector('[data-band="body"]');
    const footer = document.querySelector('[data-band="footer"]');
    const blocks = [body, footer].flatMap((band) => (band ? [...band.querySelectorAll(":scope > * > *, :scope > *")] : []));
    const bar = document.querySelector('[data-band="bar"]')?.getBoundingClientRect();
    const player = document.querySelector(".app-bar__end > :last-child")?.getBoundingClientRect();
    return {
      spill: Math.round(Math.max(0, ...blocks.map(spillOf))),
      height: document.documentElement.scrollHeight,
      glyphs: document.querySelectorAll("[data-icon]").length,
      painting: document.querySelector(".app-frame__painting")?.naturalWidth > 0,
      broken: [...document.querySelectorAll("img")]
        .filter((image) => !(image.complete && image.naturalWidth > 0) && !(image.loading === "lazy" && !image.complete))
        .map((image) => image.currentSrc || image.src),
      goldVerbs: [...document.querySelectorAll('.app-button[data-kind="primary"], .frontier-primary')].filter((verb) => !verb.closest("[inert]")).length,
      cutAtEdge: (() => {
        const bands = ["notice", "foot"].map((name) => document.querySelector('[data-band="' + name + '"]')).filter(Boolean);
        if (!body || bands.length === 0) return [];
        const edge = Math.min(...bands.map((band) => band.getBoundingClientRect().top));
        return [...document.querySelectorAll('[data-band="body"] .app-button')]
          .map((control) => ({ word: control.innerText.trim().slice(0, 30), rect: control.getBoundingClientRect() }))
          .filter(({ rect }) => rect.height > 0 && rect.top < edge - 1 && rect.bottom > edge + 1)
          .map(({ word, rect }) => word + " " + Math.round(rect.top) + "→" + Math.round(rect.bottom) + " at " + Math.round(edge));
      })(),
      // A phone's notice above its tabs is one row: inside its frame it is no taller than its tallest control, so a line
      // wrapping onto rows shows.
      noticeOneRow: (() => {
        const notice = document.querySelector('[data-band="notice"] .app-notice');
        if (!notice) return true;
        const style = getComputedStyle(notice);
        const inner = notice.getBoundingClientRect().height - ["paddingTop", "paddingBottom", "borderTopWidth", "borderBottomWidth"].reduce((sum, side) => sum + parseFloat(style[side]), 0);
        // The row's height is its tallest control's; a line taller than that has wrapped.
        const row = Math.max(0, ...[...notice.querySelectorAll("button")].map((control) => control.getBoundingClientRect().height));
        return row === 0 || inner <= row + 1;
      })(),
      // The places lit as the page's own, by their word ("You: Maelis" is You), and any place whose word is cut.
      lit: [...document.querySelectorAll('[data-role="tab"][aria-current="page"]')].map((tab) => (tab.getAttribute("aria-label") ?? tab.innerText).split(":")[0].trim()),
      // A word cut short, pushed off the screen, or wrapped onto a second line.
      placesCut: [...document.querySelectorAll('[data-role="tab"]')]
        .filter((tab) => {
          const texts = document.createTreeWalker(tab, NodeFilter.SHOW_TEXT);
          const lines = new Set();
          while (texts.nextNode()) {
            const word = document.createRange();
            word.selectNodeContents(texts.currentNode);
            for (const rect of word.getClientRects()) if (rect.width > 0) lines.add(Math.round(rect.top));
          }
          return tab.scrollWidth > tab.clientWidth + 1 || tab.getBoundingClientRect().right > innerWidth + 1 || lines.size > 1;
        })
        .map((tab) => tab.innerText.trim()),
      playerRightGap: bar && player ? Math.round(bar.right - player.right) : null,
      footer: footer !== null,
      // The footer the page ends on: each social's word and the official mark before it.
      socials: [...document.querySelectorAll('[data-band="footer"] nav[aria-label="Community"] a')].map(
        (link) => link.innerText.trim() + " " + (link.querySelector("img")?.getAttribute("src") ?? "no mark"),
      ),
    };
  })()`);
  return [
    { check: "nothing spills out of its block", ok: measure.spill <= 1, measure },
    { check: "every picture loaded", ok: measure.broken.length === 0 },
    { check: "at most one gold verb", ok: measure.goldVerbs <= 1 },
    {
      check: "its place is the one lit, or none on a page that belongs to no place (the doorway)",
      ok: JSON.stringify(measure.lit) === JSON.stringify(place === null ? [] : [place]),
    },
    ...(design === "loading"
      ? loadingStageChecks(b)
      : framedPageChecks(b, measure, { desktop, step: design === "step" })),
  ];
};

const footerCheck = (measure, { desktop, step }) =>
  step && !desktop
    ? {
        check: "a phone's step is one screen, with no footer under it",
        ok: !measure.footer,
      }
    : {
        check: "the page ends on the footer and its socials' marks",
        ok: JSON.stringify(measure.socials) === JSON.stringify(SOCIALS),
        measure: measure.socials,
      };

const framedPageChecks = (b, measure, { desktop, step }) => {
  return [
    footerCheck(measure, { desktop, step }),
    ...(desktop
      ? []
      : [
          {
            check: "no verb cut by the phone's notice or foot",
            ok: measure.cutAtEdge.length === 0,
            measure: measure.cutAtEdge,
          },
          // Audit 10-27 (18): the install notice's line wrapped to three rows over Play's Blitz card.
          { check: "the phone's notice is one row", ok: measure.noticeOneRow },
          { check: "each place's word reads whole", ok: measure.placesCut.length === 0 },
        ]),
    ...(desktop
      ? [
          ...barChecks(b),
          { check: "stands on its painting", ok: measure.painting },
          {
            check: "the bar ends on the player",
            ok: measure.playerRightGap !== null && measure.playerRightGap <= 48,
          },
        ]
      : []),
  ];
};

/**
 * What holds for the desktop bar: everything drawn in it stays inside its bounds, its mark keeps its width, and each of
 * its controls is whole and on the screen.
 */
const barChecks = (b) => {
  const bar = b.evaluate(`(() => {
    const bar = document.querySelector('[data-band="bar"]');
    if (!bar) return null;
    const pictureDrawn = ${PICTURE_DRAWN};
    const box = bar.getBoundingClientRect();
    const drawn = [...bar.querySelectorAll("*")].filter((element) => {
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && getComputedStyle(element).visibility !== "hidden";
    });
    const outside = drawn
      .map((element) => ({ element, rect: element.getBoundingClientRect() }))
      .filter(({ rect }) => rect.top < box.top - 1 || rect.bottom > box.bottom + 1 || rect.left < box.left - 1 || rect.right > box.right + 1)
      .map(({ element, rect }) => element.tagName.toLowerCase() + " " + (element.textContent ?? "").slice(0, 30) + " " + Math.round(rect.top) + "→" + Math.round(rect.bottom));
    const controls = [...bar.querySelectorAll("a[href], button")].map((control) => {
      const rect = control.getBoundingClientRect();
      return { text: control.textContent.trim().slice(0, 30), whole: control.scrollWidth <= control.clientWidth + 1, onScreen: rect.left >= 0 && rect.right <= innerWidth && rect.width >= 24, rect };
    });
    // A notice with no verb is its words: they stay drawn whatever the width (review, 10-28: a narrow desktop hid them).
    const unread = [...bar.querySelectorAll(".app-notice")]
      .filter((notice) => !notice.querySelector(".app-button"))
      .filter((notice) => (notice.querySelector(".app-notice__words")?.getBoundingClientRect().width ?? 0) < 24)
      .map((notice) => notice.textContent);
    // Two controls drawn over each other (audit 10-27, 18: Install under the player's name at 1024).
    const overlapping = controls.flatMap((one, index) =>
      controls.slice(index + 1)
        .filter((other) => one.rect.left < other.rect.right - 1 && other.rect.left < one.rect.right - 1 && one.rect.top < other.rect.bottom - 1 && other.rect.top < one.rect.bottom - 1)
        .map((other) => one.text + " over " + other.text),
    );
    return {
      height: Math.round(box.height),
      outside,
      mark: (() => {
        const mark = bar.querySelector('[data-role="lockup"] img');
        const drawn = pictureDrawn(mark);
        return drawn && { ...drawn, design: parseFloat(getComputedStyle(mark).getPropertyValue("--app-mark")) };
      })(),
      controls,
      overlapping,
      unread,
    };
  })()`);
  if (bar === null) return [{ check: "the desktop bar is drawn", ok: false }];
  return [
    { check: "the bar's contents stay inside it", ok: bar.outside.length === 0, bar },
    {
      check: "the bar's mark is drawn whole, at its design height at least",
      ok: drawnWhole(bar.mark) && bar.mark.height >= bar.mark.design - 0.5,
      mark: bar.mark,
    },
    { check: "the bar's controls are whole and on the screen", ok: bar.controls.every((control) => control.onScreen) },
    { check: "no control in the bar over another", ok: bar.overlapping.length === 0, overlapping: bar.overlapping },
    { check: "a notice without verbs shows its words", ok: bar.unread.length === 0, unread: bar.unread },
  ];
};

const PICTURE_DRAWN = `(image) => {
  if (!image) return null;
  const box = image.getBoundingClientRect();
  return {
    width: Math.round(box.width * 10) / 10,
    height: Math.round(box.height * 10) / 10,
    naturalWidth: image.complete ? image.naturalWidth : 0,
    naturalHeight: image.complete ? image.naturalHeight : 0,
    inside: box.left >= -0.5 && box.top >= -0.5 && box.right <= innerWidth + 0.5 && box.bottom <= innerHeight + 0.5,
  };
}`;

const drawnWhole = (picture) =>
  Boolean(picture) &&
  picture.naturalWidth > 0 &&
  picture.naturalHeight > 0 &&
  Math.abs(picture.width - (picture.height * picture.naturalWidth) / picture.naturalHeight) <= LINED_UP;

const LOADING_STAGE = `(() => {
  const stage = document.querySelector("[data-doorway-loading]");
  if (!stage) return null;
  const pictureDrawn = ${PICTURE_DRAWN};
  const inside = (box) =>
    box.width > 0 && box.height > 0 && box.left >= -0.5 && box.top >= -0.5 && box.right <= innerWidth + 0.5 && box.bottom <= innerHeight + 0.5;
  const box = stage.getBoundingClientRect();
  const points = [[1, 1], [innerWidth - 1, 1], [1, innerHeight - 1], [innerWidth - 1, innerHeight - 1], [innerWidth / 2, innerHeight / 2]];
  const foot = stage.querySelector('[data-band="foot"]');
  const footTop = foot ? foot.getBoundingClientRect().top : innerHeight;
  const progress = foot?.querySelector('[role="progressbar"]');
  const status = foot?.querySelector(".doorway-progress__status");
  const painting = stage.querySelector(".doorway-stage__painting");
  return {
    covers:
      Math.abs(box.left) <= 1 && Math.abs(box.top) <= 1 && Math.abs(box.right - innerWidth) <= 1 && Math.abs(box.bottom - innerHeight) <= 1 &&
      points.every(([x, y]) => stage.contains(document.elementFromPoint(x, y))),
    bar: document.querySelector('[data-band="bar"]') !== null,
    painting: painting?.complete === true && painting.naturalWidth > 0,
    lockup: pictureDrawn(stage.querySelector(".doorway-stage__lockup")),
    progress: progress
      ? { bar: inside(progress.getBoundingClientRect()), status: status !== null && inside(status.getBoundingClientRect()), value: progress.getAttribute("aria-valuenow") }
      : null,
    cut: [...stage.querySelectorAll('[data-band="body"] *')]
      .filter((element) => !element.closest('[aria-hidden="true"]'))
      .map((element) => ({ element, rect: element.getBoundingClientRect() }))
      .filter(({ rect }) => rect.width > 0 && rect.height > 0 && (!inside(rect) || rect.bottom > footTop + 1))
      .map(({ element, rect }) => element.tagName.toLowerCase() + " " + (element.textContent ?? "").trim().slice(0, 30) + " " + Math.round(rect.top) + "→" + Math.round(rect.bottom)),
  };
})()`;

const loadingStageChecks = (b) => {
  const stage = b.evaluate(LOADING_STAGE);
  if (stage === null) return [{ check: "the loading stage is drawn", ok: false }];
  return [
    { check: "the loading stage covers the whole screen, with no bar", ok: stage.covers && !stage.bar, stage },
    { check: "it stands on its painting", ok: stage.painting },
    {
      check: "its lockup is drawn whole inside the screen",
      ok: drawnWhole(stage.lockup) && stage.lockup.inside,
      lockup: stage.lockup,
    },
    {
      check: "its progress, the bar and its line, is drawn whole inside the screen",
      ok: stage.progress?.bar === true && stage.progress.status && stage.progress.value !== null,
      progress: stage.progress,
    },
    {
      check: "everything in its body stands inside the screen, above its progress",
      ok: stage.cut.length === 0,
      cut: stage.cut,
    },
  ];
};

const barCases = () =>
  BAR_CASES.map((bar) => ({ ...bar, path: `/lab/app/${bar.path}?capture=1`, more: sheetPageChecks(bar) }));

const sheetPages = (desktop) =>
  Object.entries(SHEET_PAGES).map(([page, { path, place, cards = {} }]) => ({
    name: `${desktop ? "app" : "phone"}-${page}`,
    path: `/lab/app/${path}?capture=1`,
    // Each checked card on its own, as well: a phone's first screen ends before the columns.
    stills: Object.keys(cards).map((card) => ({ name: card, selector: cardSelector(card) })),
    more: (b) => [...sheetPageChecks({ desktop, place })(b), ...modeCardChecks(b, cards)],
  }));

const cardSelector = () => '.play-hero, .app-game-card[data-size="lead"]';

const modeCardChecks = (b, cards) =>
  Object.entries(cards).map(([card, expected]) => {
    const found = b.evaluate(`(() => {
      const card = document.querySelector(${JSON.stringify(cardSelector())});
      if (!card) return null;
      const painting = card.querySelector("img[class$='__painting']");
      return {
        idle: card.hasAttribute("data-idle"),
        pressable: card.querySelectorAll("a, button").length,
        dimmed: painting ? getComputedStyle(painting).filter !== "none" : null,
      };
    })()`);
    const idle = expected === "idle";
    const live = found !== null && !found.idle && found.dimmed === false && found.pressable > 0;
    return {
      check: idle
        ? `${card} with nothing to do now reads idle: dimmed, nothing to press`
        : `${card} with something to do reads live`,
      ok: idle ? found !== null && found.idle && found.dimmed && found.pressable === 0 : live,
      card: found,
    };
  });

/** An element's name as a file name: "Game card" is sheet-game-card.png. */
const fileOf = (name) =>
  `sheet-${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}.png`;

const sheetElements = async (b, baseUrl, out) => {
  b.run("open", `${baseUrl}/lab/kit/app?capture=1`, "--ignore-https-errors");
  if (!(await waitFor(b, `document.querySelector("[data-sheet-element]") !== null`, READY_MS)))
    return [{ name: "the app sheet", ready: false, presses: [] }];
  await waitFor(b, PAGE_AT_REST, READY_MS);
  const names = b.evaluate(
    `[...document.querySelectorAll("[data-sheet-element]")].map((element) => element.dataset.sheetElement)`,
  );
  return names.map((name) => {
    const selector = `[data-sheet-element="${name}"]`;
    // An element taller than the screen is shot whole on a screen grown to hold it.
    const height = b.evaluate(
      `Math.ceil(document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect().height ?? 0)`,
    );
    b.run("set", "viewport", VIEWPORT[0], String(Math.max(Number(VIEWPORT[1]), height + 32)));
    b.run("scrollintoview", selector);
    b.run("screenshot", selector, join(out, fileOf(name)));
    b.run("set", "viewport", ...VIEWPORT);
    return { name: `sheet: ${name}`, ready: true, presses: [], checks: [] };
  });
};

/** A game's map once a player can use it: its scene's route, and the entry's own "world-interactive" milestone. */
const SCENE_READY = `/\\/(map|hex)$/.test(location.pathname) && (window.__eternumGameEntryTimeline ?? []).some((entry) => entry.name === "world-interactive")`;
/** A finished game's map loads its whole end state before its scene is ready. */
const END_MAP_MS = 180_000;

/** The newest settled game in the directory's history, as the app reads it, or null when there is none. */
const NEWEST_FINISHED = `(async () => {
  const history = await (await fetch("/api/directory/history?limit=1", { cache: "no-store" })).json();
  const game = history.games?.[0];
  return game ? { chainId: game.chainId, gameId: game.game_id, name: game.name, status: game.status } : null;
})()`;

/** Marks the Results page's "See the end map" for the browser's click; false when the page has none. */
const MARK_END_MAP = `(() => {
  const button = [...document.querySelectorAll("button")].find((candidate) => candidate.innerText.trim() === "See the end map");
  button?.setAttribute("data-proof-press", "end-map");
  return button !== undefined;
})()`;

/**
 * The fixture Results' "See the end map", pressed: it must lead to the game's own entry as a spectator, the address
 * Play's Watch uses (play-route.ts, buildEntryHref). The game page it opens is left at once: its fixture chain is not
 * a live one.
 */
const END_MAP_ADDRESS = {
  path: "/lab/app/season-over/results/0x5245414c4d53-3?capture=1",
  leads: "/g/0x5245414c4d53/3?spectate=true",
};

const proveEndMapAddress = async (b, baseUrl) => {
  const record = { name: "results-end-map", ready: false, presses: [], checks: [] };
  b.run("open", `${baseUrl}${END_MAP_ADDRESS.path}`, "--ignore-https-errors");
  if (!(await waitFor(b, MARK_END_MAP, READY_MS))) return { ...record, error: "no See the end map on the Results" };
  const refused = clickAsPlayer(b, '[data-proof-press="end-map"]');
  await waitFor(b, `location.pathname.startsWith("/g/")`, READY_MS);
  const led = pathOf(b.url());
  b.run("open", "about:blank");
  record.presses.push({ press: "See the end map", status: refused ?? "led", led });
  record.checks.push({ check: "See the end map leads to the game, watched", ok: led === END_MAP_ADDRESS.leads, led });
  record.ready = true;
  return record;
};

const END_MAP_SHOWN = `["Spectating", "Game finished"].every((word) => document.body.innerText.includes(word)) && document.querySelector('.ui-table-row[aria-label$=" points"]') !== null`;
const SPECTATING_AS = `/Spectating\\s+as \\S+/.test(document.body.innerText)`;

const SEEN_ON_THE_MAP = `({
  path: location.pathname + location.search,
  canvas: document.querySelector("canvas") !== null,
  hud: ["Spectating", "Game finished"].filter((word) => document.body.innerText.includes(word)),
  refused: document.body.innerText.includes("This game has ended."),
  standings: [...document.querySelectorAll('.ui-table-row[aria-label$=" points"]')].map((row) => row.getAttribute("aria-label")),
  noStandings: document.body.innerText.includes("No points scored yet"),
  // A signed-in spectator's identity chip reads "Spectating", then "as <name>".
  spectatingAs: /Spectating\\s+as (\\S+)/.exec(document.body.innerText)?.[1] ?? null,
})`;

/**
 * A finished game's end map, from the app: its Results opened as anyone reads them, "See the end map" pressed as a
 * player presses it, and the map it opens held until its scene is ready, its standings ranking the game's players.
 * With a saved signed-in state (`--state <file>`, agent-browser's `state save`) the spectator is a signed-in player,
 * whose account connects to the game once it is open. The game's page is left once shot.
 */
const proveEndMap = async (b, baseUrl, out, state) => {
  const record = { name: state ? "end-map-signed-in" : "end-map", ready: false, presses: [], checks: [] };
  if (state) b.run("--state", state, "open", "about:blank");
  b.run("open", `${baseUrl}/`, "--ignore-https-errors");
  record.game = (await waitFor(b, DRAWN, READY_MS)) ? b.evaluate(NEWEST_FINISHED) : null;
  if (!record.game) return { ...record, error: "no finished game in the directory's history" };
  const { chainId, gameId } = record.game;
  b.run("open", `${baseUrl}/results/${chainId}-${gameId}`, "--ignore-https-errors");
  if (!(await waitFor(b, `${MARK_END_MAP}`, READY_MS)))
    return { ...record, error: "no See the end map on its Results" };
  await waitFor(b, PAGE_AT_REST, READY_MS);
  b.run("screenshot", join(out, "end-map-1-results.png"));
  const refused = clickAsPlayer(b, '[data-proof-press="end-map"]');
  const reached = refused === null && (await waitFor(b, SCENE_READY, END_MAP_MS));
  record.presses.push({
    press: "See the end map",
    status: reached ? "led" : (refused ?? "failed"),
    led: pathOf(b.url()),
  });
  if (reached) await waitFor(b, state ? `${END_MAP_SHOWN} && ${SPECTATING_AS}` : END_MAP_SHOWN, READY_MS);
  b.run("screenshot", join(out, "end-map-2-map.png"));
  const seen = b.evaluate(SEEN_ON_THE_MAP);
  record.checks.push(
    { check: "it opens the finished game", ok: seen.path.startsWith(`/g/${chainId.toLowerCase()}/${gameId}/`), seen },
    { check: "watched, not played", ok: seen.path.includes("spectate=true") },
    { check: "its map draws, the doorway gone", ok: seen.canvas && !seen.refused },
    { check: "the HUD says it is watched and finished", ok: seen.hud.length === 2 },
    // A store left incomplete reads a player who never scored as unknown, and the standings empty.
    { check: "its standings rank the game's players", ok: seen.standings.length > 0 && !seen.noStandings },
    ...(state
      ? [
          {
            check: "the identity chip names the signed-in player, spectating",
            ok: seen.spectatingAs !== null,
          },
        ]
      : []),
  );
  b.run("open", "about:blank");
  record.ready = true;
  return record;
};

/** Marks the first control whose first line is `words` (a row's name over its value) for the browser's click. */
const markPress = (words, name) => `(() => {
  const control = [...document.querySelectorAll("button, a")].find((candidate) => candidate.innerText.trim().split("\\n")[0].trim() === ${JSON.stringify(words)});
  control?.setAttribute("data-proof-press", ${JSON.stringify(name)});
  return control !== undefined;
})()`;

/** Presses a control by its words as a player does: scrolled to and clicked by the browser. */
const press = async (b, record, words) => {
  const name = words.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  if (!b.evaluate(markPress(words, name))) {
    record.presses.push({ press: words, status: "not on the page" });
    return false;
  }
  const refused = clickAsPlayer(b, `[data-proof-press="${name}"]`);
  record.presses.push({ press: words, status: refused ?? "led" });
  if (refused === null) await waitFor(b, PAGE_AT_REST, READY_MS);
  return refused === null;
};

/** Every button on the page, its words: a page's buttons stand in the body, its head's end (desktop) or its foot (phone). */
const buttonsSaid = `[...document.querySelectorAll("[data-band] button")].map((button) => button.innerText.trim())`;

/**
 * qa-app-1's findings, each pressed on the real pages over the app lab's fixtures as a player presses them, at the
 * desktop and on a phone where the finding is a phone's (reports/qa1-app.md).
 */
const QA1_CASES = [
  {
    name: "play-season-players",
    path: "no-realm",
    more: (b) => {
      const chips = b.evaluate(
        `[...document.querySelectorAll(".app-chip")].map((chip) => chip.innerText.trim()).filter((text) => /\\bplayers?\\b/i.test(text))`,
      );
      return [
        {
          check: "a season's players are counted in the right number (qa-app-2 P3-12)",
          ok: chips.length > 0 && chips.every((chip) => /^(1 player|[\d,]+ players)$/.test(chip)),
          chips,
        },
      ];
    },
  },
  {
    name: "share-results",
    path: "season-over/results/0x5245414c4d53-3",
    act: (b, record) => press(b, record, "Share"),
    more: (b) => {
      const seen = b.evaluate(`({
        text: document.body.innerText,
        dialog: document.querySelector('[role="dialog"]') !== null,
        buttons: ${buttonsSaid},
        shown: document.querySelector("output")?.innerText ?? null,
      })`);
      return [
        {
          check: "no old 'Game In Review' walkthrough opens (P2-1)",
          ok: !/game in review/i.test(seen.text) && !seen.dialog,
        },
        {
          check: "Share hands on the page's own line and address: copied, or shown to select (P2-1)",
          ok: seen.buttons.includes("Link copied") || /\/results\/0x5245414c4d53-7$/.test(seen.shown ?? ""),
          seen: { buttons: seen.buttons, shown: seen.shown },
        },
      ];
    },
  },
  {
    name: "terms-no-place",
    path: "home/terms",
    more: (b) => [
      {
        check: "no place is current on a legal page (P3-3)",
        ok: b.evaluate(`document.querySelectorAll('[data-role="tab"][aria-current="page"]').length === 0`),
      },
    ],
  },
  {
    name: "season-chips",
    path: "season-running/season",
    more: (b) => {
      const chips = b.evaluate(
        `[...document.querySelectorAll(".app-board__row .app-board__figure")].slice(0, 2).map((chip) => [chip.innerText.trim(), chip.title, chip.textContent])`,
      );
      return [
        {
          check: "a board row's counts say what they count, on hover and when read (P3-7)",
          ok:
            chips.length === 2 &&
            chips[0][1] === "sites cleared" &&
            chips[1][1] === "LORDS" &&
            /sites cleared$/.test(chips[0][2]),
          chips,
        },
      ];
    },
  },
  {
    name: "settings-name",
    path: "home/profile/settings",
    act: (b, record) => press(b, record, "Name"),
    more: (b) => {
      const claim = b.evaluate(
        `[...document.querySelectorAll("button")].find((button) => button.innerText.trim() === "Save name")?.disabled ?? null`,
      );
      return [{ check: "Save name is off for the name already held (P3-6)", ok: claim === true, claim }];
    },
  },
  {
    name: "you-no-games",
    path: "no-games/profile",
    // The desktop's: its right half holds the games; a phone lists them under the card, and none yet shows nothing.
    desktopOnly: true,
    more: (b) => [
      {
        check: "with no finished game, the right half says where they will show (P3-9)",
        ok: b.evaluate(`document.body.innerText.includes("Your finished games will show here.")`),
      },
    ],
  },
  {
    name: "you-unnamed",
    path: "unnamed/profile",
    more: (b) => {
      const buttons = b.evaluate(buttonsSaid);
      return [
        {
          check: "a session with no name has Sign out (qa-blitz-1 #3)",
          ok: buttons.includes("Sign out") && buttons.includes("Save name"),
          buttons,
        },
      ];
    },
  },
  {
    name: "settings-unnamed",
    path: "unnamed/profile/settings",
    more: (b) => {
      const buttons = b.evaluate(buttonsSaid);
      return [
        {
          check: "and in Settings too (qa-blitz-1 #3)",
          ok: buttons.includes("Sign out") && buttons.includes("Save name"),
          buttons,
        },
      ];
    },
  },
];

/** The phone's: the card says what the desktop's says (a board's rows are measured by `boards`). */
const QA1_PHONE_CASES = [
  {
    name: "phone-you",
    path: "home/profile",
    more: (b) => [
      {
        check: "the card opens on the player's name, never a stand-in (P3-4)",
        ok: b.evaluate(
          `(() => { const body = document.querySelector('[data-band="body"]'); return body !== null && !/\\bLord [0-9a-f]{4}\\b/.test(body.innerText); })()`,
        ),
      },
    ],
  },
];

/**
 * A Frontier season's end (season-recap.tsx) as the player meets it: over the HUD (prod's Playtest read by its third
 * place, then with LORDS still to withdraw, a payout wallet linked or not) and on Results with a podium of one, two and
 * three places, at three laptop sizes and on a phone (each card of its story shot in turn). Over the HUD on each laptop
 * the whole recap, its steps included, stands on one screen; no word in the deck reads under the app's 14 px; each podium place has its numeral, portrait and name on one line and its counts under the name, in
 * columns shared from place to place, and the places stand centred in their card; 1 Copy image hands over the deck at
 * the size it is shared, and 2 Post on X opens X's post with the season's line and its Results.
 */
const RECAP_PAGES = {
  cover: "/lab/kit/hud/season-over",
  "cover-payout": "/lab/kit/hud/season-over-payout",
  "cover-link-wallet": "/lab/kit/hud/season-over-payout-no-wallet",
  "results-one": "/lab/app/season-over-one/results/0x5245414c4d53-3",
  "results-two": "/lab/app/season-over-two/results/0x5245414c4d53-3",
  "results-three": "/lab/app/season-over/results/0x5245414c4d53-3",
};
const RECAP_SIZES = [["1440", "900"], ["1366", "768"], ["1280", "720"], PHONE];
/** The deck's cuts, at the size each is shared (season-recap.tsx's CUTS). */
const SHARED_SIZE = { wide: "1200x675", tall: "1080x1350" };
/** How far apart, in pixels, two edges or centres may stand and still read as lined up. */
const LINED_UP = 2;

const recapMeasure = `(() => {
  const box = (element) => element?.getBoundingClientRect();
  const recap = document.querySelector(".season-recap");
  const scaler = document.querySelector(".season-recap__scaler");
  const scale = box(scaler).width / scaler.offsetWidth;
  const words = [...document.querySelectorAll(".season-deck *")].filter((element) =>
    [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim()),
  );
  const smallest = Math.min(...words.map((element) => parseFloat(getComputedStyle(element).fontSize) * scale));
  const card = document.querySelector('.season-deck [data-card="podium"]');
  const cardStyle = getComputedStyle(card);
  const title = box(card.querySelector(".season-card__title"));
  const list = box(card.querySelector(".season-card__podium"));
  const places = [...card.querySelectorAll(".season-card__podium li")].map((place) => {
    const unheld = place.querySelector(".season-card__unheld");
    const name = unheld ?? place.querySelector(".season-card__holder > span > :last-child");
    const portrait = unheld ? null : place.querySelector(".season-card__holder > span > :first-child");
    const centre = (element) => element && box(element).top + box(element).height / 2;
    return {
      numeral: centre(place.querySelector("b")),
      portrait: centre(portrait),
      name: centre(name),
      nameStart: box(name).left + (unheld ? parseFloat(getComputedStyle(unheld).paddingLeft) * scale : 0),
      sites: box(place.querySelector(".season-card__count:not([data-tone])"))?.left ?? null,
      lords: box(place.querySelector('.season-card__count[data-tone="gold"]'))?.left ?? null,
    };
  });
  const steps = box(document.querySelector(".season-recap__steps"));
  // A card cuts what runs past its edge: anything drawn in it that reaches beyond its box is lost.
  const spilled = [...document.querySelectorAll(".season-card")]
    .filter((each) => {
      const edge = box(each);
      return [...each.querySelectorAll("*")].some((inside) => {
        const drawn = box(inside);
        return drawn.width > 0 && (drawn.bottom > edge.bottom + 1 || drawn.right > edge.right + 1);
      });
    })
    .map((each) => each.dataset.card);
  return {
    spilled,
    cut: recap.dataset.cut,
    cover: recap.hasAttribute("data-cover"),
    scrolls: recap.hasAttribute("data-cover") ? recap.scrollHeight > recap.clientHeight : document.documentElement.scrollHeight > innerHeight,
    stepsBottom: Math.round(steps.bottom),
    screen: innerHeight,
    scale: Math.round(scale * 1000) / 1000,
    smallest: Math.round(smallest * 10) / 10,
    places,
    above: title.top - (box(card).top + parseFloat(cardStyle.paddingTop) * scale),
    below: box(card).bottom - parseFloat(cardStyle.paddingBottom) * scale - list.bottom,
  };
})()`;

const linedUp = (values) => {
  const known = values.filter((value) => value !== null);
  return known.length === 0 || Math.max(...known) - Math.min(...known) <= LINED_UP;
};

const recapChecks = (drawn) => [
  {
    check: "over the HUD on a desktop, the whole recap, its steps included, stands on one screen",
    ok: !drawn.cover || drawn.cut === "tall" || (!drawn.scrolls && drawn.stepsBottom <= drawn.screen),
    drawn: { stepsBottom: drawn.stepsBottom, screen: drawn.screen, scale: drawn.scale },
  },
  { check: "no word in the deck reads under 14 px", ok: drawn.smallest >= 14 - 0.05, smallest: drawn.smallest },
  { check: "nothing in a card runs past its edge", ok: drawn.spilled.length === 0, spilled: drawn.spilled },
  {
    check: "each podium place has its numeral, portrait and name on one line",
    ok: drawn.places.every(({ numeral, portrait, name }) => linedUp([numeral, portrait, name])),
    places: drawn.places,
  },
  {
    check: "the places' names, sites and LORDS each stand in one column, the sites under the names",
    ok:
      linedUp(drawn.places.flatMap(({ nameStart, sites }) => [nameStart, sites])) &&
      linedUp(drawn.places.map(({ lords }) => lords)),
  },
  {
    check: "the podium stands centred in its card",
    ok: Math.abs(drawn.above - drawn.below) <= LINED_UP * 2,
    above: drawn.above,
    below: drawn.below,
  },
];

/** The story's card against its frame: how far its left and right edges stand from the frame's. */
const STORY_CARD = `document.querySelector(".season-recap__frame")?.dataset.card`;
const storyCardShown = `(() => {
  const frame = document.querySelector(".season-recap__frame");
  const card = document.querySelector('.season-card[data-card="' + frame.dataset.card + '"]').getBoundingClientRect();
  const edge = frame.getBoundingClientRect();
  return { card: frame.dataset.card, left: Math.round(card.left - edge.left), right: Math.round(card.right - edge.right) };
})()`;

/**
 * Where the two steps to post leave the page, recorded as they leave it: the PNG Copy image hands the clipboard (its
 * size), and the address Post on X asks a new tab for. The browser's clipboard and tab are the boundary; the deck is
 * drawn, made into its image and handed over by the app itself.
 */
const POST_BOUNDARY = `(() => {
  window.__proofPost = { copied: null, opened: null };
  navigator.clipboard.write = async ([item]) => {
    const image = await createImageBitmap(await item.getType("image/png"));
    window.__proofPost.copied = image.width + "x" + image.height;
  };
  window.open = (url) => {
    window.__proofPost.opened = String(url);
    return null;
  };
  return true;
})()`;

/** The X post's address, read: X's intent, its line and the Results address it carries. */
const postSaid = `(() => {
  const opened = window.__proofPost.opened && new URL(window.__proofPost.opened);
  return opened && { at: opened.origin + opened.pathname, text: opened.searchParams.get("text"), url: opened.searchParams.get("url") };
})()`;

/** The two steps to post, pressed as a player presses them: 1 Copy image, then 2 Post on X. */
const postStepChecks = async (b, cut) => {
  const step = (kind) => `.season-recap__steps button[data-kind="${kind}"]:has(.share-steps__number)`;
  b.evaluate(POST_BOUNDARY);
  const copyRefused = clickAsPlayer(b, step("secondary"));
  await waitFor(b, "window.__proofPost.copied !== null", READY_MS);
  const copied = b.evaluate("window.__proofPost.copied");
  const postRefused = clickAsPlayer(b, step("primary"));
  await waitFor(b, "window.__proofPost.opened !== null", READY_MS);
  const post = b.evaluate(postSaid);
  return [
    {
      check: "1 Copy image hands the clipboard the deck at the size it is shared",
      ok: !copyRefused && copied === SHARED_SIZE[cut],
      copied,
      refused: copyRefused,
    },
    {
      check: "2 Post on X opens X's post with the season's line and its Results",
      ok:
        !postRefused &&
        post?.at === "https://x.com/intent/tweet" &&
        Boolean(post.text) &&
        /\/results\//.test(post.url ?? ""),
      post,
      refused: postRefused,
    },
  ];
};

const shootRecap = async (b, baseUrl, out, name, path) => {
  b.run("open", `${baseUrl}${path}`, "--ignore-https-errors");
  const record = {
    name,
    ready: await waitFor(b, `document.querySelector(".season-deck") !== null`, READY_MS),
    presses: [],
    checks: [],
  };
  if (!record.ready) return record;
  await waitFor(b, PAGE_AT_REST, READY_MS);
  b.run("screenshot", join(out, `${name}.png`));
  const drawn = b.evaluate(recapMeasure);
  record.checks.push(...recapChecks(drawn));
  if (drawn.cut === "tall") {
    const shownWhole = [];
    for (const at of [2, 3, 4]) {
      const before = b.evaluate(STORY_CARD);
      const refused = clickAsPlayer(b, ".season-recap__next");
      record.presses.push({ press: "Next card", status: refused ?? "led" });
      // The story slides to the next card: it is shot once the slide, begun by now, has stopped.
      await waitFor(
        b,
        `${STORY_CARD} !== ${JSON.stringify(before)} && document.getAnimations().every((animation) => animation.playState !== "running")`,
        READY_MS,
      );
      b.run("screenshot", join(out, `${name}-card${at}.png`));
      shownWhole.push(b.evaluate(storyCardShown));
    }
    record.checks.push({
      check: "each card of the story stands whole in its frame",
      ok: shownWhole.every(({ left, right }) => Math.abs(left) <= LINED_UP && Math.abs(right) <= LINED_UP),
      shownWhole,
    });
  }
  record.checks.push(...(await postStepChecks(b, drawn.cut)));
  return record;
};

const recapRecords = async (b, baseUrl, out) => {
  const records = [];
  for (const size of RECAP_SIZES) {
    b.run("set", "viewport", ...size);
    for (const [page, path] of Object.entries(RECAP_PAGES))
      records.push(await shootRecap(b, baseUrl, out, `recap-${page}-${size.join("x")}`, path));
  }
  b.run("set", "viewport", ...VIEWPORT);
  return records;
};

const BOARD_PAGES = [
  {
    name: "season",
    path: "season-running/season",
    stills: [{ name: "frontier", selector: '[data-age="frontier"]' }],
  },
];

/** Each board's rows: per row, each cell's left and right edge, and where each figure's value ends. */
const boardMeasure = `(() => {
  const edges = (element) => {
    const box = element.getBoundingClientRect();
    return { left: Math.round(box.left * 10) / 10, right: Math.round(box.right * 10) / 10 };
  };
  const valueEnd = (figure) => {
    const walker = document.createTreeWalker(figure, NodeFilter.SHOW_TEXT);
    let last = null;
    for (let node = walker.nextNode(); node; node = walker.nextNode())
      if (node.textContent.trim() && !node.parentElement.closest(".sr-only")) last = node;
    if (!last) return null;
    const range = document.createRange();
    range.selectNodeContents(last);
    return Math.round(range.getBoundingClientRect().right * 10) / 10;
  };
  // A name's text cut cleanly: inside its cell, or ended by an ellipsis on an element that stays inside the cell.
  const cutCleanly = (name) => {
    const edge = name.getBoundingClientRect().right + 0.5;
    const walker = document.createTreeWalker(name, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(node);
      if (!node.textContent.trim() || range.getBoundingClientRect().right <= edge) continue;
      const holder = node.parentElement;
      if (getComputedStyle(holder).textOverflow !== "ellipsis" || holder.getBoundingClientRect().right > edge) return false;
    }
    return true;
  };
  // The board's scroll area, and where the player's own row stands against its place (right under the row before it).
  const scrollOf = (board) => {
    const area = board.closest(".app-board-scroll");
    const box = area.getBoundingClientRect();
    const own = board.querySelector(".app-board__item[data-own]");
    const before = own?.previousElementSibling;
    const place = own && (before ? before.getBoundingClientRect().bottom : board.getBoundingClientRect().top);
    const at = own?.getBoundingClientRect();
    return {
      rowsTall: Number(area.style.getPropertyValue("--app-board-rows")),
      rowPx: parseFloat(getComputedStyle(area).getPropertyValue("--app-board-row")),
      height: Math.round(box.height * 10) / 10,
      overflows: area.scrollHeight > area.clientHeight + 1,
      own: at && {
        placeBelow: place + at.height > box.bottom + 0.5,
        atFoot: Math.abs(at.bottom - box.bottom) < 1.5,
        inPlace: Math.abs(at.top - place) < 1.5,
      },
    };
  };
  return [...document.querySelectorAll(".app-board")].map((board) => ({
    board: board.closest(".app-panel")?.querySelector("h2")?.innerText.trim() ?? null,
    scroll: scrollOf(board),
    rows: [...board.querySelectorAll(".app-board__row")].map((row) => {
      const name = row.querySelector(".app-board__name");
      return {
        text: row.innerText.replace(/\s+/g, " ").trim(),
        lead: edges(row.querySelector(".app-board__lead")),
        name: { ...edges(name), cutCleanly: cutCleanly(name) },
        figures: [...row.querySelectorAll(".app-board__figure")].map((figure) =>
          figure.childElementCount === 0 ? null : { ...edges(figure), value: valueEnd(figure) },
        ),
      };
    }),
  }));
})()`;

/** The largest spread of `values` (nulls, an empty cell, left out). */
const spread = (values) => {
  const known = values.filter((value) => value !== null && value !== undefined);
  return known.length === 0 ? 0 : Math.max(...known) - Math.min(...known);
};

/** Each column of a board, by its cells down the rows. */
const columnsOf = ({ rows }) => {
  const figures = Math.max(0, ...rows.map((row) => row.figures.length));
  return [
    { column: "lead", cells: rows.map((row) => row.lead) },
    { column: "name", cells: rows.map((row) => row.name) },
    ...Array.from({ length: figures }, (_, index) => ({
      column: `figure ${index + 1}`,
      cells: rows.map((row) => row.figures[index] ?? null),
    })),
  ];
};

const boardChecks = (b) => {
  const boards = b.evaluate(boardMeasure);
  return [
    { check: "the page draws its boards", ok: boards.length > 0 && boards.every((board) => board.rows.length > 1) },
    ...boards.flatMap((board) => {
      const columns = columnsOf(board).map(({ column, cells }) => ({
        column,
        left: spread(cells.map((cell) => cell?.left)),
        right: spread(cells.map((cell) => cell?.right)),
        value: spread(cells.map((cell) => cell?.value)),
      }));
      const crowded = board.rows.filter((row) => {
        const first = row.figures.find((figure) => figure !== null);
        return first && row.name.right > first.left;
      });
      const unclean = board.rows.filter((row) => !row.name.cutCleanly);
      const { scroll } = board;
      return [
        {
          check: `${board.board}: every place in a scroll ${scroll.rowsTall} rows tall, scrolling past them`,
          ok:
            scroll.height <= scroll.rowsTall * scroll.rowPx + 0.5 &&
            (board.rows.length <= scroll.rowsTall || scroll.overflows),
          rows: board.rows.length,
          scroll,
        },
        {
          check: `${board.board}: the player's own row waits at the foot while its place is below, else stands in it`,
          ok: !scroll.own || (scroll.own.placeBelow ? scroll.own.atFoot : scroll.own.inPlace),
          own: scroll.own,
        },
        {
          check: `${board.board}: every column stands at one x on every row, each value ending on one line`,
          ok: columns.every((column) => column.left <= 0.5 && column.right <= 0.5 && column.value <= 0.5),
          columns,
        },
        {
          check: `${board.board}: no name runs into its figures, a long one cut with an ellipsis`,
          ok: crowded.length === 0 && unclean.length === 0,
          crowded: crowded.map((row) => row.text),
          unclean: unclean.map((row) => row.text),
        },
      ];
    }),
  ];
};

const boardPages = (desktop) =>
  BOARD_PAGES.map(({ name, path, stills = [] }) => ({
    name: `board-${name}-${desktop ? "desktop" : "phone"}`,
    path: `/lab/app/${path}?capture=1`,
    more: boardChecks,
    stills,
  }));

const OWN_ROW_BOARDS = [
  {
    name: "frontier",
    path: "/lab/app/season-running/season?capture=1",
    row: '[data-age="frontier"] .app-board__item[data-own] > button',
    opens: `location.pathname.startsWith("/p/")`,
  },
  {
    // The lab room whose rows open their realm's detail: it opens on one, and its Close returns to the list.
    name: "hud-season",
    path: "/lab/kit/hud/season-detail?capture=1",
    first: 'button[aria-label="Close"]',
    row: ".ui-table-row[data-own]",
    opens: `document.querySelector(".ui-table-row") === null && document.body.innerText.includes("Visit")`,
  },
  {
    // The same with the player first, right under the column names: home is the scroll's top.
    name: "hud-season-first",
    path: "/lab/kit/hud/season-detail-first?capture=1",
    first: 'button[aria-label="Close"]',
    row: ".ui-table-row[data-own]",
    opens: `document.querySelector(".ui-table-row") === null && document.body.innerText.includes("Visit")`,
  },
];

/**
 * Where a board's own row stands in its scroll area against its place: the row read where the flow puts it, unstuck
 * for that one read, as own-place.ts reads it.
 */
const ownRowAt = (row) => `(() => {
  const row = document.querySelector(${JSON.stringify(row)});
  if (!row) return null;
  const pinned = row.closest(".app-board__item") ?? row;
  let area = pinned.parentElement;
  while (area && !/(auto|scroll)/.test(getComputedStyle(area).overflowY)) area = area.parentElement;
  const box = area.getBoundingClientRect();
  const head = parseFloat(getComputedStyle(pinned).getPropertyValue("--ui-table-head")) || 0;
  const at = pinned.getBoundingClientRect();
  pinned.style.position = "static";
  const place = pinned.getBoundingClientRect().top;
  pinned.style.position = "";
  const near = (left, right) => Math.abs(left - right) < 1.5;
  return {
    placeBelow: place + at.height > box.bottom + 0.5,
    placeAbove: place < box.top + head - 0.5,
    atFoot: near(at.bottom, box.bottom),
    atTop: near(at.top, box.top + head),
    inPlace: near(at.top, place),
    middle: Math.abs((at.top + at.bottom) / 2 - (box.top + head + box.bottom) / 2) < at.height,
    scrollEdge: area.scrollTop < 1 || area.scrollTop + area.clientHeight >= area.scrollHeight - 1,
  };
})()`;

/** Scrolls the page to the board's scroll area and that area to `to` ("foot": in sight; "end": its rows' end). */
const scrollBoard = (row, to) => `(() => {
  let area = document.querySelector(${JSON.stringify(row)})?.parentElement;
  while (area && !/(auto|scroll)/.test(getComputedStyle(area).overflowY)) area = area.parentElement;
  if (!area) return false;
  area.scrollIntoView({ block: "end" });
  if (${JSON.stringify(to)} === "end") area.scrollTop = area.scrollHeight;
  return true;
})()`;

const scrolledToItsEdge = (row) => `${ownRowAt(row)}?.scrollEdge === true`;

/** An app page drawn in its frame, or a HUD lab room drawn. */
const DRAWN_LAB = `document.querySelector("[data-layout], [data-kit-frame], .ui-panel, [data-lab]") !== null`;

/** Presses what `selector` finds with the browser's own click, where it stands; says whether there was one. */
const pressWhere = async (b, record, selector) => {
  try {
    b.run("click", selector);
  } catch {
    record.presses.push({ press: selector, status: "not on the page" });
    return false;
  }
  record.presses.push({ press: selector, status: "led" });
  await waitFor(b, PAGE_AT_REST, READY_MS);
  return true;
};

const ownRowRecord = async (b, baseUrl, out, board, desktop) => {
  const name = `own-row-${board.name}-${desktop ? "desktop" : "phone"}`;
  b.run("open", `${baseUrl}${board.path}`, "--ignore-https-errors");
  const record = { name, ready: await waitFor(b, DRAWN_LAB, READY_MS), presses: [], checks: [] };
  if (!record.ready) return record;
  await waitFor(b, PAGE_AT_REST, READY_MS);
  if (board.first) await pressWhere(b, record, board.first);
  b.evaluate(scrollBoard(board.row, "foot"));
  await waitFor(b, scrolledToItsEdge(board.row), READY_MS);
  const rest = b.evaluate(ownRowAt(board.row));
  record.checks.push({
    check: "at rest, the own row waits at the foot while its place is below, else stands in it",
    ok: rest !== null && (rest.placeBelow ? rest.atFoot : rest.inPlace),
    rest,
  });
  b.run("screenshot", join(out, `${name}-rest.png`));
  b.evaluate(scrollBoard(board.row, "end"));
  await waitFor(b, scrolledToItsEdge(board.row), READY_MS);
  const past = b.evaluate(ownRowAt(board.row));
  record.checks.push({
    check: "scrolled past its place, the own row waits at the top of the scroll, under any head",
    ok: past?.placeAbove === true && past.atTop,
    past,
  });
  b.run("screenshot", join(out, `${name}-past.png`));
  await pressWhere(b, record, board.row);
  const found = b.evaluate(ownRowAt(board.row));
  record.checks.push({
    check:
      "pressed there, its place comes to the middle of the scroll (or its edge, for first place) and nothing opens",
    ok:
      found?.inPlace === true &&
      (found.middle || found.scrollEdge) &&
      !found.placeAbove &&
      !found.placeBelow &&
      b.evaluate(board.opens) === false,
    found,
  });
  b.run("screenshot", join(out, `${name}-found.png`));
  await pressWhere(b, record, board.row);
  record.checks.push({
    check: "pressed again in its place, it does what its row does",
    ok: b.evaluate(board.opens) === true,
  });
  b.run("screenshot", join(out, `${name}-opened.png`));
  return record;
};

const ownRowRecords = async (b, baseUrl, out) => {
  const records = [];
  for (const [desktop, viewport] of [
    [true, VIEWPORT],
    [false, PHONE],
  ]) {
    b.run("set", "viewport", ...viewport);
    for (const board of OWN_ROW_BOARDS) records.push(await ownRowRecord(b, baseUrl, out, board, desktop));
  }
  b.run("set", "viewport", ...VIEWPORT);
  return records;
};

const BOARD_FIELDS = [87, 1000, 3000];
const BOARD_LOAD_RUNS = 3;
const BOARD_DEVICES = [
  { name: "desktop", viewport: VIEWPORT },
  { name: "phone", viewport: PHONE },
];
const FRONTIER_ROWS = '[data-age="frontier"] .app-board__item';
/** How long a refresh is waited for after the board is drawn: its 30 s interval and a margin. */
const REFRESH_WAIT_MS = 40_000;

/**
 * Opens Season from Play as a link does (its address pushed, the router told) and times it to the frame after the board
 * holds `field` rows, with the longest frame between.
 */
const openSeasonWatched = (field) => `(() => {
  window.__boardOpen = null;
  const start = performance.now();
  history.pushState(null, "", "/lab/app/season-running/season" + location.search);
  dispatchEvent(new PopStateEvent("popstate"));
  const frames = [];
  let last = performance.now();
  const tick = (now) => {
    frames.push(now - last);
    last = now;
    if (document.querySelectorAll(${JSON.stringify(FRONTIER_ROWS)}).length >= ${field}) {
      requestAnimationFrame((end) => {
        window.__boardOpen = { openMs: Math.round(end - start), longestFrameMs: Math.round(Math.max(...frames, end - last)) };
      });
    } else requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return true;
})()`;

/** The next change Herald's refresh makes on the board: the frame it lands in, and how long after the watch began. */
const WATCH_BOARD_REFRESH = `(() => {
  window.__boardRefresh = null;
  const board = document.querySelector(${JSON.stringify(FRONTIER_ROWS)}).parentElement;
  const began = performance.now();
  let changed = null;
  let last = began;
  const observer = new MutationObserver(() => { if (changed === null) changed = performance.now(); });
  observer.observe(board, { subtree: true, childList: true, characterData: true });
  const tick = (now) => {
    if (changed !== null && changed <= now) {
      observer.disconnect();
      window.__boardRefresh = { frameMs: Math.round(now - last), afterMs: Math.round(changed - began) };
      return;
    }
    last = now;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return true;
})()`;

/** 120 frames scrolling the board 120 px each: the frames' median, 95th percentile and longest. */
const SCROLL_BOARD = `(async () => {
  let area = document.querySelector(${JSON.stringify(FRONTIER_ROWS)}).parentElement;
  while (area && !/(auto|scroll)/.test(getComputedStyle(area).overflowY)) area = area.parentElement;
  area.scrollTop = 0;
  const frames = [];
  let last = await new Promise(requestAnimationFrame);
  for (let step = 0; step < 120; step += 1) {
    area.scrollTop += 120;
    const now = await new Promise(requestAnimationFrame);
    frames.push(now - last);
    last = now;
  }
  frames.sort((a, b) => a - b);
  const at = (share) => Math.round(frames[Math.min(frames.length - 1, Math.floor(share * frames.length))] * 10) / 10;
  return { medianMs: at(0.5), p95Ms: at(0.95), maxMs: at(1) };
})()`;

/** The bytes of the two reads the boards make, as the page receives them. */
const BOARD_READ_BYTES = `Promise.all([
  fetch("https://lab.invalid/games/1/leaderboard").then((response) => response.text()),
  fetch("/api/ratings/top?player=0x1").then((response) => response.text()),
]).then(([board, ratings]) => ({ heraldBoard: board.length, ratingsTop: ratings.length }))`;

const boardLoadRecord = async (b, baseUrl, out, { field, device, run }) => {
  const name = `board-load-${field}-${device.name}-${run}`;
  b.run("open", `${baseUrl}/lab/app/season-running?capture=1&field=${field}`, "--ignore-https-errors");
  const record = {
    name,
    ready: await waitFor(b, DRAWN, READY_MS),
    presses: [],
    checks: [],
    load: { before: loadavg()[0] },
  };
  if (!record.ready) return record;
  await waitFor(b, PAGE_AT_REST, READY_MS);
  b.evaluate(openSeasonWatched(field));
  const opened = await waitFor(b, "window.__boardOpen !== null", READY_MS);
  record.open = opened ? b.evaluate("window.__boardOpen") : null;
  b.evaluate(WATCH_BOARD_REFRESH);
  const refreshed = await waitFor(b, "window.__boardRefresh !== null", REFRESH_WAIT_MS);
  record.refresh = refreshed ? b.evaluate("window.__boardRefresh") : null;
  record.scroll = b.evaluate(SCROLL_BOARD);
  if (run === 1) record.bytes = b.evaluate(BOARD_READ_BYTES);
  b.run("screenshot", join(out, `${name}.png`));
  record.load.after = loadavg()[0];
  record.checks.push(
    { check: `Season opened with all ${field} of Frontier's rows drawn`, ok: record.open !== null, open: record.open },
    { check: "Herald's 30 s refresh landed on the board", ok: record.refresh !== null, refresh: record.refresh },
    { check: "the board scrolled", ok: record.scroll !== null, scroll: record.scroll },
  );
  return record;
};

/** Each field and device's runs, as median and range, beside the records they come from. */
const boardLoadSummary = (records) =>
  BOARD_FIELDS.flatMap((field) =>
    BOARD_DEVICES.map((device) => {
      const runs = records.filter((record) => record.name.startsWith(`board-load-${field}-${device.name}-`));
      const spread = (read) => {
        const values = runs
          .map(read)
          .filter((value) => typeof value === "number")
          .sort((a, b) => a - b);
        return values.length
          ? { median: values[Math.floor(values.length / 2)], min: values[0], max: values.at(-1), runs: values.length }
          : null;
      };
      return {
        field,
        device: device.name,
        openMs: spread((run) => run.open?.openMs),
        openLongestFrameMs: spread((run) => run.open?.longestFrameMs),
        refreshFrameMs: spread((run) => run.refresh?.frameMs),
        scrollMedianMs: spread((run) => run.scroll?.medianMs),
        scrollP95Ms: spread((run) => run.scroll?.p95Ms),
        scrollMaxMs: spread((run) => run.scroll?.maxMs),
        loadAverage: spread((run) => run.load?.after),
        bytes: runs.find((run) => run.bytes)?.bytes ?? null,
      };
    }),
  );

const boardLoadRecords = async (b, baseUrl, out) => {
  const records = [];
  for (const device of BOARD_DEVICES) {
    b.run("set", "viewport", ...device.viewport);
    for (const field of BOARD_FIELDS)
      for (let run = 1; run <= BOARD_LOAD_RUNS; run += 1)
        records.push(await boardLoadRecord(b, baseUrl, out, { field, device, run }));
  }
  b.run("set", "viewport", ...VIEWPORT);
  return [
    ...records,
    { name: "board-load-summary", ready: true, presses: [], checks: [], summary: boardLoadSummary(records) },
  ];
};

const LANDING_PAGES = [
  { name: "play", path: "", drawn: `document.querySelector('[data-age="frontier"] img') !== null` },
  {
    name: "season",
    path: "/season",
    drawn: `document.querySelector(".app-board__item") !== null && document.querySelector("[data-race-stage][data-ready]") !== null`,
  },
];
const LANDING_FIELDS = [
  { name: "best", screen: "season-running", query: "" },
  { name: "worst", screen: "season-crowded", query: "&field=1000" },
];
const PAGE_WORDS = `document.querySelector("[data-layout]").innerText.split(/\\s+/).filter((word) => /[\\p{L}\\p{N}]/u.test(word)).length`;

const landingRecord = async (b, devTools, baseUrl, out, { page, field, size }) => {
  const name = `landing-${page.name}-${field.name}-${size.name}`;
  b.run("open", `${baseUrl}/lab/app/${field.screen}${page.path}?capture=1${field.query}`, "--ignore-https-errors");
  const record = { name, ready: await waitFor(b, page.drawn, READY_MS), presses: [], checks: [] };
  if (!record.ready) return record;
  await waitFor(b, PAGE_AT_REST, READY_MS);
  await waitFor(b, picturesLoaded("[data-layout]"), READY_MS);
  record.still = await shootPage(devTools, out, name);
  record.words = b.evaluate(PAGE_WORDS);
  record.checks.push(...pageChecks(b), { check: "the race's goal stands over the race", ok: b.evaluate(GOAL_ON_TOP) });
  if (b.evaluate(CHIP_PRESSED)) record.tip = await shootTip(b, devTools, out, `${name}-tip`);
  if (b.evaluate(BOOK_PRESSED)) record.book = await shootNote(b, devTools, out, `${name}-book`);
  return record;
};

const GOAL_ON_TOP = `(() => {
  const goal = document.querySelector("[data-race-goal]");
  const box = goal?.getBoundingClientRect();
  return Boolean(box) && goal.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
})()`;
const BANE_CHIP = "[data-aspect-badges] button[data-badge-kind=bane]";
const CHIP_PRESSED = `(() => { const chip = document.querySelector(${JSON.stringify(BANE_CHIP)}); chip?.click(); return Boolean(chip); })()`;
const CHIP_OPEN = `document.querySelector(${JSON.stringify(`${BANE_CHIP}[aria-expanded=true]`)}) !== null`;
const CHIP_LINE = `document.querySelector(${JSON.stringify(BANE_CHIP)}).parentElement.querySelector("[role=tooltip]").innerText`;

const shootTip = async (b, devTools, out, name) => {
  if (!(await waitFor(b, CHIP_OPEN, READY_MS))) return { line: null };
  return { line: b.evaluate(CHIP_LINE), still: await shootPage(devTools, out, name) };
};
const BOOK_PRESSED = `(() => { const book = document.querySelector(".whats-new-button button"); book?.click(); return Boolean(book); })()`;
const NOTE_OPEN = `document.querySelector("[role=dialog] [data-note-title]") !== null`;

const shootNote = async (b, devTools, out, name) =>
  (await waitFor(b, NOTE_OPEN, READY_MS)) ? shootPage(devTools, out, name) : null;

const landingRecords = async (b, baseUrl, out) => {
  const devTools = await openPageDevTools({ run: (args) => b.run(...args) });
  const records = [];
  try {
    for (const size of [PROOF_SIZES.s22, PROOF_SIZES.desktop]) {
      await holdSize(devTools, size);
      for (const page of LANDING_PAGES)
        for (const field of LANDING_FIELDS)
          records.push(await landingRecord(b, devTools, baseUrl, out, { page, field, size }));
    }
  } finally {
    devTools.close();
  }
  return records;
};

const WALLET_PAY_LISTS = { long: "pick-every", short: "pick-one" };
const walletPayLayout = `(() => {
  const drawer = document.querySelector("[data-shop-checkout-drawer]");
  const bar = drawer.querySelector("[data-wallet-pay-actions]").getBoundingClientRect();
  const scroller = drawer.querySelector("[data-wallet-pay] > :first-child");
  const shownOf = (element) => {
    let { top, bottom } = element.getBoundingClientRect();
    for (let up = element.parentElement; up && up !== document.body; up = up.parentElement) {
      if (getComputedStyle(up).overflowY === "visible") continue;
      const box = up.getBoundingClientRect();
      top = Math.max(top, box.top + up.clientTop);
      bottom = Math.min(bottom, box.top + up.clientTop + up.clientHeight);
    }
    return { top, bottom };
  };
  const coins = [...drawer.querySelectorAll("[data-wallet-pay-option]")].map((element) => {
    const { top, bottom } = shownOf(element);
    const shown = bottom - top;
    return {
      key: element.dataset.walletPayOption,
      whole: shown > element.getBoundingClientRect().height - 1,
      underActions: shown > 1 && bottom > bar.top + 1,
    };
  });
  return {
    coins: coins.length,
    whole: coins.filter(({ whole }) => whole).length,
    underActions: coins.filter(({ underActions }) => underActions).map(({ key }) => key),
    lastWhole: coins.at(-1).whole,
    waiting: scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 1,
    faded: scroller.hasAttribute("data-more-below"),
  };
})()`;
const SCROLL_TO_LAST_COIN = `([...document.querySelectorAll("[data-wallet-pay-option]")].at(-1).scrollIntoView({ block: "end" }), true)`;
const COVERED_ACTIONS = `[...document.querySelectorAll("[data-wallet-pay-actions] button")].filter((button) => {
  button.scrollIntoView({ block: "nearest" });
  const box = button.getBoundingClientRect();
  return !button.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
}).map((button) => button.textContent)`;
const walletPayChecks = ({ opened, ended, covered }) => [
  { check: "no coin under or below the buttons as it opens", ok: opened.underActions.length === 0, opened },
  { check: "no coin under or below the buttons at the list's end", ok: ended.underActions.length === 0, ended },
  { check: "the list fades while coins wait below its edge", ok: opened.faded === opened.waiting, opened },
  { check: "the last coin shows whole, unfaded, at the list's end", ok: ended.lastWhole && !ended.faded, ended },
  { check: "Pay and Back to Shop can be pressed", ok: covered.length === 0, covered },
];

const walletPayRecord = async (b, devTools, baseUrl, out, { list, state, size }) => {
  const name = `wallet-pay-${list}-${size.name}`;
  b.run("open", `${baseUrl}/lab/app/fragments/checkout/wallet/${state}?capture=1`, "--ignore-https-errors");
  const ready = await waitFor(b, `document.querySelector("[data-wallet-pay-option]") !== null`, READY_MS);
  if (!ready) return { name, ready, presses: [], checks: [] };
  await waitFor(b, picturesLoaded("[data-shop-checkout-drawer]"), READY_MS);
  const opened = b.evaluate(walletPayLayout);
  const still = await shootPage(devTools, out, name);
  b.evaluate(SCROLL_TO_LAST_COIN);
  await waitFor(b, `(${walletPayLayout}).faded === (${walletPayLayout}).waiting`, READY_MS);
  const ended = b.evaluate(walletPayLayout);
  const endStill = await shootPage(devTools, out, `${name}-end`);
  const covered = b.evaluate(COVERED_ACTIONS);
  return { name, ready, still, endStill, presses: [], checks: walletPayChecks({ opened, ended, covered }) };
};

const walletPayRecords = async (b, baseUrl, out) => {
  const devTools = await openPageDevTools({ run: (args) => b.run(...args) });
  const records = [];
  try {
    for (const size of [...PLAYTEST_SIZES, LANDSCAPE_PHONE]) {
      await holdSize(devTools, size);
      for (const [list, state] of Object.entries(WALLET_PAY_LISTS))
        records.push(await walletPayRecord(b, devTools, baseUrl, out, { list, state, size }));
    }
  } finally {
    devTools.close();
  }
  return records;
};

const QUEST_STATES = `[...document.querySelectorAll("[data-sheet-state]")].filter((state) => state.querySelector(".ui-quest")).map((state) => state.dataset.sheetState)`;
const questBox = (state) => `(() => {
  const card = document.querySelector(${JSON.stringify(`[data-sheet-state="${state}"] .ui-quest`)});
  card.scrollIntoView({ block: "center" });
  const box = card.getBoundingClientRect();
  return { x: box.x, y: box.y, width: box.width, height: box.height };
})()`;
const fileName = (state) => state.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const QUEST_PARTS = [
  ".ui-quest__head",
  "[data-quest-objective]",
  ".ui-quest__count",
  ".ui-meter",
  ".ui-quest__warning",
  "[data-quest-rewards]",
  ".ui-quest__ribbon",
];
const questLayout = (state) => `(() => {
  const card = document.querySelector(${JSON.stringify(`[data-sheet-state="${state}"] .ui-quest`)});
  const edge = card.getBoundingClientRect();
  const parts = ${JSON.stringify(QUEST_PARTS)}.flatMap((part) => [...card.querySelectorAll(part)].map((element) => ({ part, element, box: element.getBoundingClientRect() })));
  const outside = parts.filter(({ box }) => box.left < edge.left - 1 || box.right > edge.right + 1 || box.top < edge.top - 1 || box.bottom > edge.bottom + 1).map(({ part }) => part);
  const meets = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  const overlaps = parts.flatMap((one, index) => parts.slice(index + 1).filter((other) => meets(one.box, other.box)).map((other) => one.part + " / " + other.part));
  const spilled = parts.filter(({ element }) => element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1).map(({ part }) => part);
  return { outside, overlaps, spilled };
})()`;
const questChecks = (layout) => [
  { check: "every part of the card inside it", ok: layout.outside.length === 0, outside: layout.outside },
  { check: "no part of the card over another", ok: layout.overlaps.length === 0, overlaps: layout.overlaps },
  { check: "no part's content past its edge", ok: layout.spilled.length === 0, spilled: layout.spilled },
];

const questRecords = async (b, baseUrl, out) => {
  const devTools = await openPageDevTools({ run: (args) => b.run(...args) });
  const records = [];
  try {
    for (const size of [PROOF_SIZES.s22, PROOF_SIZES.desktop]) {
      await holdSize(devTools, size);
      b.run("open", `${baseUrl}/lab/kit?capture=1${size.phone ? "&device=phone" : ""}`, "--ignore-https-errors");
      const ready = await waitFor(b, `document.querySelector("[data-sheet-state] .ui-quest img") !== null`, READY_MS);
      if (!ready) records.push({ name: `quest-${size.name}`, ready, presses: [], checks: [] });
      if (!ready) continue;
      await waitFor(b, picturesLoaded("[data-sheet-state]"), READY_MS);
      for (const state of b.evaluate(QUEST_STATES)) {
        const box = b.evaluate(questBox(state));
        const name = `quest-${fileName(state)}-${size.name}`;
        records.push({
          name,
          ready,
          height: Math.round(box.height),
          still: await shootBox(devTools, out, name, box),
          presses: [],
          checks: questChecks(b.evaluate(questLayout(state))),
        });
      }
    }
  } finally {
    devTools.close();
  }
  return records;
};

const qa1 = (cases) =>
  cases.map(({ name, path, act, more }) => ({ name: `qa1-${name}`, path: `/lab/app/${path}?capture=1`, act, more }));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const baseUrl = (process.argv[2] ?? "https://127.0.0.1:4176").replace(/\/$/, "");
  const parts = process.argv[4]?.split(",") ?? ["pages", "account", "doorway", "sheet"];
  const stateAt = process.argv.indexOf("--state");
  const state = stateAt === -1 ? null : process.argv[stateAt + 1];
  await runProof(
    {
      parent: resolve(process.argv[3] ?? ".context/app-sheet"),
      name: "app-sheet",
      baseUrl,
      where: (record) => ({ name: record.name }),
    },
    async (b, out, records) => {
      b.run("set", "viewport", ...VIEWPORT);
      if (parts.includes("pages"))
        for (const page of sheetPages(true)) records.push(await shoot(b, baseUrl, out, page));
      if (parts.includes("doorway")) {
        for (const page of doorwayPages(true)) records.push(await shoot(b, baseUrl, out, page));
        b.run("set", "viewport", ...PHONE);
        for (const page of doorwayPages(false)) records.push(await shoot(b, baseUrl, out, page));
        b.run("set", "viewport", ...VIEWPORT);
      }
      if (parts.includes("opening")) {
        for (const page of openingPages(true)) records.push(await shoot(b, baseUrl, out, page));
        b.run("set", "viewport", ...LAPTOP);
        for (const page of openingPages(true).filter(({ name }) => name === "fragments-packs"))
          records.push(await shoot(b, baseUrl, out, { ...page, name: `laptop-${page.name}` }));
        b.run("set", "viewport", ...PHONE);
        for (const page of openingPages(false)) records.push(await shoot(b, baseUrl, out, page));
        b.run("set", "viewport", ...VIEWPORT);
      }
      if (parts.includes("account")) {
        for (const page of [...accountPages(true), ...windowCloses(out, true)])
          records.push(await shoot(b, baseUrl, out, page));
        b.run("set", "viewport", ...PHONE);
        for (const page of [...accountPages(false), ...windowCloses(out, false)])
          records.push(await shoot(b, baseUrl, out, page));
        b.run("set", "viewport", ...VIEWPORT);
      }
      if (parts.includes("sheet")) records.push(...(await sheetElements(b, baseUrl, out)));
      if (parts.includes("recap")) records.push(...(await recapRecords(b, baseUrl, out)));
      if (parts.includes("phone")) records.push(...(await phoneRecords(b, baseUrl, out)));
      if (parts.includes("boards")) {
        for (const page of boardPages(true)) records.push(await shoot(b, baseUrl, out, page));
        b.run("set", "viewport", ...PHONE);
        for (const page of boardPages(false)) records.push(await shoot(b, baseUrl, out, page));
        b.run("set", "viewport", ...VIEWPORT);
      }
      if (parts.includes("own-row")) records.push(...(await ownRowRecords(b, baseUrl, out)));
      if (parts.includes("landing")) records.push(...(await landingRecords(b, baseUrl, out)));
      if (parts.includes("wallet-pay")) records.push(...(await walletPayRecords(b, baseUrl, out)));
      if (parts.includes("quest")) records.push(...(await questRecords(b, baseUrl, out)));
      if (parts.includes("board-load")) records.push(...(await boardLoadRecords(b, baseUrl, out)));
      if (parts.includes("end-map")) records.push(await proveEndMap(b, baseUrl, out, state));
      if (parts.includes("qa1")) {
        for (const page of qa1(QA1_CASES)) records.push(await shoot(b, baseUrl, out, page));
        b.run("set", "viewport", ...PHONE);
        for (const page of qa1([...QA1_CASES.filter((qa) => !qa.desktopOnly), ...QA1_PHONE_CASES]))
          records.push(await shoot(b, baseUrl, out, { ...page, name: `${page.name}-phone` }));
        b.run("set", "viewport", ...VIEWPORT);
      }
      if (parts.includes("pages")) {
        for (const bar of barCases()) {
          b.run("set", "viewport", ...bar.viewport);
          records.push(await shoot(b, baseUrl, out, bar));
        }
        records.push(await proveEndMapAddress(b, baseUrl));
        b.run("set", "viewport", ...PHONE);
        for (const page of sheetPages(false)) records.push(await shoot(b, baseUrl, out, page));
        b.run("set", "viewport", ...VIEWPORT);
      }
    },
  );
}

import { aspectName, aspects, catalogOrder } from "@bibliothecadao/types";
import { GAME_OPENS } from "@realms-world/identity";
import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";

import { wordAt, wordTemplateAt } from "../words-table.mjs";
import {
  aspectPreselectedStep,
  openGapMinutes,
  openedAtKey,
  cosmeticsLoadStep,
  invitePopupStep,
  realmCardStep,
  supplyBuyStep,
  gloryPayStep,
  walletScreensStep,
} from "./player-screens.mjs";

const verdict = (step, played) => step.verify({ played }).status;

describe("the wallet's screens", () => {
  const seen = {
    lordsHeld: "0.9",
    chip: "0.9",
    ownAddressError: wordAt("wallet.ownAddress"),
    fee: wordAt("wallet.feeSponsored"),
  };

  it("passes the own address refused as its own, a held balance on the chip and a fee line", () => {
    expect(verdict(walletScreensStep, seen)).toBe("completed");
  });

  it("fails the own address read as no address, a held balance shown as 0, or no fee line", () => {
    expect(verdict(walletScreensStep, { ...seen, ownAddressError: wordAt("wallet.notAnAddress") })).toBe("failed");
    expect(verdict(walletScreensStep, { ...seen, chip: "0" })).toBe("failed");
    expect(verdict(walletScreensStep, { ...seen, fee: null })).toBe("failed");
    expect(verdict(walletScreensStep, { ...seen, lordsHeld: "0", chip: "0" })).toBe("completed");
  });
});

describe("the wardrobe's first seconds", () => {
  it("fails a skin drawn as locked and then owned, and passes a wardrobe that waited", () => {
    const owned = { base: "owned", "season-1": "owned" };
    expect(verdict(cosmeticsLoadStep, { flipped: [] })).toBe("completed");
    expect(verdict(cosmeticsLoadStep, { flipped: [{ standings: { ...owned, "season-1": "pass" } }] })).toBe("failed");
  });
});

describe("a supply bought in the shop", () => {
  const name = wordAt("shop.items.OathReroll.name");
  const held = (count) => ({ held: count, text: `${name}${wordTemplateAt("shop.heldCount", [String(count)])}` });
  const seen = { bought: wordTemplateAt("shop.itemBought", [name]), before: held(0), after: held(1) };

  it("passes a buy the shop confirmed with the held count one higher, in words", () => {
    expect(verdict(supplyBuyStep, seen)).toBe("completed");
  });

  it("fails a buy with no confirmation, no new count, or a count written with ×", () => {
    expect(verdict(supplyBuyStep, { ...seen, bought: null })).toBe("failed");
    expect(verdict(supplyBuyStep, { ...seen, after: held(0) })).toBe("failed");
    expect(verdict(supplyBuyStep, { ...seen, after: { held: 1, text: `${name}×1` } })).toBe("failed");
  });
});

describe("a supply paid with Glory in the shop", () => {
  const name = wordAt("shop.items.StaminaRefill.name");
  const seen = {
    bought: wordTemplateAt("shop.itemBought", [name]),
    before: { held: 0 },
    after: { held: 1 },
    sent: ["SpendGlory", "BuyItem"],
  };

  it("passes a buy whose Glory was turned into Fragments first", () => {
    expect(verdict(gloryPayStep, seen)).toBe("completed");
  });

  it("fails a buy sent before the Glory, a buy with no Glory, or no new count", () => {
    expect(verdict(gloryPayStep, { ...seen, sent: ["BuyItem", "SpendGlory"] })).toBe("failed");
    expect(verdict(gloryPayStep, { ...seen, sent: ["BuyItem"] })).toBe("failed");
    expect(verdict(gloryPayStep, { ...seen, after: { held: 0 } })).toBe("failed");
  });
});

describe("the invite popup across a player's game opens", () => {
  const opens = (count) => GAME_OPENS.slice(0, count);

  it("passes no popup before the last open, the popup on it and Referrals after Invite friends", () => {
    expect(verdict(invitePopupStep, { opens: opens(1), shown: false })).toBe("completed");
    expect(verdict(invitePopupStep, { opens: opens(2), shown: false })).toBe("completed");
    expect(verdict(invitePopupStep, { opens: opens(3), shown: true, after: "/referrals" })).toBe("completed");
  });

  it("fails an uncounted open, an early popup, a missing one and an Invite that goes nowhere", () => {
    expect(verdict(invitePopupStep, { opens: [], shown: false })).toBe("failed");
    expect(verdict(invitePopupStep, { opens: opens(2), shown: true, after: "/referrals" })).toBe("failed");
    expect(verdict(invitePopupStep, { opens: opens(3), shown: false })).toBe("failed");
    expect(verdict(invitePopupStep, { opens: opens(3), shown: true, after: null })).toBe("failed");
  });
});

describe("the realm card", () => {
  const order = catalogOrder(1).fullOrderName;

  it("passes a card that names its Aspect and keeps its Order in the tip", () => {
    const hovered = { line: order, crest: "crest" };
    expect(verdict(realmCardStep, { line: "WindsharinProwessSettlement", aspect: "1", tip: order, hovered })).toBe(
      "completed",
    );
    expect(
      verdict(realmCardStep, { line: "WindsharinProwessSettlement", aspect: "1", tip: order, hovered: null }),
    ).toBe("failed");
  });

  it("fails a card with no Aspect, or one that still writes its Order", () => {
    expect(verdict(realmCardStep, { line: `WindsharinSettlement${order}`, aspect: null, tip: null })).toBe("failed");
    expect(verdict(realmCardStep, { line: `WindsharinProwess${order}`, aspect: "1", tip: order })).toBe("failed");
  });
});

describe("the Aspect step of a player with no realm", () => {
  const shown = aspects.map(({ name }) => name);

  it("passes one Aspect preselected, and fails none", () => {
    expect(verdict(aspectPreselectedStep, { shown, open: true, pressed: [aspectName(4)] })).toBe("completed");
    expect(verdict(aspectPreselectedStep, { shown, open: true, pressed: [] })).toBe("failed");
  });

  it("fails an account whose realm fixes its Aspect", () => {
    expect(verdict(aspectPreselectedStep, { shown, open: false, pressed: [aspectName(4)] })).toBe("failed");
  });
});

describe("the invite popup's step on a page", () => {
  const OPENING_KEY = "eternum:opening:0x7:0x1:4";
  const keep = (dom, reached, unsent = []) =>
    dom.window.localStorage.setItem(
      OPENING_KEY,
      JSON.stringify({ reached, seen: [], unsent: { reached: unsent, seen: [] } }),
    );
  const countOpenAt = (dom, minutesFromPage) =>
    dom.window.localStorage.setItem(
      `${openedAtKey()}0x7`,
      String(dom.window.performance.timeOrigin + minutesFromPage * 60_000),
    );
  const countThisOpen = (dom) => countOpenAt(dom, 0);
  const drawPopup = (dom) => {
    const popup = dom.window.document.createElement("div");
    popup.setAttribute("role", "dialog");
    popup.dataset.standingPopup = "invite-popup";
    const invite = dom.window.document.createElement("button");
    invite.textContent = wordAt("referrals.invite");
    invite.addEventListener("click", () => dom.window.history.pushState(null, "", "/referrals"));
    popup.append(invite);
    dom.window.document.body.append(popup);
  };
  const page = (reached, popup, { counted = true } = {}) => {
    const dom = new JSDOM("<!doctype html><body></body>", {
      url: "https://play.test/play",
      runScripts: "outside-only",
    });
    keep(dom, reached);
    if (counted) countThisOpen(dom);
    if (popup) drawPopup(dom);
    return { dom, read: (expression) => JSON.parse(String(dom.window.eval(expression)) || "null"), press: vi.fn() };
  };
  const play = (browser) => invitePopupStep.play({ browser, extraScreenshot: vi.fn() });

  it("reads the counted opens the page keeps and follows Invite friends to Referrals", async () => {
    const played = await play(page([...GAME_OPENS], true));
    expect(played).toEqual({ opens: [...GAME_OPENS], shown: true, after: "/referrals" });
    expect(verdict(invitePopupStep, played)).toBe("completed");
  });

  it("reads an earlier open with no popup as counted and passed", async () => {
    const played = await play(page(GAME_OPENS.slice(0, 1), false));
    expect(played).toEqual({ opens: GAME_OPENS.slice(0, 1), shown: false });
    expect(verdict(invitePopupStep, played)).toBe("completed");
  });

  it("blocks a visit that came under the gap after the last counted open, naming the gap the client keeps", async () => {
    const browser = page(GAME_OPENS.slice(0, 1), false, { counted: false });
    countOpenAt(browser.dom, 1 - openGapMinutes());
    const played = await play(browser);
    expect(played.opens).toEqual(GAME_OPENS.slice(0, 1));
    expect(played.blocked).toContain(` ${openGapMinutes()} minutes `);
    expect(verdict(invitePopupStep, played)).toBe("blocked");
  });

  it("waits for this visit's own open to be counted and sent, not the opens an earlier visit left", async () => {
    const browser = page(GAME_OPENS.slice(0, 2), false, { counted: false });
    setTimeout(() => {
      countThisOpen(browser.dom);
      keep(browser.dom, [...GAME_OPENS], GAME_OPENS.slice(2));
    }, 600);
    setTimeout(() => keep(browser.dom, [...GAME_OPENS]), 1_200);
    setTimeout(() => drawPopup(browser.dom), 3_000);
    const played = await play(browser);
    expect(played).toEqual({ opens: [...GAME_OPENS], shown: true, after: "/referrals" });
    expect(verdict(invitePopupStep, played)).toBe("completed");
  });
});

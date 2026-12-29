import { layerName } from "@bibliothecadao/types";
import { JSDOM } from "jsdom";
import { expect, it, vi } from "vitest";

import { wordAt } from "../words-table.mjs";
import { readOf } from "./browser-session.mjs";
import { pressPlace } from "./steps/shared.mjs";

const SURFACE = layerName(0);
const pill = (expanded = "") =>
  `<button data-place-pill aria-label="${wordAt("mapView")}, ${SURFACE}" ${expanded}>${SURFACE}</button>`;

const phone = (html) => {
  const { window } = new JSDOM(html, { runScripts: "outside-only" });
  const pressed = vi.fn();
  return {
    window,
    pressed,
    read: (expression) => readOf(JSON.stringify(window.eval(expression))),
    run: ([, selector]) => pressed(window.document.querySelector(selector).getAttribute("aria-label")),
    click: pressed,
    clickTab: pressed,
    press: vi.fn(),
  };
};

it("opens the map from a phone's bar while the Surface is the only layer", async () => {
  const browser = phone(pill());
  await pressPlace(browser, "Map");
  expect(browser.pressed.mock.calls).toEqual([[`${wordAt("mapView")}, ${SURFACE}`]]);
});

it("opens the layers first where there are several, then takes the Surface", async () => {
  const browser = phone(pill('aria-expanded="false"'));
  const switcher = browser.window.document.querySelector("[data-place-pill]");
  switcher.addEventListener("click", () => {
    switcher.setAttribute("aria-expanded", "true");
    switcher.insertAdjacentHTML("afterend", `<button aria-label="${SURFACE}"></button>`);
  });
  await pressPlace(browser, "Map");
  expect(browser.pressed.mock.calls).toEqual([[SURFACE]]);
});

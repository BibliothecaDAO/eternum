import { BuildingType, layerName, PET_KINDS, sharedWords } from "@bibliothecadao/types";
import { completed, failed } from "../evidence.mjs";
import { readUntil } from "../wait.mjs";
import { wordAt, wordTemplateAt } from "../../words-table.mjs";
import { buildOnAnOpenPlot, goTo, holdStill, inScene, onADesktop, zoomTheMap } from "./shared.mjs";

const clearing = wordAt("clearing.name");
const meadow = wordAt("clearing.meadow");
const castle = wordAt("castle");
const map = wordAt("hud.map");
const fill = wordAt("clearing.fill");
const pasture = sharedWords.buildingNames[BuildingType.Pasture];
const missing = sharedWords.beastNames.kappa;
const count = wordTemplateAt("clearing.count", ["1", String(PET_KINDS.length)]);
const shown = (browser) =>
  browser.read(
    "JSON.stringify([document.body.textContent,...Array.from(document.querySelectorAll('button'),b=>b.ariaLabel)].join(' '))",
  );
const ready = (name, action, expected, watchMs = 1800) => ({
  name,
  play: async (ctx) => {
    await action(ctx);
    const visible = await readUntil(
      () => shown(ctx.browser),
      (s) => expected.every((word) => s.includes(word)),
      12000,
    );
    return { missing: expected.filter((word) => !visible.includes(word)), visible };
  },
  watchMs,
  verify: ({ played }) =>
    played?.missing?.length === 0 ? completed(played) : failed("missing pet information", played),
});
const press =
  (word) =>
  ({ browser }) =>
    browser.click(word);
const openRealm = { name: "open-realm", play: goTo("Realm", "hex"), watchMs: 3000, verify: inScene("hex") };

export const PET_WIN_STEPS = [
  ready("pet-notice", () => {}, [clearing]),
  ready("from-map", press(clearing), [map, count, missing], 4000),
  { name: "back-on-map", play: press(map), watchMs: 3000, verify: inScene("map") },
  openRealm,
  ready("castle-card", ({ browser }) => browser.tap([0, 0]), [castle, clearing, count]),
  ready("from-castle", press(clearing), [castle, count, missing]),
  ready("back-at-castle", press(castle), [castle, wordAt("upgrade"), count]),
  ready("first-pasture", (ctx) => buildOnAnOpenPlot(ctx, pasture), [meadow, wordTemplateAt("places.pets", ["0", "4"])]),
  ready("first-meadow", press(meadow), [fill, wordTemplateAt("clearing.waiting", ["1"])]),
  ready("housed", press(fill), [wordTemplateAt("places.pets", ["1", "4"]), wordTemplateAt("clearing.waiting", ["0"])]),
];
export const MEADOW_STEPS = [
  { name: "enter-on-map", watchMs: 3000, verify: inScene("map") },
  openRealm,
  ready(
    "pasture",
    async ({ browser }) => {
      if (!onADesktop()) {
        await zoomTheMap(browser, 100, 14);
        await holdStill();
      }
      browser.tap(onADesktop() ? [251, 343] : [102, 139]);
    },
    [meadow],
  ),
  ready("meadow", press(meadow), [fill, clearing]),
  ready("clearing", press(clearing), [meadow, missing], 4000),
  ready("in-the-mist", press(missing), [wordTemplateAt("clearing.next", [missing, layerName(1), "5"])]),
  ready("back-in-meadow", press(meadow), [fill, clearing]),
];

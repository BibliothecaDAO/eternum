import { beastOfPetKind, BuildingType, layerName, PET_KINDS, sharedWords } from "@bibliothecadao/types";
import { completed, failed } from "../evidence.mjs";
import { readUntil } from "../wait.mjs";
import { wordAt, wordTemplateAt } from "../../words-table.mjs";
import { SHEET_WAIT_MS, buildOnAnOpenPlot, goTo, holdStill, inScene, onADesktop, zoomTheMap } from "./shared.mjs";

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

const castleClearing = `JSON.stringify((() => {
  const button = document.querySelector('[data-castle-card] button[aria-label="${clearing}"]');
  if (!button || button.getAttribute("aria-description") !== ${JSON.stringify(count)}) return null;
  const { left, top, width, height } = button.getBoundingClientRect();
  const x = left + width / 2, y = top + height / 2;
  if (!button.contains(document.elementFromPoint(x, y))) return null;
  return [Math.round(x - innerWidth / 2), Math.round(y - innerHeight / 2)];
})())`;

async function visibleClearing(browser) {
  const offset = await readUntil(() => browser.read(castleClearing), Boolean, SHEET_WAIT_MS);
  if (!offset) throw new Error("The castle collection must be reachable without scrolling");
  return offset;
}

const reward = (browser) =>
  browser.read(
    `JSON.stringify(window.__labChain.sent.find(row=>row.command.kind==="BattleGuard").answered.find(f=>f.model==="Pet").value)`,
  );
const housed = ready("housed", press(fill), [
  wordTemplateAt("places.pets", ["1", "4"]),
  wordTemplateAt("clearing.waiting", ["0"]),
]);
export const PET_WIN_STEPS = [
  ready("pet-notice", () => {}, [clearing]),
  ready("from-map", press(clearing), [map, count, missing], 4000),
  ready("met-pet", ({ browser }) => browser.click(beastOfPetKind(reward(browser).kind).name), [
    wordAt("clearing.freed"),
  ]),
  { name: "back-on-map", play: press(map), watchMs: 3000, verify: inScene("map") },
  openRealm,
  ready("castle-card", ({ browser }) => browser.tap([0, 0]), [castle, clearing, count]),
  ready("from-castle", async ({ browser }) => browser.tap(await visibleClearing(browser)), [castle, count, missing]),
  ready(
    "back-at-castle",
    async ({ browser }) => {
      browser.click(castle);
      await visibleClearing(browser);
    },
    [castle, wordAt("upgrade"), count],
  ),
  ready("first-pasture", (ctx) => buildOnAnOpenPlot(ctx, pasture), [meadow, wordTemplateAt("places.pets", ["0", "4"])]),
  ready("first-meadow", press(meadow), [fill, wordTemplateAt("clearing.waiting", ["1"])]),
  {
    ...housed,
    play: async (ctx) => {
      const pet = reward(ctx.browser);
      const result = await housed.play(ctx);
      const moved = ctx.browser.read(
        `JSON.stringify(window.__labChain.sent.filter(r=>r.command.kind==="HousePet").map(r=>r.answered.find(f=>f.model==="Pet").value.pet_id))`,
      );
      return { ...result, pet, moved };
    },
    verify: ({ played }) =>
      played?.moved?.length === 1 && BigInt(played.moved[0]) === BigInt(played.pet.pet_id)
        ? housed.verify({ played })
        : failed("expected the freed pet to move exactly once", played),
  },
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

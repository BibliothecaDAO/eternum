import { beastOfPetKind, BuildingType, layerName, PET_KINDS, sharedWords } from "@bibliothecadao/types";
import { VIEWPORT } from "../browser-session.mjs";
import { completed, failed } from "../evidence.mjs";
import { readUntil } from "../wait.mjs";
import { wordAt, wordTemplateAt } from "../../words-table.mjs";
import { SHEET_WAIT_MS, buildOnAnOpenPlot, goTo, holdStill, inScene, onADesktop, zoomTheMap } from "./shared.mjs";

const backTo = (place) => wordTemplateAt("backTo", [place]);
const clearing = wordAt("clearing.name");
const meadow = wordAt("clearing.meadow");
const castle = wordAt("castle");
const map = wordAt("hud.map");
const fill = (n) => wordTemplateAt("places.fill", [n === 1 ? "1 pet" : `${n} pets`]);
const occupancy = (taken, rooms) => wordTemplateAt("places.pets", [String(taken), String(rooms)]);
const waiting = (n) => wordTemplateAt("clearing.waiting", [String(n)]);
const pasture = sharedWords.buildingNames[BuildingType.Pasture];
const missing = sharedWords.beastNames.kappa;
const collection = (n) => wordTemplateAt("clearing.count", [String(n), String(PET_KINDS.length)]);
const count = collection(1);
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
const housePets = (number, expectedIds, expectedCard) => {
  const step = ready("housed", press(fill(number)), expectedCard);
  return {
    ...step,
    play: async (ctx) => {
      const expected = expectedIds(ctx.browser).map(String);
      const result = await step.play(ctx);
      const moved = ctx.browser.read(
        `JSON.stringify(window.__labChain.sent.filter(r=>r.command.kind==="HousePet").map(r=>String(r.answered.find(f=>f.model==="Pet").value.pet_id)))`,
      );
      return { ...result, expected, moved };
    },
    verify: ({ played }) =>
      played?.moved?.length === number && played.expected.every((id, index) => played.moved[index] === id)
        ? step.verify({ played })
        : failed("expected each waiting pet to move exactly once in the order they were freed", played),
  };
};

export const PET_WIN_STEPS = [
  ready("pet-notice", () => {}, [clearing]),
  ready("from-map", press(clearing), [backTo(map), count, missing], 4000),
  ready("met-pet", ({ browser }) => browser.click(beastOfPetKind(reward(browser).kind).name), [
    wordAt("clearing.freed"),
  ]),
  { name: "back-on-map", play: press(backTo(map)), watchMs: 3000, verify: inScene("map") },
  openRealm,
  ready("castle-card", ({ browser }) => browser.tap([0, 0]), [castle, clearing, count]),
  ready("from-castle", async ({ browser }) => browser.tap(await visibleClearing(browser)), [
    backTo(castle),
    count,
    missing,
  ]),
  ready(
    "back-at-castle",
    async ({ browser }) => {
      browser.click(backTo(castle));
      await visibleClearing(browser);
    },
    [castle, wordAt("upgrade"), count],
  ),
  ready("first-pasture", (ctx) => buildOnAnOpenPlot(ctx, pasture), [
    fill(1),
    occupancy(0, 4),
    waiting(1),
    clearing,
    count,
  ]),
  housePets(1, (browser) => [reward(browser).pet_id], [occupancy(1, 4), waiting(0), wordAt("places.freePets"), meadow]),
  ready("meadow", press(meadow), [backTo(pasture)]),
  ready("back-at-pasture", press(backTo(pasture)), [occupancy(1, 4), waiting(0), clearing, count]),
];

const chosenPasture = [occupancy(0, 4), waiting(15), fill(4), clearing, collection(9)];
export const MEADOW_STEPS = [
  { name: "enter-on-map", watchMs: 3000, verify: inScene("map") },
  openRealm,
  ready(
    "pasture",
    async ({ browser }) => {
      if (onADesktop()) return browser.tap([251, 343]);
      const target = [235, 402];
      if (target[0] >= VIEWPORT.width / 2) {
        await zoomTheMap(browser, 100, 14);
        await holdStill();
        return browser.tap([102, 139]);
      }
      browser.tap(target);
    },
    chosenPasture,
  ),
  ready("clearing", press(clearing), [backTo(pasture), missing, collection(9)], 4000),
  ready("in-the-mist", press(missing), [wordTemplateAt("clearing.next", [missing, layerName(1), "5"])]),
  ready("collected-pet", press(beastOfPetKind(1).name), [wordAt("clearing.freed"), backTo(pasture)]),
  ready("back-at-pasture", press(backTo(pasture)), chosenPasture),
  ready("ask-delete", press(wordAt("buildingPanel.delete")), [wordAt("buildingPanel.confirmDelete"), wordAt("cancel")]),
  ready("keep-pasture", press(wordAt("cancel")), chosenPasture),
  housePets(4, () => [4, 5, 6, 7], [occupancy(4, 4), waiting(11), collection(9), meadow]),
];

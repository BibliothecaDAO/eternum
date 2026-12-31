import { expect, it } from "vitest";

import { kitUses, loneElements, stillLone } from "./interface-kit-uses.mjs";

const gallery = "const GALLERY = { bar: bars, menu: menus, switch: switches, tip: tips } satisfies Samples;";
const kit = "export const { bar, menu, switch: switchNode, tip } = APP_KIT;";
const screen = (path, source) => ({ path: `apps/game/src/${path}`, source });
const ofApp = `import { bar, switchNode } from "@/three/ui/ui-kit";`;
const ofMatch = `import { kitOf } from "@/three/ui/ui-kit";`;

const usesOf = (screens) => Object.fromEntries(kitUses({ gallery, kit, screens }));

it("refuses a kit whose launcher exports cannot be read", () => {
  expect(() => kitUses({ gallery, kit: "const { bar } = other;", screens: [] })).toThrow("APP_KIT");
});

it("counts the screens that reach an element, once each, however they reach it", () => {
  expect(
    usesOf([
      screen(
        "launcher/windows/shared.ts",
        `import { windowKit } from "@/three/game-ui/window-kit"; windowKit().tip();`,
      ),
      screen("launcher/a.ts", `${ofApp} bar(1); bar(2);`),
      screen("ui/b.ts", `${ofMatch} const kit = kitOf(look); kit.bar(1); kitOf(look).menu([]);`),
      screen("ui/c.ts", `${ofMatch} const { switch: turn } = kitOf(look);`),
    ]),
  ).toEqual({
    bar: ["apps/game/src/launcher/a.ts", "apps/game/src/ui/b.ts"],
    menu: ["apps/game/src/ui/b.ts"],
    switch: ["apps/game/src/launcher/a.ts", "apps/game/src/ui/c.ts"],
    tip: ["apps/game/src/launcher/windows/shared.ts"],
  });
});

it("leaves out tests, labs and the kit itself", () => {
  const paths = ["launcher/a.test.ts", "lab/three-kit/bar.ts", "three/ui/parts/card.ts", "shell/lab/page.tsx"];
  expect(usesOf(paths.map((path) => screen(path, `${ofApp} bar(1);`))).bar).toEqual([]);
});

const uses = new Map([
  ["bar", ["a.ts", "b.ts"]],
  ["menu", ["a.ts"]],
  ["tip", []],
]);
const refused = (allowed, standing = []) => loneElements(uses, { allowed, standing }).map((hit) => hit.split(":")[0]);

it("refuses an element with fewer than two screens unless its reason names the element it was compared with", () => {
  const reason = { comparedWith: "bar", reason: "It opens under a field" };
  expect(refused({})).toEqual(["menu", "tip"]);
  expect(refused({ menu: reason })).toEqual(["tip"]);
  expect(refused({ menu: { ...reason, comparedWith: "list" } })).toEqual(["menu", "tip"]);
  expect(refused({ tip: reason }, ["menu"])).toEqual(["tip"]);
});

it("refuses a reason whose element has found its second screen, and lets the standing list only shrink", () => {
  expect(refused({ bar: { comparedWith: "menu", reason: "Once alone" } }, ["menu", "tip"])).toEqual(["bar"]);
  expect(refused({}, ["bar", "menu", "tip"])).toEqual(["bar"]);
  expect(stillLone(uses, ["bar", "tip", "gone"])).toEqual(["tip"]);
});

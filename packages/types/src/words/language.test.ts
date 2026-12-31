import { readFileSync, readdirSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { aspectName, aspectSlug, catalogOrder, orderSlug } from "../constants/orders";
import { formatPercent, formatExact, formatTypedNumber, readTypedNumber } from "./amount";
import { siteBeastOf } from "./nouns";
import { formatCount } from "./count";
import identical from "./identical.json";
import { languages, message, preferredLanguage, setLanguage, type Language } from "./language";
import english from "./locales/en.json";
import { sharedWords } from "./table";
import { formatDate, formatDuration } from "./time";

const locales = new URL("./locales/", import.meta.url);
const read = (code: Language): Record<string, string> =>
  JSON.parse(readFileSync(new URL(code + ".json", locales), "utf8"));
const unchanged: Record<string, string[]> = identical;
const variables = (phrase: string) => phrase.match(/\{\w+\}/g)?.sort() ?? [];
const source: Record<string, string> = english;
const plurals = Object.keys(source).filter(
  (key) => key.endsWith(".other") && key !== "kit.ENTITY_DETAIL.other" && key !== "table.AMOUNT.ordinalEndings.other",
);

afterEach(() => setLanguage("en", english));

it("ships one catalog per selectable language", () => {
  expect(readdirSync(locales).sort()).toEqual(languages.map((code) => code + ".json").sort());
  expect(languages.map((code) => preferredLanguage([code]))).toEqual(languages);
  expect(["fr-CA", "pt", "zh", "zh-CN", "es-MX", "xx"].map((code) => preferredLanguage([code]))).toEqual([
    "fr",
    "pt-BR",
    "zh-Hans",
    "zh-Hans",
    "es",
    "en",
  ]);
  expect(preferredLanguage(["xx", "de-AT"])).toBe("de");
});

it.each(languages)("keeps every phrase, token and inflection in %s", (code) => {
  const expected = { ...source };
  if (code === "ru") {
    for (const key of plurals) for (const form of ["few", "many"]) expected[key.slice(0, -5) + form] = source[key];
  }
  const catalog = read(code);
  expect(Object.keys(catalog).sort()).toEqual(Object.keys(expected).sort());
  const errors: string[] = [];
  for (const [key, text] of Object.entries(catalog)) {
    if (typeof text !== "string" || (!text.trim() && !key.startsWith("table.AMOUNT.ordinalEndings."))) {
      errors.push(key);
      continue;
    }
    const literal = text.replace(/\{\w+\}/g, "");
    if (/[{}]/.test(literal) || variables(text).join() !== variables(expected[key]).join()) errors.push(key);
    if (code === "en" || !/[a-z]/i.test(literal)) continue;
    if ((text.trim() === expected[key].trim()) !== (unchanged[key]?.includes(code) ?? false)) errors.push(key);
  }
  expect(errors).toEqual([]);
});

it.each(languages)("updates names, amounts, input and calendar together in %s", (code) => {
  const catalog = read(code);
  const slug = aspectSlug(1);
  const order = orderSlug(1);
  setLanguage(code, catalog);
  expect(aspectSlug(1)).toBe(slug);
  expect(sharedWords.site).toBe(catalog["table.site"]);
  expect(orderSlug(1)).toBe(order);
  expect(aspectName(1)).toBe(catalog["aspects.aspects.0.name"]);
  expect(catalogOrder(1).orderName).toBe(catalog["orders.orders.1.orderName"]);
  expect(sharedWords.faction.one).toBe(catalog["faction.FACTION.one"]);
  const names = [...Object.values(sharedWords.petNames), ...Object.values(sharedWords.beastFamilyNames)];
  expect(new Set(names).size).toBe(names.length);
  const date = new Date(2026, 0, 1, 12);
  expect(formatDate(date.getTime() / 1000, date.getTime() / 1000)).toBe(
    new Intl.DateTimeFormat(code === "en" ? "en-GB" : code, { month: "short", day: "numeric" }).format(date),
  );
  expect(formatDuration(30 * 3600 + 60, { days: false, compact: true })).toBe(
    catalog["table.TIME.hours"].replace("{count}", "30"),
  );
  expect(formatExact(12345)).toBe(new Intl.NumberFormat(code).format(12345));
  expect(readTypedNumber(formatTypedNumber(12345.6))).toBe(12345.6);
  const player = "$&{site}";
  expect(message("alerts.ALERT_PUSHES.guardFell.line", { site: player })).toBe(
    catalog["alerts.ALERT_PUSHES.guardFell.line"].replace("{site}", () => player),
  );
});

it("selects all three Russian integer forms", () => {
  const catalog = read("ru");
  setLanguage("ru", catalog);
  expect([1, 2, 5, 11, 21].map((n) => formatCount(n, sharedWords.faction))).toEqual(
    ["one", "few", "many", "many", "one"].map(
      (form, index) => [1, 2, 5, 11, 21][index] + " " + catalog["faction.FACTION." + form],
    ),
  );
});

it("uses the singular noun after Turkish fragment counts and the plural in isolation", () => {
  setLanguage("tr", read("tr"));
  const fragments = sharedWords.fragments;
  expect([200, 500].map((count) => formatCount(count, fragments))).toEqual(
    [200, 500].map((count) => count + " " + fragments.one),
  );
  expect(fragments.other).not.toBe(fragments.one);
});

it.each(["fr", "tr", "de", "ru"] as const)("places the percent sign and bonus sign for %s", (code) => {
  setLanguage(code, read(code));
  for (const signed of [true, false]) {
    const expected = new Intl.NumberFormat(code, {
      style: "percent",
      maximumFractionDigits: 1,
      signDisplay: signed ? "exceptZero" : "auto",
    });
    expect([1, 0.4, 0.2, 0.025].map((value) => formatPercent(value, { signed }))).toEqual(
      [1, 0.4, 0.2, 0.025].map(expected.format),
    );
  }
});

it("renames the beasts on existing ring and fourth-layer sites", () => {
  const camp = siteBeastOf("camp", 0, { gameHasDeep: true, ring: 3 });
  const herd = siteBeastOf("herd", 3, { gameHasDeep: false, ring: 1 });
  const before = [camp.name, herd.name];
  setLanguage("de", read("de"));
  expect([camp.name, herd.name]).toEqual([sharedWords.beastNames.minotaur, sharedWords.beastNames.cyclops]);
  expect(camp.name).not.toBe(before[0]);
  expect(herd.name).not.toBe(before[1]);
});

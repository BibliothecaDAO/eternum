import { expect, it } from "vitest";
import { message, sharedWords } from "@bibliothecadao/types";
import { buildDeepAttackNotification, type DeepAttackAlert } from "./deep-attack";
import { lifetimeOf } from "./notification-kinds";

const pushes = sharedWords.alerts.pushes;
const alert: DeepAttackAlert = {
  kind: "guard-attacked",
  chainId: "0xa",
  gameId: 1,
  owner: "0x1",
  siteId: "801",
  siteName: "Labor mine",
  col: -3,
  row: 4,
  wave: 1_000,
  attacks: 1,
  takerAspect: null,
  game: { mode: "frontier" },
  at: 1_000,
  now: 2_000,
};

it("opens the attacked site on the map and keeps one alert per site and kind", () => {
  const built = buildDeepAttackNotification(alert)!;
  expect(built.target).toBe("/g/0xa/1/map?col=-3&row=4");
  expect(built.tag).toBe("guard-attacked:/g/0xa/1/map?col=-3&row=4");
  expect(built.expiresAt).toBe(1_000 + lifetimeOf("guard-attacked"));
  expect(buildDeepAttackNotification({ ...alert, siteId: "802", col: 5 })!.tag).not.toBe(built.tag);
});

it("counts merged attacks in a new alert under the same tag, so the phone replaces the first", () => {
  const first = buildDeepAttackNotification(alert)!;
  const third = buildDeepAttackNotification({ ...alert, attacks: 3, at: 5_000, now: 5_000 })!;
  expect(third.tag).toBe(first.tag);
  expect(third.id).not.toBe(first.id);
  expect([third.title, third.body]).toEqual([
    pushes.guardAttacked(message("deepSite.mine"), 3).title,
    `Frontier: ${pushes.guardAttacked(message("deepSite.mine"), 3).line}`,
  ]);
});

it("words each Deep attack kind from the words table", () => {
  const words = (kind: DeepAttackAlert["kind"], takerAspect: string | null = null) => {
    const built = buildDeepAttackNotification({ ...alert, kind, takerAspect })!;
    return [built.title, built.body];
  };
  expect(words("guard-fell")).toEqual([
    pushes.guardFell(message("deepSite.mine")).title,
    `Frontier: ${pushes.guardFell(message("deepSite.mine")).line}`,
  ]);
  expect(words("aspect-site-attacked")).toEqual([
    pushes.aspectSiteAttacked(message("deepSite.mine")).title,
    `Frontier: ${pushes.aspectSiteAttacked(message("deepSite.mine")).line}`,
  ]);
  expect(words("site-lost", "Havoc")).toEqual([
    pushes.siteLost(message("deepSite.mine"), "Havoc").title,
    `Frontier: ${pushes.siteLost(message("deepSite.mine"), "Havoc").line}`,
  ]);
  expect(() => words("site-lost")).toThrow("A lost site names the Aspect that took it");
});

it("sends nothing once the attack is older than its kind lives", () => {
  expect(buildDeepAttackNotification({ ...alert, now: 1_000 + lifetimeOf("guard-attacked") })).toBeNull();
});

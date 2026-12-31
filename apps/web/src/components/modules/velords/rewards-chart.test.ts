import { expect, it } from "vitest";

import { sourceSeries } from "./rewards-chart";

const NAMED = [
  "0x045c587318c9ebcf2fbe21febf288ee2e3597a21cd48676005a5770a50d433c5",
  "0x047230028629128ac5bfbb384d32f925e70e329b624fc5d82e9c60f5746795cd",
];

it("gives two named and five other sources seven colours in each theme, in any order", () => {
  const others = ["0x1", "0x2", "0x3", "0x4", "0x5"];
  const series = Object.values(sourceSeries([others[0], NAMED[0], others[1], NAMED[1], ...others.slice(2)]));

  expect(new Set(series.map(({ theme }) => theme.dark)).size).toBe(7);
  expect(new Set(series.map(({ theme }) => theme.light)).size).toBe(7);
});

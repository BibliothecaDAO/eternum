import type { ReactElement, ReactNode } from "react";
import { Children, cloneElement, createElement, isValidElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";

import { sourceSeries, VeLordsRewardsChart } from "./rewards-chart";

/** The library draws its key only in a browser, so this stands in for it: the key lists the bars, sorted by name unless told not to. */
vi.mock("recharts", async (importOriginal) => {
  const { Bar, Legend, ...rest } = await importOriginal<typeof import("recharts")>();
  const BarChart = ({ children }: { children: ReactNode }) => {
    const parts = Children.toArray(children).filter(isValidElement) as ReactElement<Record<string, unknown>>[];
    const payload = parts.filter(({ type }) => type === Bar).map(({ props }) => ({ value: props.dataKey, ...props }));
    const legend = parts.find(({ type }) => type === Legend);
    if (legend?.props.itemSorter !== null) payload.sort((a, b) => String(a.value).localeCompare(String(b.value)));
    return cloneElement(legend?.props.content as ReactElement<{ payload: unknown }>, { payload });
  };
  return { ...rest, Bar, Legend, BarChart, ResponsiveContainer: ({ children }: { children: ReactNode }) => children };
});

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

it("lists the sources in the key in the order of the bars", () => {
  const senders = [NAMED[1], `0x${"9".repeat(63)}`, NAMED[0], `0x${"1".repeat(63)}`];
  const data = senders.map((sender, i) => ({
    sender,
    amount: "1000000000000000000",
    transaction_hash: `0x${i}`,
    timestamp: new Date("2026-12-24T00:00:00Z"),
  }));
  const html = renderToString(createElement(VeLordsRewardsChart, { data }));
  const places = senders.map((sender) => html.indexOf(`${String(sourceSeries([sender])[sender].label)}</div>`));

  expect(places).not.toContain(-1);
  expect(places).toEqual([...places].sort((a, b) => a - b));
});

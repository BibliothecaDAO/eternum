import type { AspectId } from "@bibliothecadao/types";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import * as tokens from "./tokens";

type VariablesOf = Extract<keyof typeof tokens, `${string}Variables`>;

const MODES = Object.keys(tokens.HUD_MODES) as tokens.HudMode[];
const ASPECTS = Object.keys(tokens.ASPECT_HEX).map(Number) as AspectId[];

const EVERY_SHEET = {
  surfaceVariables: () => [
    tokens.surfaceVariables(tokens.HUD_COLORS, tokens.HUD_FINISH),
    tokens.surfaceVariables(tokens.SHELL_COLORS, tokens.SHELL_FINISH),
  ],
  hudVariables: () => [tokens.hudVariables()],
  hudModeVariables: () => [...MODES, "app" as const].map(tokens.hudModeVariables),
  appVariables: () => [tokens.appVariables()],
  appAgeVariables: () => MODES.map(tokens.appAgeVariables),
  aspectVariables: () => ASPECTS.map(tokens.aspectVariables),
} satisfies Record<VariablesOf, () => Record<string, string>[]>;

const STYLESHEETS = readdirSync("src", { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".css"))
  .map((file) => join("src", file));
const CHANNELS = /^\d{1,3} \d{1,3} \d{1,3}$/;

const channelVariables = () => {
  const fromTokens = Object.values(EVERY_SHEET)
    .flatMap((sheets) => sheets())
    .flatMap((sheet) => Object.entries(sheet))
    .filter(([, value]) => CHANNELS.test(value))
    .map(([name]) => name);
  const fromStylesheets = STYLESHEETS.flatMap((file) =>
    [...readFileSync(file, "utf8").matchAll(/(--[\w-]+):\s*(\d{1,3} \d{1,3} \d{1,3})\s*;/g)].map(([, name]) => name),
  );
  return new Set([...fromTokens, ...fromStylesheets]);
};

const isReadAsColour = (before: string) =>
  /rgba?\((var\(--[\w-]+,\s*)*$/.test(before) || /^\s*--[\w-]+:\s*(var\(--[\w-]+,\s*)*$/.test(before);

const bareReadsIn = (css: string, channels: Set<string>) =>
  css
    .split("\n")
    .flatMap((text, index) =>
      [...text.matchAll(/var\((--[\w-]+)/g)]
        .filter(({ 1: name, index: at }) => channels.has(name!) && !isReadAsColour(text.slice(0, at)))
        .map(({ 1: name }) => `${index + 1} ${name}`),
    );

describe("a colour held as channels is read through rgb()", () => {
  const channels = channelVariables();

  it("finds the channel variables every sheet sets", () => {
    expect([...channels]).toEqual(expect.arrayContaining(["--app-gold", "--app-accent", "--app-aspect", "--hud-gold"]));
  });

  it("refuses a channel variable read bare, which a browser drops", () => {
    expect(bareReadsIn("  background: var(--app-aspect);\n", channels)).toEqual(["1 --app-aspect"]);
    expect(
      bareReadsIn("  border: 1px solid color-mix(in srgb, var(--app-gold) 40%, transparent);\n", channels),
    ).toEqual(["1 --app-gold"]);
    expect(
      bareReadsIn(
        "  color: rgb(var(--app-aspect, var(--app-gold)) / 0.5);\n  --tint: var(--app-gold);\n  color: var(--app-dark);\n",
        channels,
      ),
    ).toEqual([]);
  });

  it.each(STYLESHEETS)("%s reads every channel variable through rgb()", (file) => {
    expect(bareReadsIn(readFileSync(file, "utf8"), channels)).toEqual([]);
  });
});

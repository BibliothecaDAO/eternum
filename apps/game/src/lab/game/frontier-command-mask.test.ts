import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { spendsFragments } from "@bibliothecadao/eternum/game-client";
import { FRAGMENT_SPEND_COMMANDS } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";

import { frontierPreset } from "../../../../../config/source/frontier/native";
import { frontierSeasonOnePreset } from "../../../../../config/source/frontier/season-one";
import {
  nativeCommandBits,
  nativeFrontierOnlyCommandBits,
} from "../../../../../contracts/l3/world-native/schema/commands.gen";
import release from "../../../../../contracts/l3/world-native/schema/release-definition.json";
import { STEP_SETS } from "../../../scripts/client-playtest/steps.mjs";
import { SEASON_SPENDS_FRAGMENTS } from "../../shell/season";

type CommandName = keyof typeof nativeCommandBits;

const REPO_ROOT = join(__dirname, "../../../../..");
const PROVIDER_PATH = join(REPO_ROOT, "packages/provider/src/index.ts");
const FRONTIER_CLIENT_DIRS = [
  join(REPO_ROOT, "apps/game/src/ui/features/frontier"),
  join(REPO_ROOT, "apps/game/src/shell"),
];

const isCommandName = (name: string): name is CommandName => Object.hasOwn(nativeCommandBits, name);

function walkSourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkSourceFiles(full));
    } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

function parseProviderMethodCommands(): Map<string, CommandName[]> {
  const source = readFileSync(PROVIDER_PATH, "utf8");
  const headerPattern = /public async (\w+)\s*\(/g;
  const headers = [...source.matchAll(headerPattern)].map((match) => ({
    name: match[1]!,
    start: match.index!,
  }));
  const direct = new Map<string, Set<CommandName>>();
  const delegates = new Map<string, Set<string>>();

  for (let i = 0; i < headers.length; i += 1) {
    const { name, start } = headers[i]!;
    const end = headers[i + 1]?.start ?? source.length;
    const body = source.slice(start, end);
    const commands = new Set<CommandName>();
    for (const match of body.matchAll(/kind:\s*"([A-Z][A-Za-z]+)"/g)) {
      const candidate = match[1]!;
      if (isCommandName(candidate)) commands.add(candidate);
    }
    direct.set(name, commands);

    const called = new Set<string>();
    for (const match of body.matchAll(/this\.(\w+)\s*\(/g)) {
      const callee = match[1]!;
      if (callee !== name && callee !== "submitCommand") called.add(callee);
    }
    delegates.set(name, called);
  }

  const resolve = (method: string, seen = new Set<string>()): CommandName[] => {
    if (seen.has(method)) return [];
    seen.add(method);
    const out = new Set<CommandName>(direct.get(method) ?? []);
    for (const callee of delegates.get(method) ?? []) {
      for (const cmd of resolve(callee, seen)) out.add(cmd);
    }
    return [...out].sort();
  };

  return new Map(headers.map(({ name }) => [name, resolve(name)]));
}

function discoverUiInvokedCommands(providerMethods: Map<string, CommandName[]>): CommandName[] {
  const discovered = new Set<CommandName>();
  for (const dir of FRONTIER_CLIENT_DIRS) {
    for (const file of walkSourceFiles(dir)) {
      const content = readFileSync(file, "utf8");
      for (const match of content.matchAll(/systemCalls\.([a-z][a-z0-9_]*)\s*\(/g)) {
        const method = match[1]!;
        const commands = providerMethods.get(method);
        expect(commands, `${file} calls unknown provider method systemCalls.${method}`).toBeDefined();
        for (const cmd of commands ?? []) discovered.add(cmd);
      }
    }
  }
  return [...discovered].sort();
}

function discoverPlaytestCommands(): CommandName[] {
  const discovered = new Set<CommandName>();
  for (const [list, { steps }] of Object.entries(STEP_SETS as Record<string, { steps: { sends?: string }[] }>)) {
    if (!list.startsWith("lab-actions")) continue;
    for (const step of steps) {
      if (step.sends && isCommandName(step.sends)) discovered.add(step.sends);
    }
  }
  return [...discovered].sort();
}

const missingFromMask = (commands: readonly CommandName[], mask: bigint): CommandName[] =>
  commands.filter((command) => (mask & BigInt(nativeCommandBits[command])) === 0n);

describe("Frontier command mask completeness", () => {
  const providerMethods = parseProviderMethodCommands();
  const uiInvoked = discoverUiInvokedCommands(providerMethods);
  const playtestSent = discoverPlaytestCommands();
  const frontierOnly = Object.keys(nativeFrontierOnlyCommandBits).filter(isCommandName);
  const required = [
    ...new Set<CommandName>([...uiInvoked, ...playtestSent, ...frontierOnly, ...FRAGMENT_SPEND_COMMANDS]),
  ].sort();
  const releaseMask = BigInt(release.definition.rules.command_mask);

  it("extracts native commands directly from provider methods and Frontier client call sites", () => {
    expect(providerMethods.get("buy_seal")).toEqual(["BuySeal"]);
    expect(providerMethods.get("explorer_guard_swap")).toEqual(["ManageTroops"]);
    expect(providerMethods.get("attack_explorer_vs_guard_and_garrison")).toEqual(["BattleGuard", "ManageTroops"]);
    for (const expected of [
      "ApplyRelic",
      "Battle",
      "BattleGuard",
      "BuyGiftSeal",
      "BuyItem",
      "BuySeal",
      "ChooseOath",
      "ClaimDailyQuest",
      "EnterDepth",
      "InteractSite",
      "ManageTroops",
      "RerollOath",
      "Research",
      "SetRealmSkin",
      "UseItem",
    ] satisfies CommandName[]) {
      expect(uiInvoked).toContain(expected);
    }
  });

  it("enables every Frontier client command in frontierPreset, frontierSeasonOnePreset, and release-definition.json", () => {
    expect(frontierSeasonOnePreset.commandMask).toBe(frontierPreset.commandMask);
    expect(missingFromMask(required, frontierPreset.commandMask)).toEqual([]);
    expect(missingFromMask(required, frontierSeasonOnePreset.commandMask)).toEqual([]);
    expect(missingFromMask(required, releaseMask)).toEqual([]);
    const strippedMask = releaseMask & ~BigInt(nativeCommandBits.BuyItem);
    expect(missingFromMask(required, strippedMask)).toEqual(["BuyItem"]);
  });

  it("keeps the Season 1 Fragment shop open in the published release definition", () => {
    expect(spendsFragments({ command_mask: releaseMask })).toBe(true);
    expect(SEASON_SPENDS_FRAGMENTS).toBe(true);
  });
});

import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import { webSocketGuardConfigs } from "./web-socket-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = {
  files: ["**/*.{ts,tsx}"],
  languageOptions: { parser: tseslint.parser },
  linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
};
const guard = new ESLint({ cwd: REPO, overrideConfigFile: true, overrideConfig: [BASE, ...webSocketGuardConfigs] });

const hits = async (path, source) => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, path) });
  return result.messages.filter((message) => message.fatal || message.severity === 2).map((message) => message.message);
};

const REFUSAL = expect.stringMatching(/^A browser WebSocket opens through openWebSocket/);

describe("every browser WebSocket opens through the one opener with a connect deadline", () => {
  it.each([
    ["a bare socket", 'export const socket = new WebSocket("wss://herald.realms.party/games/1");'],
    ["a socket behind a factory", "export const open = (url: string) => new WebSocket(url);"],
    ["the global's socket", "export const open = (url: string) => new globalThis.WebSocket(url);"],
  ])("refuses %s in the client and in a package", async (_, source) => {
    expect(await hits("apps/game/src/zz-socket-fixture.ts", source)).toEqual([REFUSAL]);
    expect(await hits("packages/core/src/zz-socket-fixture.ts", source)).toEqual([REFUSAL]);
  });

  it("passes the opener itself, its callers and a test's own socket", async () => {
    expect(
      await hits(
        "packages/types/src/web-socket.ts",
        "export const openWebSocket = (url: string) => new WebSocket(url);",
      ),
    ).toEqual([]);
    expect(
      await hits(
        "packages/core/src/zz-socket-fixture.ts",
        'import { openWebSocket } from "@bibliothecadao/types";\nexport const socket = openWebSocket("wss://herald.realms.party/games/1");',
      ),
    ).toEqual([]);
    expect(
      await hits("apps/game/src/zz-socket-fixture.test.ts", 'export const socket = new WebSocket("ws://127.0.0.1:1");'),
    ).toEqual([]);
  });
});

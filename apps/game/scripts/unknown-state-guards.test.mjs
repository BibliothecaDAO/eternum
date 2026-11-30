import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import { unknownStateGuardConfigs } from "./unknown-state-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = {
  files: ["**/*.{ts,tsx}"],
  languageOptions: { parser: tseslint.parser },
  linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
};
const guard = new ESLint({ cwd: REPO, overrideConfigFile: true, overrideConfig: [BASE, ...unknownStateGuardConfigs] });

const hits = async (source, path = "shell/play/zz-guard-fixture.tsx") => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, "apps/game/src", path) });
  return result.messages.filter((message) => message.fatal || message.severity === 2).map((message) => message.message);
};

describe("unknown-state guard blocks raw useIdentitySessionStore() hook calls across client source", () => {
  it.each([
    [
      "zero-argument store hook call",
      `export const C = () => { const { session } = useIdentitySessionStore(); return session ? <div /> : <button />; };`,
      "ui/features/frontier/zz-guard-fixture.tsx",
    ],
    [
      "identity selector hook call",
      `export const C = () => { const s = useIdentitySessionStore((x) => x); return !s.session ? <button /> : <div />; };`,
      "ui/features/frontier/zz-guard-fixture.tsx",
    ],
    [
      "shell hook reading state.session",
      `export const useX = () => useIdentitySessionStore((state) => state.session);`,
      "shell/herald.ts",
    ],
    [
      "shared hook reading state.session?.user.realmsId",
      `export const useX = () => useIdentitySessionStore((state) => state.session?.user.realmsId ?? null);`,
      "hooks/context/default-wallet.ts",
    ],
    [
      "indirect selector helper passed to store hook",
      `const pick = (s) => s.session; export const useX = () => useIdentitySessionStore(pick);`,
      "hooks/use-player-profile.ts",
    ],
  ])("refuses bypassing useIdentitySession via %s", async (_, source, path) => {
    const found = await hits(source, path);
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((message) => message.includes("useIdentitySessionStore"))).toBe(true);
  });

  it("allows imperative getState/subscribe, identity-session.ts itself, and narrowed useIdentitySession calls", async () => {
    const imperative = await hits(
      `export const C = () => <button onClick={() => void useIdentitySessionStore.getState().refresh()} />;`,
    );
    expect(imperative).toEqual([]);

    const internal = await hits(
      `export const useX = () => useIdentitySessionStore((state) => state.session);`,
      "hooks/context/identity-session.ts",
    );
    expect(internal).toEqual([]);

    const narrowed = await hits(
      `export const C = () => { const identity = useIdentitySession(); if (identity.status === "loading") return null; return identity.session ? <div /> : <button />; };`,
    );
    expect(narrowed).toEqual([]);
  });
});

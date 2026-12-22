import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import { DOCUMENTS, INLINE_PHRASE_RULE, inlinePhraseGuardConfigs } from "./inline-phrase-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const guard = new ESLint({
  cwd: REPO,
  overrideConfigFile: true,
  overrideConfig: [
    { files: ["**/*.{ts,tsx}"], languageOptions: { parser: tseslint.parser }, linterOptions: { noInlineConfig: true } },
    ...inlinePhraseGuardConfigs,
  ],
});

const flagged = async (path, source) => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, path) });
  return result.messages.map((message) => [message.ruleId, source.split("\n")[message.line - 1].trim()]);
};

const SCREEN = "apps/game/src/ui/features/zz-inline-probe.tsx";
const RUNNER = "apps/game/src/hooks/zz-inline-probe.ts";

describe("the inline phrase guard", () => {
  it("refuses a phrase typed as JSX text, a shown string or a visible attribute, and nothing a player never reads", async () => {
    const source = [
      'import { HARBOUR_WORDS } from "@/ui/design-system/kit/words";',
      "export const Probe = ({ open, count }: { open: boolean; count: number }) => (",
      '  <div className="text-hud-label" data-testid="harbour-probe" role="note">',
      "    <span>Ships wait</span>",
      '    <span>{open ? "Gate open" : HARBOUR_WORDS.shut}</span>',
      '    <input placeholder="Find a ship" aria-label={`${count} ships`} name="ship-search" />',
      '    <section ariaLabel="Harbour log" id="harbour-log" />',
      "    <span>{HARBOUR_WORDS.title}</span>",
      "    <span>{count} · ×</span>",
      "  </div>",
      ");",
    ].join("\n");

    expect(await flagged(SCREEN, source)).toEqual([
      [INLINE_PHRASE_RULE, "<span>Ships wait</span>"],
      [INLINE_PHRASE_RULE, '<span>{open ? "Gate open" : HARBOUR_WORDS.shut}</span>'],
      [INLINE_PHRASE_RULE, '<input placeholder="Find a ship" aria-label={`${count} ships`} name="ship-search" />'],
      [INLINE_PHRASE_RULE, '<input placeholder="Find a ship" aria-label={`${count} ships`} name="ship-search" />'],
      [INLINE_PHRASE_RULE, '<section ariaLabel="Harbour log" id="harbour-log" />'],
    ]);
  });

  it("refuses a phrase reached through a visible key or a constant the component shows", async () => {
    const source = [
      'const GATE = "Gate open";',
      'const ROLE = "harbour";',
      'const items = [{ label: "Ships wait", kind: "dock" }];',
      'const tabs = [{ ariaLabel: "Dock list", key: "dock" }];',
      "export const Probe = () => (",
      "  <ul role={ROLE}>",
      "    {items.map((item) => <li key={item.kind}>{item.label}</li>)}",
      "    <li>{GATE}</li>",
      "    <li>{tabs.map((tab) => tab.ariaLabel)}</li>",
      "  </ul>",
      ");",
    ].join("\n");

    expect(await flagged(SCREEN, source)).toEqual([
      [INLINE_PHRASE_RULE, 'const GATE = "Gate open";'],
      [INLINE_PHRASE_RULE, 'const items = [{ label: "Ships wait", kind: "dock" }];'],
      [INLINE_PHRASE_RULE, 'const tabs = [{ ariaLabel: "Dock list", key: "dock" }];'],
    ]);
  });

  it("refuses a notice's typed title, fallback and description, never its id", async () => {
    const source = [
      'import { toast } from "@/ui/features/event-feed/notify";',
      "export const sail = (error: unknown) => {",
      '  toast.info("The fleet sailed");',
      '  toast.failed(error, "The fleet could not sail");',
      '  toast.warning(WORDS.storm, { id: "storm-notice", description: "Wind rises" });',
      "};",
    ].join("\n");

    expect(await flagged(RUNNER, source)).toEqual([
      [INLINE_PHRASE_RULE, 'toast.info("The fleet sailed");'],
      [INLINE_PHRASE_RULE, 'toast.failed(error, "The fleet could not sail");'],
      [INLINE_PHRASE_RULE, 'toast.warning(WORDS.storm, { id: "storm-notice", description: "Wind rises" });'],
    ]);
  });

  it("counts a single lowercase word shown to the player, typed or JSX text", async () => {
    const source = [
      "export const Probe = ({ kind }: { kind: string }) => (",
      '  <HudRow label={kind === "dock" ? "harbour" : "Open sea"}>',
      "    <span>of</span>",
      "  </HudRow>",
      ");",
    ].join("\n");

    expect(await flagged(SCREEN, source)).toEqual([
      [INLINE_PHRASE_RULE, '<HudRow label={kind === "dock" ? "harbour" : "Open sea"}>'],
      [INLINE_PHRASE_RULE, '<HudRow label={kind === "dock" ? "harbour" : "Open sea"}>'],
      [INLINE_PHRASE_RULE, "<span>of</span>"],
    ]);
  });

  it("leaves out the legal page and the pre-registration's rules alone, the documents kept in English", async () => {
    const source = 'export const Probe = () => <p title="Ships wait">Ships wait</p>;';

    expect(DOCUMENTS).toEqual(["apps/game/src/shell/legal.tsx", "apps/game/src/shell/play/preregistration-rules.ts"]);
    expect((await Promise.all(DOCUMENTS.map((document) => flagged(document, source)))).flat()).toEqual([]);
    expect(await flagged("apps/game/src/shell/zz-inline-probe.tsx", source)).toEqual([
      [INLINE_PHRASE_RULE, source],
      [INLINE_PHRASE_RULE, source],
    ]);
  });

  it("leaves the words table, tests and labs alone", async () => {
    const source = 'export const Probe = () => <span title="Ships wait">Ships wait</span>;';

    expect(await flagged("apps/game/src/ui/design-system/kit/words.ts", 'toast.info("Ships wait");')).toEqual([]);
    expect(await flagged("apps/game/src/ui/features/zz-inline-probe.test.tsx", source)).toEqual([]);
    expect(await flagged("apps/game/src/lab/zz-inline-probe.tsx", source)).toEqual([]);
  });
});

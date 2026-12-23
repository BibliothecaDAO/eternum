import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { frontierSeasonOnePreset as preset } from "../../../../../../../config/source/frontier/season-one";
import { formatAmount } from "@bibliothecadao/types";
import { CastleView } from "../upgrade/castle-view";
import { buttonSeen, DrawnSheet, seenText } from "@/testing/frontier/drawn-sheet";
import { words } from "@/ui/design-system/kit/words";

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const Castle = (view: Pick<Parameters<typeof CastleView>[0], "now" | "upgrade">) => (
  <>
    <DrawnSheet />
    <CastleView laborRate="+1.7/min" lore={[]} onLore={() => {}} onClose={() => {}} {...view} />
  </>
);

const buttons = () => [...host.querySelectorAll<HTMLButtonElement>("button")];

describe("the castle", () => {
  const side = (level: number) => ({
    level,
    art: "realm-1" as const,
    plots: [6, 18, 36, 60][level],
    slots: [3, 4, 5, 6][level],
    wheatStore: preset.board.resourceStoreCaps[level],
    laborStore: preset.board.resourceStoreCaps[level],
    maxArmySize: [3_000, 9_000, 25_000, 60_000][level],
  });

  it("shows the level now and next with what it brings, and upgrades for its labor", () => {
    const onUpgrade = vi.fn();
    act(() =>
      root.render(
        <Castle
          now={side(1)}
          upgrade={{
            next: side(2),
            prices: [{ of: "labor", amount: 15_000 }],
            refusal: undefined,
            sending: false,
            onUpgrade: onUpgrade,
          }}
        />,
      ),
    );
    const sheet = host.querySelector("section[aria-label='Castle']")!;
    expect(sheet.textContent).toContain("City");
    expect(sheet.textContent).toContain("Kingdom");
    // One table read across, each thing the level gives now → next, in the owner's words (no "troops a deploy").
    const rows = [...sheet.querySelectorAll("[data-compare-row]")].map((row) => [
      row.querySelector("[data-compare-word]")!.textContent,
      ...[...row.querySelectorAll("[data-compare-figure]")].map((figure) => figure.textContent),
    ]);
    expect(rows).toEqual([
      ["Plots", "18", "36"],
      ["Wheat storage", formatAmount(side(1).wheatStore), formatAmount(side(2).wheatStore)],
      ["Labor storage", formatAmount(side(1).laborStore), formatAmount(side(2).laborStore)],
      [words.castleGives.slots, "4", "5"],
      [words.maxArmySize, "9,000", "25K"],
    ]);
    expect(sheet.textContent).toContain("15K");
    act(() => buttonSeen(sheet, words.upgrade)!.click());
    expect(onUpgrade).toHaveBeenCalled();
  });

  it("keeps Upgrade, dimmed, beside what it needs against what is held when the realm cannot pay, and nothing else", () => {
    const onUpgrade = vi.fn();
    act(() =>
      root.render(
        <Castle
          now={side(0)}
          upgrade={{
            next: side(1),
            prices: [{ of: "labor", amount: 4_000 }],
            refusal: { reason: { kind: "short", of: "labor", held: 2_011, need: 4_000, wait: 19 * 3_600 + 44 * 60 } },
            sending: false,
            onUpgrade: onUpgrade,
          }}
        />,
      ),
    );
    const sheet = host.querySelector("section[aria-label='Castle']")!;
    const upgrade = buttonSeen(sheet, words.upgrade)!;
    expect(upgrade.disabled).toBe(true);
    expect(sheet.textContent).toContain("Needs 4,000 Labor, have 2,011 · in 19h 44m");
    expect(buttons().map(seenText)).toEqual(["", words.upgrade]);
    act(() => upgrade.click());
    expect(onUpgrade).not.toHaveBeenCalled();
  });

  it("has no next side and no verb without an upgrade: the last level, or a castle the viewer does not own", () => {
    act(() => root.render(<Castle now={side(3)} upgrade={undefined} />));
    expect(buttonSeen(host, words.upgrade) !== undefined).toBe(false);
  });
});

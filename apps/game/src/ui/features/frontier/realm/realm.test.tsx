import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { frontierSeasonOnePreset as preset } from "../../../../../../../config/source/frontier/season-one";
import { buildingForms } from "../build/building-names";
import { BuildingType, formatAmount, formatCharge } from "@bibliothecadao/types";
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
            prices: [{ of: "labor", amount: 15_000, short: false }],
            refusal: undefined,
            sending: false,
            onUpgrade: onUpgrade,
          }}
        />,
      ),
    );
    const sheet = host.querySelector("section[aria-label='Castle']")!;
    expect(sheet.textContent).toContain("City");
    expect(sheet.textContent).toContain("Citadel");
    // One table read across, each thing the level gives now → next, in the owner's words (no "troops a deploy").
    const rows = [...sheet.querySelectorAll("[data-compare-row]")].map((row) => [
      row.querySelector("[data-compare-word]")!.textContent,
      ...[...row.querySelectorAll("[data-compare-figure]")].map((figure) => figure.textContent),
    ]);
    expect(rows).toEqual([
      [words.castleGives.plots, "18", "36"],
      [buildingForms(BuildingType.Pasture).other, "2", "3"],
      [words.castleGives.wheatStorage, formatAmount(side(1).wheatStore), formatAmount(side(2).wheatStore)],
      [words.castleGives.laborStorage, formatAmount(side(1).laborStore), formatAmount(side(2).laborStore)],
      [words.castleGives.slots, "4", "5"],
      [words.maxArmySize, "9,000", "25K"],
    ]);
    expect(sheet.textContent).toContain("15K");
    act(() => buttonSeen(sheet, words.upgrade)!.click());
    expect(onUpgrade).toHaveBeenCalled();
  });

  it("keeps the short price beside disabled Upgrade without repeating the stock", () => {
    const onUpgrade = vi.fn();
    act(() =>
      root.render(
        <Castle
          now={side(0)}
          upgrade={{
            next: side(1),
            prices: [{ of: "labor", amount: 4_000, short: true }],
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
    const price = [formatCharge(4_000), words.labor, words.researchTree.states.short].join(" ");
    expect(sheet.querySelector(`[role="img"][aria-label="${price}"]`)).not.toBeNull();
    expect(sheet.textContent).not.toContain(formatCharge(2_011));
    expect(buttons().map(seenText)).toEqual(["", words.upgrade]);
    act(() => upgrade.click());
    expect(onUpgrade).not.toHaveBeenCalled();
  });

  it("has no next side and no verb without an upgrade: the last level, or a castle the viewer does not own", () => {
    act(() => root.render(<Castle now={side(3)} upgrade={undefined} />));
    expect(buttonSeen(host, words.upgrade) !== undefined).toBe(false);
  });
});

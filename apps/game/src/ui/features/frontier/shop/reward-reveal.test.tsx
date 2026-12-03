import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { nativeFragmentConstants } from "@bibliothecadao/eternum/game-client";

import { REALM_SKINS } from "@/three/cosmetics/realm-skins";
import { SHOP_WORDS } from "@/ui/design-system/kit/words";

import { RedeemedReveal } from "./reward-reveal";

const QUEST_BONUS = 50;

it("reveals every grant of a redeemed Seal as a card: its quest bonus, its daily Fragments and its Aspect skins", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () =>
    root.render(<RedeemedReveal granted="seal" questBonusPercent={QUEST_BONUS} onCollect={() => {}} />),
  );

  const cards = [...document.querySelectorAll("[role=dialog] li")].map((card) => ({
    figure: card.querySelector("b")?.textContent,
    label: card.querySelector("small")?.textContent,
  }));
  expect(cards).toEqual([
    { figure: `+${QUEST_BONUS}%`, label: SHOP_WORDS.questBonus(null) },
    { figure: `+${nativeFragmentConstants.SEAL_DAILY_QUEST_FRAGMENTS}`, label: SHOP_WORDS.questFragments(null) },
    {
      figure: String(REALM_SKINS.filter((skin) => skin.family === "season-1").length),
      label: SHOP_WORDS.aspectSkins,
    },
  ]);
  await act(async () => root.unmount());
  host.remove();
});

it("still reveals a redeemed Seal's other grants in a game whose rules hold no quest bonus", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(<RedeemedReveal granted="seal" questBonusPercent={null} onCollect={() => {}} />));
  const labels = [...document.querySelectorAll("[role=dialog] li small")].map((label) => label.textContent);
  expect(labels).toEqual([SHOP_WORDS.questFragments(null), SHOP_WORDS.aspectSkins]);
  await act(async () => root.unmount());
  host.remove();
});

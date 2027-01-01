import { nativeRingConstants } from "@bibliothecadao/eternum/game-client";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { drawPart } from "@/testing/drawn-part";
import { DrawnSheet, seenText } from "@/testing/frontier/drawn-sheet";
import { picturesInFramePlace } from "@/testing/game-interface";
import { hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import type { UiBox } from "@/three/ui/ui-node";
import { facingOf, fightForecast, fightResult, type SiteCard, type SiteVerb, siteVerbFoot } from "./site-card-screen";
import { SiteCardView as OpenSiteCard } from "./site-card-view";
import { readSiteCard, type SiteFight } from "./site-card-plan";
import { campBeside, placeSite } from "./site-fixture";
import { troopTypeMeaning } from "@/ui/design-system/domain-icon-meaning";
import { compactIconUrl, iconUrl, resourceMeaning } from "@/ui/design-system/icon-meaning";
import type { SiteKind } from "@bibliothecadao/eternum";
import { TARGET_MARKS } from "./site-marks";
import { plateRows } from "@/three/map-plates/map-plate-rows";
import {
  BEASTS,
  STRAGGLERS,
  formatPercent,
  formatPoints,
  formatShort,
  frontierSiteName,
  StructureType,
  ResourcesIds,
  TroopType,
  VEIL_BOSSES,
} from "@bibliothecadao/types";
import { useOpenFrames } from "@/ui/design-system/kit/open-frames";
import { words as wordTable } from "@/ui/design-system/kit/words";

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

const SiteCardView = (card: SiteCard) => (
  <>
    <DrawnSheet />
    <OpenSiteCard {...card} />
  </>
);

const LOOK = hudLook("frontier", true);
const pictures = () => picturesInFramePlace("sheet", { phone: true });
const markOf = (side: Element | null, label: string) => side?.querySelector(`[role="img"][aria-label="${label}"]`);

const army = { art: "knight-t1" as const, troops: 5_000 };
const buttons = () => [...document.querySelectorAll<HTMLButtonElement>("section[role=dialog] button")];

describe("the Veil boss's card", () => {
  const worth = (points: number, power: number) => ({ points, troops: points * 1_000, fragments: points, power });
  const boss = { kind: "Hydra" as const, now: worth(18, 1.8), most: worth(30, 3) };
  const show = (card: Partial<SiteCard>) =>
    act(() =>
      root.render(
        <SiteCardView
          site="VeilBoss"
          beast={{ name: "Hydra", beast: "hydra", combatClass: "Archer" }}
          army={null}
          guard={18_000}
          fight={undefined}
          pay={null}
          boss={boss}
          verb={null}
          onClose={() => {}}
          {...card}
        />,
      ),
    );
  const dialog = () => document.querySelector("section[role=dialog]")!;
  const rows = () => [...dialog().querySelectorAll("li")].map((row) => row.textContent);
  const { veilBoss } = wordTable;
  const wins = veilBoss.wins.Hydra(1.8);

  it("shows the share of starting troops dealt on each melee strike", () => {
    expect(wins).toContain(formatPercent(boss.now.power / 100));
  });

  it("shows today's worth beside the most when no army is selected, its troops as they stand", () => {
    show({ name: "Stormfall", guard: 5_000 });
    expect(dialog().textContent).toContain(VEIL_BOSSES.Hydra.name);
    expect(dialog().textContent).toContain(formatPoints(boss.now.points));
    expect(rows()).toHaveLength(3);
    expect(rows()[0]).toContain("5,000");
    expect(rows()[0]).toContain("30,000");
    expect(rows()[1]).toContain(veilBoss.powerOf.Hydra(1.8));
    expect(rows()[1]).toContain(veilBoss.powerOf.Hydra(3));
    expect(rows()[2]).toContain("18");
    expect(dialog().textContent!.replace(/\s+/g, "")).toContain(wins.replace(/\s+/g, ""));
  });

  const press = (name: string) =>
    act(() =>
      buttons()
        .find((button) => button.getAttribute("aria-label") === name)!
        .click(),
    );
  const showsItsWorthBehindTheQuestionMark = () => {
    expect(rows()).toEqual([]);
    press(TARGET_MARKS.VeilBoss.word);
    expect(rows()[0]).toContain("30,000");
    expect(rows()[1]).toContain(veilBoss.powerOf.Hydra(3));
    expect(dialog().textContent!.replace(/\s+/g, "")).toContain(wins.replace(/\s+/g, ""));
    expect(dialog().querySelectorAll("[data-fight-side]")).toHaveLength(2);
    expect(dialog().querySelector('button[aria-expanded="true"]')).toBeTruthy();
    press(TARGET_MARKS.VeilBoss.word);
    expect(rows()).toEqual([]);
    expect(dialog().querySelectorAll("[data-fight-side]")).toHaveLength(2);
  };

  it("keeps today's power over a phone's fight, and what beating it wins behind the question mark", () => {
    show({
      army,
      fight: { troopsLost: 180, guardLeft: 0 },
      verb: { kind: "attack", stamina: 30, onAttack: () => {} },
    });
    expect(dialog().querySelectorAll("[data-fight-side]")).toHaveLength(2);
    expect(dialog().textContent).toContain(veilBoss.powerOf.Hydra(1.8));
    showsItsWorthBehindTheQuestionMark();
  });

  it("keeps the forecast and attack on the same card while inspecting the rules", () => {
    const attack = { kind: "attack" as const, stamina: 50, onAttack: vi.fn() };
    const outcome = () => dialog().querySelector("[data-fight-outcome]")?.textContent;
    show({ name: "Stormfall", army, fight: { troopsLost: 180, guardLeft: 0 }, verb: attack });
    expect(seenText(dialog()).startsWith(`Stormfall${VEIL_BOSSES.Hydra.name}`)).toBe(true);
    expect(outcome()).toBe(wordTable.fight.willWin);
    showsItsWorthBehindTheQuestionMark();
    act(() => buttons().at(-1)!.click());
    expect(attack.onAttack).toHaveBeenCalledOnce();

    show({ army, fight: { troopsLost: 5_000, guardLeft: 900 }, verb: attack });
    expect(outcome()).toBe(wordTable.fight.willLoseArmy);
  });

  it("confirms an attack with the rules open and after Escape collapses them", () => {
    const onAttack = vi.fn();
    show({ army, fight: { troopsLost: 180, guardLeft: 0 }, verb: { kind: "attack", stamina: 30, onAttack } });
    press(TARGET_MARKS.VeilBoss.word);
    const key = (key: string) => {
      act(() => {
        document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      });
    };
    expect(rows()).toHaveLength(3);
    key("Enter");
    expect(onAttack).toHaveBeenCalledOnce();
    key("Escape");
    expect(rows()).toHaveLength(0);
    expect(dialog().querySelectorAll("[data-fight-side]")).toHaveLength(2);
    key("Enter");
    expect(onAttack).toHaveBeenCalledTimes(2);
  });

  it("opens the rest of its rules behind the question mark, and comes back to the card", () => {
    show({});
    press(TARGET_MARKS.VeilBoss.word);
    const told = dialog().textContent!.replace(/\s+/g, "");
    for (const line of [veilBoss.against, veilBoss.grows(1_000, 2_000), veilBoss.outpost])
      expect(told).toContain(line.replace(/\s+/g, ""));
    press(TARGET_MARKS.VeilBoss.word);
    expect(rows()).toHaveLength(3);
  });
});

describe("a guarded site's card", () => {
  it("renders a Surface herd's reward beside its Victory verdict", () => {
    const { store, site, structure, attack } = campBeside("Beasts");
    placeSite(store);
    const plan = readSiteCard(store, site, structure, attack({ col: 41, row: 2, alt: false }));
    expect(plan.payout).toEqual({ resourceId: ResourcesIds.Wheat, amount: 750, fits: 750 });
    const payout = plan.payout!;
    act(() =>
      root.render(
        <SiteCardView
          site="Beasts"
          beast={plan.beast && plan.guard ? { ...plan.beast, combatClass: plan.guard.type } : undefined}
          army={army}
          guard={plan.guard?.count}
          fight={{ troopsLost: 30, guardLeft: 0 }}
          pay={{ icon: resourceMeaning(payout.resourceId), amount: payout.amount, fits: payout.fits }}
          verb={{ kind: "attack", stamina: plan.attackStamina, onAttack: () => {} }}
          onClose={() => {}}
        />,
      ),
    );
    expect(document.querySelector("[data-fight-outcome]")?.textContent).toBe(wordTable.fight.willWin);
    expect(document.querySelector("[data-fight-reward]")?.textContent).toBe(formatShort(750, { signed: true }));
  });

  it("heads the attack with what it earns, and reads each side before and after as numbers alone", () => {
    const onAttack = vi.fn();
    act(() =>
      root.render(
        <SiteCardView
          site="Camp"
          beast={{ name: BEASTS.troll.name, beast: "troll", combatClass: "Knight" }}
          army={army}
          guard={1_100}
          fight={{
            troopsLost: 180,
            guardLeft: 0,
          }}
          pay={{ icon: "labor", amount: 550 }}
          verb={{ kind: "attack", stamina: 30, onAttack }}
          onClose={() => {}}
        />,
      ),
    );
    const card = document.querySelector(`section[aria-label='${BEASTS.troll.name}']`)!;
    expect(card.querySelector("[data-fight-outcome]")?.textContent).toBe(wordTable.fight.willWin);
    expect(seenText(card).match(/(?<!−)1,100/g)).toHaveLength(1);
    const sides = [...card.querySelectorAll("[data-fight-side]")].map((side) => side.getAttribute("aria-label"));
    expect(sides).toEqual(["Army 5,000 → 4,820, −180 · 4% lost", `${BEASTS.troll.name} 1,100 → 0, −1,100 · 100% lost`]);
    expect(card.textContent).not.toContain("When cleared");
    expect(card.textContent).toContain("+550");
    const attack = buttons().find((button) => button.textContent?.startsWith("Attack"))!;
    expect(attack.getAttribute("aria-label")).toBe(wordTable.attack);
    expect(attack.getAttribute("aria-description")).toBe(wordTable.unitDetails.staminaCost(30));
    expect(attack.querySelector('[data-attack-stamina="30"]')).not.toBeNull();
    act(() => attack.click());
    expect(onAttack).toHaveBeenCalled();
  });

  it("holds only Realm and Attack in its foot, Attack alone at the right, and no whole fight's figures (owner, 10-27)", () => {
    act(() =>
      root.render(
        <SiteCardView
          site="Camp"
          beast={{ name: BEASTS.troll.name, beast: "troll", combatClass: "Knight" }}
          army={{ ...army, troops: 1_500 }}
          guard={1_300}
          fight={{
            troopsLost: 180,
            guardLeft: 740,
          }}
          pay={{ icon: "wood", amount: 650, fits: 120 }}
          verb={{ kind: "attack", stamina: 30, onAttack: () => {} }}
          onRealm={() => {}}
          onClose={() => {}}
        />,
      ),
    );
    const foot = buttons().map(seenText).filter(Boolean);
    expect(foot).toHaveLength(2);
    expect(foot[0]).toBe(wordTable.realm);
    expect(foot[1]).toMatch(/^Attack/);
    expect(document.body.textContent).not.toContain("Details");
    expect(document.body.textContent).not.toContain("The whole fight");
  });

  it("keeps the clear reward visible in a losing map duel", () => {
    act(() =>
      root.render(
        <SiteCardView
          site="Camp"
          beast={undefined}
          army={army}
          guard={20000}
          fight={{ troopsLost: army.troops, guardLeft: 17000 }}
          pay={{ icon: "labor", amount: 800 }}
          verb={{ kind: "attack", stamina: 30, onAttack: () => {} }}
          duel={{ ownId: 1, foeId: 2, stamina: { cost: 30, held: 50, wait: undefined } }}
          onClose={() => {}}
        />,
      ),
    );
    expect(document.querySelector("[data-fight-outcome]")?.textContent).toBe(wordTable.fight.willLoseArmy);
    expect(document.querySelector("[data-fight-reward]")?.textContent).toBe(formatShort(800, { signed: true }));
    expect(document.querySelector("section[role=dialog]")?.textContent).toContain(wordTable.siteCleared.reward);
  });

  it("heads a loss in red with the guard left, and keeps Attack, in red", () => {
    act(() =>
      root.render(
        <SiteCardView
          site="Ruin"
          beast={{ name: "Ammit", beast: "ammit", combatClass: "Knight" }}
          army={{ ...army, troops: 1_200 }}
          guard={3_400}
          fight={{
            troopsLost: 1_200,
            guardLeft: 2_300,
          }}
          pay={null}
          verb={{ kind: "attack", stamina: 30, onAttack: () => {} }}
          onClose={() => {}}
        />,
      ),
    );
    const card = document.querySelector("section[aria-label='Ruin']")!;
    expect(pictures().filter((url) => url === iconUrl("beast-ammit", 128))).toHaveLength(1);
    expect(card.querySelector("[data-fight-outcome]")?.textContent).toContain(wordTable.fight.willLoseArmy);
    expect(card.textContent).toContain(wordTable.fight.slotRestarts);
    expect(card.querySelector("[data-fight-reward]")).toBeNull();
    expect(pictures()).not.toContain(iconUrl("troops", 128));
    expect(card.textContent).toContain("2,300");
    const attack = buttons().find((button) => button.textContent?.startsWith("Attack"))!;
    expect(attack.disabled).toBe(false);
    const verb: SiteVerb = { kind: "attack", stamina: 30, onAttack: () => {} };
    const [, drawn] = siteVerbFoot(verb, { site: "Ruin", look: LOOK, lost: true }).actions!;
    const { button } = kitOf(LOOK);
    expect((drawn as UiBox).paint).toEqual(button(wordTable.attack, () => {}, { kind: "danger" }).paint);
    expect(document.querySelector('[role="status"]')).toBeNull();
  });

  it("reads the owner's Blightglow Rift as this attack leaves it: 794 → 193 against 1,400 → 1,033, and warns of no loss", () => {
    const onAttack = vi.fn();
    act(() =>
      root.render(
        <SiteCardView
          site="Rift"
          name="Blightglow"
          beast={{ name: "Wyvern", beast: "wyvern", combatClass: "Knight" }}
          army={{ ...army, troops: 794 }}
          guard={1_400}
          fight={{ troopsLost: 601, guardLeft: 1_033 }}
          pay={{ icon: "essence", amount: 4_200 }}
          verb={{ kind: "attack", stamina: 30, onAttack }}
          onClose={() => {}}
        />,
      ),
    );
    const card = document.querySelector("section[aria-label='Blightglow Rift']")!;
    expect(card.querySelector("[data-fight-outcome]")?.textContent).toContain(wordTable.fight.holds);
    expect(card.querySelector("[data-fight-reward]")?.textContent).toBe("+4.2K");
    expect(card.textContent).toContain("794");
    expect(card.textContent).toContain("193");
    expect(card.textContent).toContain("1,400");
    expect(card.textContent).toContain("1,033");
    expect(card.textContent).not.toContain("Army will be lost");
    expect(document.querySelector('[role="status"]')).toBeNull();
    const sides = [...card.querySelectorAll("[data-fight-side]")].map((side) => side.getAttribute("aria-label"));
    expect(sides).toEqual(["Army 794 → 193, −601 · 76% lost", "Wyvern 1,400 → 1,033, −367 · 26% lost"]);
    act(() => void document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    expect(onAttack).toHaveBeenCalledOnce();
  });

  it("says their army survives instead of the guard survives in army-vs-army combat", () => {
    const attacker = { ...army, troops: 1_500 };
    const facing = facingOf(attacker, 1_400, { troopsLost: 600, guardLeft: 800 });
    const { surface, clear } = drawPart(
      LOOK,
      fightForecast(
        {
          army: attacker,
          guard: 1_400,
          facing,
          beast: undefined,
          enemyCategory: TroopType.Knight,
          figures: undefined,
          guardIcon: "troops",
          siteGuard: false,
        },
        LOOK,
        fightResult(facing, false, [], LOOK),
      ),
    );
    const outcome = surface.querySelector("[data-fight-outcome]")?.textContent;
    clear();
    expect(outcome).toBe(wordTable.fight.armyHolds);
    expect(outcome).not.toContain(wordTable.fight.holds);
  });

  it("paints a defending rival army from its TroopType unit portrait instead of the generic helmet", () => {
    for (const defenderCategory of Object.values(TroopType)) {
      act(() =>
        root.render(
          <SiteCardView
            site="Camp"
            name="Rival"
            beast={undefined}
            army={{ ...army, troops: 1_500 }}
            guard={1_200}
            defenderCategory={defenderCategory}
            fight={{ troopsLost: 400, guardLeft: 0 }}
            pay={null}
            verb={{ kind: "attack", stamina: 30, onAttack: () => {} }}
            onClose={() => {}}
          />,
        ),
      );
      expect(pictures()).toContain(iconUrl(troopTypeMeaning(defenderCategory), 128));
      expect(pictures()).not.toContain(iconUrl("troops", 128));
    }
  });

  it("forecasts a clear that pays nothing with no site count, for a site and an army alike", () => {
    act(() =>
      root.render(
        <SiteCardView
          site="Camp"
          beast={{ name: BEASTS.troll.name, beast: "troll", combatClass: "Knight" }}
          army={army}
          guard={1_100}
          fight={{
            troopsLost: 180,
            guardLeft: 0,
          }}
          pay={null}
          verb={{ kind: "attack", stamina: 30, onAttack: () => {} }}
          onClose={() => {}}
        />,
      ),
    );
    expect(document.querySelector("[data-fight-outcome]")?.textContent).toBe(wordTable.fight.willWin);
    expect(document.querySelector("[data-fight-reward]")).toBeNull();
    expect(document.body.textContent).not.toContain("site");
  });

  it("earns what fits, marked Full, when the store would overflow, with Realm to make room; never blocks the attack", () => {
    const onRealm = vi.fn();
    act(() =>
      root.render(
        <SiteCardView
          site="Camp"
          beast={{ name: BEASTS.troll.name, beast: "troll", combatClass: "Knight" }}
          army={army}
          guard={1_100}
          fight={{
            troopsLost: 180,
            guardLeft: 0,
          }}
          pay={{ icon: "labor", amount: 550, fits: 120 }}
          verb={{ kind: "attack", stamina: 30, onAttack: () => {} }}
          onRealm={onRealm}
          onClose={() => {}}
        />,
      ),
    );
    const spoils = document.querySelector("[data-fight-reward]")!;
    expect(spoils.textContent).toBe(`+120${wordTable.restDidNotFit}`);
    expect(spoils.querySelector("[role=tooltip]")).toBeNull();
    act(() =>
      buttons()
        .find((button) => button.textContent === "Realm")!
        .click(),
    );
    expect(onRealm).toHaveBeenCalled();
    expect(buttons().some((button) => button.textContent?.startsWith("Attack"))).toBe(true);
  });

  // Owner, 28 October 2026: "the need 30 stamina line can actually replace the 30 stamina below it it just makes more
  // sense, and we save space".
  it("holds Attack back when the army is short, the stamina it needs, has and waits for in the foot, the cost's place", () => {
    act(() =>
      root.render(
        <SiteCardView
          site="Camp"
          beast={{ name: BEASTS.troll.name, beast: "troll", combatClass: "Knight" }}
          army={army}
          guard={1_100}
          fight={{
            troopsLost: 180,
            guardLeft: 0,
          }}
          pay={{ icon: "labor", amount: 550 }}
          verb={{ kind: "short", stamina: { cost: 30, held: 10, wait: 40 * 60 } }}
          onClose={() => {}}
        />,
      ),
    );
    expect(document.querySelector('[role="alert"]')?.textContent).toBe("Needs 30 stamina, have 10 · in 40m");
    const attack = buttons().find((button) => seenText(button) === wordTable.attack)!;
    expect(attack.disabled).toBe(true);
    expect(document.querySelectorAll('[role="status"], [role="alert"]')).toHaveLength(1);
    expect(document.querySelector("[data-attack-stamina]")).toBeNull();
  });
});

describe("a guarded site's card with no army chosen", () => {
  it("shows a band's Oath beside its pay", () => {
    for (const holdsOath of [true, false]) {
      act(() =>
        root.render(
          <SiteCardView
            site="Beasts"
            beast={undefined}
            army={null}
            guard={1_200}
            fight={undefined}
            pay={{ icon: "wheat", amount: 3_600 }}
            holdsOath={holdsOath}
            verb={null}
            onClose={() => {}}
          />,
        ),
      );
      const reward = document.querySelector("section[role=dialog] [data-fight-reward]")!;
      expect(seenText(reward)).toBe(holdsOath ? `+3.6K${wordTable.siteOath.label}` : "+3.6K");
      expect(pictures().includes(compactIconUrl("shrine"))).toBe(holdsOath);
    }
  });

  it("names a rift by its name and kind, as the map's hover does, with an army chosen or not", () => {
    // The playtest's Brimdeep: its hover reads "Brimdeep Rift" over "Dark fey".
    const [hover] = plateRows({
      kind: "structure",
      relation: "neutral",
      owner: "",
      beast: BEASTS.fairy.name,
      name: frontierSiteName(StructureType.Rift),
      named: false,
      place: "Brimdeep",
      guards: [{ type: "knight", tier: 1, count: 1_200 }],
      arrivals: [],
      icon: "rift",
    });
    const hoverTitle = hover!.map((segment) => ("text" in segment ? segment.text : "")).join("");
    expect(hoverTitle).toBe("Brimdeep Rift");
    for (const chosen of [null, army]) {
      act(() =>
        root.render(
          <SiteCardView
            site="Rift"
            name="Brimdeep"
            beast={{ name: BEASTS.fairy.name, beast: "dark-fey", combatClass: "Archer" }}
            army={chosen}
            guard={1_200}
            fight={undefined}
            pay={{ icon: "essence", amount: 3_600 }}
            verb={null}
            onClose={() => {}}
          />,
        ),
      );
      expect(document.querySelector("section[role=dialog]")!.getAttribute("aria-label")).toBe(hoverTitle);
    }
  });

  it("keeps a named ruin's distinct kind and guard species beside its strength", () => {
    act(() =>
      root.render(
        <SiteCardView
          site="Ruin"
          name="North Watch"
          beast={{ name: "Ammit", beast: "ammit", combatClass: "Knight" }}
          army={null}
          guard={1_100}
          fight={undefined}
          pay={null}
          verb={null}
          onClose={() => {}}
        />,
      ),
    );
    const card = document.querySelector("section[aria-label='North Watch Ruin']")!;
    expect(seenText(card).match(/North Watch/g)).toHaveLength(1);
    // Its kind is in its title, as the hover says it; the guard's token, its strength under it, then its beast.
    expect(seenText(card.querySelector("[data-site-head]")!)).toBe("1,100Ammit");
    expect(card.querySelector("[data-guard-token]")?.getAttribute("aria-label")).toBe("Ammit 1,100");
    expect(seenText(card).match(/1,100|1\.1K/g)).toHaveLength(1);
  });

  // Owner, 28 October 2026: "agree with no picker".
  it("lists no army and offers no step: what the site is and pays, and its guard", () => {
    act(() =>
      root.render(
        <SiteCardView
          site="Rift"
          beast={{ name: BEASTS.fairy.name, beast: "dark-fey", combatClass: "Archer" }}
          army={null}
          guard={1_100}
          fight={undefined}
          pay={{ icon: "essence", amount: 3_300 }}
          verb={null}
          onClose={() => {}}
        />,
      ),
    );
    const card = document.querySelector("section[data-kit-sheet]")!;
    expect(seenText(card.querySelector("[data-site-head]")!)).toBe(`1,100${BEASTS.fairy.name}+3.3K`);
    expect(markOf(card, wordTable.combatMark.bow)?.textContent).toBe(wordTable.beastMarkTips.bow);
    expect(buttons().map((button) => button.getAttribute("aria-label"))).toEqual([
      wordTable.close,
      wordTable.unitDetails.inspectLabel(BEASTS.fairy.name),
    ]);
    expect(card.textContent).not.toContain("Pick an army");
  });
});

describe("Enter on a guarded site's card", () => {
  const enter = () => new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
  const card = (fight: "wins" | "loses", onAttack: () => void) => (
    <SiteCardView
      site="Camp"
      beast={undefined}
      army={army}
      guard={1_100}
      fight={{
        troopsLost: fight === "wins" ? 180 : army.troops,
        guardLeft: fight === "wins" ? 0 : 900,
      }}
      pay={{ icon: "labor", amount: 550 }}
      verb={{ kind: "attack", stamina: 30, onAttack }}
      onClose={() => {}}
    />
  );

  it("confirms the attack the army wins", () => {
    const onAttack = vi.fn();
    act(() => root.render(card("wins", onAttack)));
    act(() => void document.body.dispatchEvent(enter()));
    expect(onAttack).toHaveBeenCalledTimes(1);
  });

  it("never sends the attack that loses the army: that one takes its own tap", () => {
    const onAttack = vi.fn();
    act(() => root.render(card("loses", onAttack)));
    act(() => void document.body.dispatchEvent(enter()));
    expect(onAttack).not.toHaveBeenCalled();
  });
});

describe("a guarded site's card for an army out of reach", () => {
  it("holds Attack back and says the site is too far when no order of the army leads beside it", () => {
    act(() =>
      root.render(
        <SiteCardView
          site="Rift"
          beast={{ name: BEASTS.fairy.name, beast: "dark-fey", combatClass: "Archer" }}
          army={army}
          guard={1_100}
          fight={undefined}
          pay={{ icon: "essence", amount: 300 }}
          verb={{ kind: "far" }}
          onClose={() => {}}
        />,
      ),
    );
    expect(buttons().find((button) => button.textContent?.startsWith("Attack"))?.disabled).toBe(true);
    expect(document.querySelector('[role="status"]')?.textContent).toBe(wordTable.tooFarFrom("Rift"));
  });

  it("offers Move toward the site, with the same line, while an order leads beside it", () => {
    const onMove = vi.fn();
    act(() =>
      root.render(
        <SiteCardView
          site="Rift"
          beast={{ name: BEASTS.fairy.name, beast: "dark-fey", combatClass: "Archer" }}
          army={army}
          guard={1_100}
          fight={undefined}
          pay={{ icon: "essence", amount: 300 }}
          verb={{ kind: "move", prices: [{ of: "stamina", amount: 20 }], onMove }}
          onClose={() => {}}
        />,
      ),
    );
    expect(buttons().some((button) => button.textContent?.startsWith("Attack"))).toBe(false);
    // Move carries its verb only; what it costs is the line under it.
    expect(buttons().find((button) => button.textContent?.startsWith("Move"))!.textContent).toBe("Move");
    expect(document.querySelector('[role="img"][aria-label="20 stamina"]')).not.toBeNull();
    act(() =>
      buttons()
        .find((button) => button.textContent?.startsWith("Move"))!
        .click(),
    );
    expect(onMove).toHaveBeenCalled();
    expect(document.querySelector('[role="status"]')?.textContent).toBe(wordTable.tooFarFrom("Rift"));
  });
});

it("titles a single roaming Wraith by its species", () => {
  act(() =>
    root.render(
      <SiteCardView
        site="Beasts"
        beast={{ name: BEASTS.wraith.name, beast: "wraith", combatClass: "Archer" }}
        army={null}
        guard={314}
        fight={undefined}
        pay={null}
        verb={null}
        onClose={() => {}}
      />,
    ),
  );
  expect(host.querySelector("[data-kit-sheet]")?.getAttribute("aria-label")).toBe(BEASTS.wraith.name);
  const token = host.querySelector(`[data-guard-token][aria-label="${BEASTS.wraith.name} 314"]`);
  expect(markOf(token, wordTable.combatMark.bow)).toBeTruthy();
});

it("shows Melee and Ranged marks on both attacker and defender portraits without a strike-order banner while keeping empty forecast placeholder", () => {
  const cases = [
    {
      attacker: TroopType.Archer,
      defender: TroopType.Knight,
      oursMark: wordTable.combatMark.bow,
      theirsMark: wordTable.combatMark.blade,
    },
    {
      attacker: TroopType.Knight,
      defender: TroopType.Archer,
      oursMark: wordTable.combatMark.blade,
      theirsMark: wordTable.combatMark.bow,
    },
    {
      attacker: TroopType.Knight,
      defender: TroopType.Knight,
      oursMark: wordTable.combatMark.blade,
      theirsMark: wordTable.combatMark.blade,
    },
  ];
  for (const each of cases) {
    act(() =>
      root.render(
        <SiteCardView
          site="Camp"
          beast={{ name: BEASTS.troll.name, beast: "troll", combatClass: each.defender }}
          army={{ art: "knight-t1", troops: 2_000, category: each.attacker }}
          guard={1_000}
          fight={undefined}
          pay={null}
          verb={{ kind: "far" }}
          onClose={() => {}}
        />,
      ),
    );
    expect(markOf(document.querySelector('[data-fight-side="ours"]'), each.oursMark)).toBeTruthy();
    expect(markOf(document.querySelector('[data-fight-side="theirs"]'), each.theirsMark)).toBeTruthy();
    expect(document.querySelector('[data-fight-side="ours"]')?.getAttribute("aria-label")).toBe("Army 2,000 → —");
    expect(document.querySelector('[data-fight-side="theirs"]')?.getAttribute("aria-label")).toBe(
      `${BEASTS.troll.name} 1,000 → —`,
    );
  }
});

it("heads the card with the site's kind, and offers the supply post its clear opens", () => {
  act(() =>
    root.render(
      <SiteCardView
        site="Camp"
        beast={{ name: BEASTS.troll.name, beast: "troll", combatClass: "Knight" }}
        army={{ art: "knight-t1", troops: 2_005 }}
        guard={1_000}
        fight={{ troopsLost: 325, guardLeft: 0 }}
        pay={{ icon: "labor", amount: 675 }}
        holdsOath
        opensPost
        verb={{ kind: "attack", stamina: 10, onAttack: () => {} }}
        onClose={() => {}}
      />,
    ),
  );
  const card = document.querySelector("section[data-kit-sheet]")!;
  expect(seenText(card).startsWith(`${BEASTS.troll.name}${TARGET_MARKS.Camp.word}`)).toBe(true);
  expect(seenText(document.querySelector("[data-fight-reward]")!)).toBe(
    `+675${wordTable.siteOath.label}${wordTable.supplyPost.chip}`,
  );
  expect(seenText(document.querySelector('[data-fight-side="ours"]')!)).toBe("−325" + "2,005→1,680");
  expect(seenText(document.querySelector('[data-fight-side="theirs"]')!)).toBe(`${wordTable.fight.defeated}1,000→0`);
});

it("says what a straggler's site takes off the Deep Shadow, and only its relic odds once the Deep Shadow is beaten", () => {
  const draw = (shadowCut: number | undefined) => {
    act(() =>
      root.render(
        <SiteCardView
          site="Beasts"
          beast={{ name: STRAGGLERS.Knight.name, beast: "knight", combatClass: "Knight" }}
          army={{ art: "knight-t1", troops: 2_005 }}
          guard={1_000}
          fight={{ troopsLost: 325, guardLeft: 0 }}
          pay={null}
          straggler={{ shadowCut, sitesPerRelic: nativeRingConstants.STRAGGLERS_PER_RELIC }}
          verb={{ kind: "attack", stamina: 10, onAttack: () => {} }}
          onClose={() => {}}
        />,
      ),
    );
    return document.querySelector("section[data-kit-sheet]")!;
  };
  expect(draw(1_250).textContent).toContain(wordTable.straggler.shadowCut("1,250"));
  expect(draw(1_250).textContent).not.toContain(wordTable.fight.slotRestarts);
  expect(draw(undefined).textContent).not.toContain(wordTable.straggler.shadowCut("1,250"));
  expect(draw(undefined).textContent).toContain(
    wordTable.straggler.relicOdds(nativeRingConstants.STRAGGLERS_PER_RELIC),
  );
});

it("says in how many attacks the army wins, and that the guard survives where it cannot", () => {
  const draw = (attacks: number | undefined) => {
    act(() =>
      root.render(
        <SiteCardView
          site="Camp"
          beast={undefined}
          army={{ art: "knight-t1", troops: 2_000 }}
          guard={974}
          fight={{ troopsLost: 325, guardLeft: 307, attacks }}
          pay={null}
          verb={{ kind: "attack", stamina: 30, onAttack: () => {} }}
          onClose={() => {}}
        />,
      ),
    );
    return document.querySelector("[data-fight-outcome]")!.textContent;
  };
  let said: readonly (string | undefined)[] = [];
  const FramesSay = () => {
    said = useOpenFrames().map(({ says }) => says);
    return null;
  };
  const reader = createRoot(document.createElement("div"));
  act(() => reader.render(<FramesSay />));
  expect(draw(2)).toBe(wordTable.opening.winsIn(2));
  expect(said).toEqual([wordTable.opening.winsIn(2)]);
  expect(draw(undefined)).toBe(wordTable.fight.holds);
  expect(said).toEqual([wordTable.fight.holds]);
  act(() => reader.unmount());
});

describe("one fight panel for every state of every target (owner, 10-27: 'this panel doesnt match at all')", () => {
  const holds: SiteFight = { troopsLost: 180, guardLeft: 740 };
  const clears: SiteFight = { troopsLost: 180, guardLeft: 0 };
  const attack: SiteVerb = { kind: "attack", stamina: 30, onAttack: () => {} };
  /** Each state: the forecast the card holds, its step, the two sides' figures kept, the line and whether Attack runs. */
  const STATES: {
    state: string;
    fight: SiteFight | undefined;
    verb: SiteVerb;
    kept: [string, string];
    /** What the attack costs each side, under its bar, where the fight is known. */
    lost: [string | undefined, string | undefined];
    line: (word: string) => string | undefined;
    attacks: boolean;
  }[] = [
    {
      state: "in reach, clearing it",
      fight: clears,
      verb: attack,
      kept: ["4,820", "0"],
      lost: ["−180 · 4% lost", "−1,100 · 100% lost"],
      line: () => undefined,
      attacks: true,
    },
    {
      state: "in reach, the guard holds",
      fight: holds,
      verb: attack,
      kept: ["4,820", "740"],
      lost: ["−180 · 4% lost", "−360 · 33% lost"],
      line: () => undefined,
      attacks: true,
    },
    {
      state: "too far",
      fight: undefined,
      verb: { kind: "far" },
      kept: ["—", "—"],
      lost: [undefined, undefined],
      line: (word) => `Too far from the ${word}`,
      attacks: false,
    },
    {
      // The contract refuses an attack short of its stamina, so the card holds no figures, only why.
      state: "short of stamina",
      fight: { refused: true },
      verb: { kind: "short", stamina: { cost: 30, held: 10, wait: 40 * 60 } },
      kept: ["—", "—"],
      lost: [undefined, undefined],
      line: () => "Needs 30 stamina, have 10 · in 40m",
      attacks: false,
    },
    {
      state: "refused",
      fight: { refused: true },
      verb: { ...attack, refused: "The army is on battle cooldown" },
      kept: ["—", "—"],
      lost: [undefined, undefined],
      line: () => "The army is on battle cooldown",
      attacks: true,
    },
  ];
  for (const target of Object.keys(TARGET_MARKS) as SiteKind[])
    for (const { state, fight, verb, kept, lost, line, attacks } of STATES)
      it(`draws both sides for ${target}, ${state}, with its line and its step`, () => {
        act(() =>
          root.render(
            <SiteCardView
              site={target}
              beast={undefined}
              army={army}
              guard={1_100}
              fight={fight}
              pay={null}
              verb={verb}
              onClose={() => {}}
            />,
          ),
        );
        const sides = [...document.querySelectorAll("section[role=dialog] [data-fight-side]")].map((side) =>
          side.getAttribute("aria-label"),
        );
        const heard = (said: string, lost: string | undefined) => (lost ? `${said}, ${lost}` : said);
        expect(sides).toEqual([heard(`Army 5,000 → ${kept[0]}`, lost[0]), heard(`Troops 1,100 → ${kept[1]}`, lost[1])]);
        expect(document.querySelector('[role="status"], [role="alert"]')?.textContent).toBe(
          line(TARGET_MARKS[target].word),
        );
        const attackBtn = buttons().find((button) => button.textContent?.startsWith("Attack"));
        expect(attackBtn?.disabled).toBe(!attacks);
        expect(attackBtn?.querySelector('[data-attack-stamina="30"]') !== null).toBe(attacks);
      });
});

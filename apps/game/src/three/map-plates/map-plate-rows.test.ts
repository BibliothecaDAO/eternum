import {
  aspectName,
  deepSites,
  formatCount,
  FRAGMENT,
  FRAGMENTS,
  rankedText,
  type RankedWords,
} from "@bibliothecadao/types";
import { DEEP_WORDS, SITE_OATH } from "@/ui/design-system/kit/words";
import { relicName, relicRankedName } from "@/ui/features/frontier/relics/relic-catalog";
import { describe, expect, it } from "vitest";

import { plateSize } from "./map-plate-layout";
import type { ArmyPlate, PlateTroops, StructurePlate } from "./map-plate-model";
import { plateRows, type PlateSegment } from "./map-plate-rows";

/** A plate's rows as a player reads them: a troop stack as its tier and count, a divider as "|". */
const read = (plate: ArmyPlate | StructurePlate) => plateRows(plate).map((row) => row.map(say).join(" "));

const say = (segment: PlateSegment): string => {
  switch (segment.kind) {
    case "troops":
      return `T${segment.troops.tier} ${segment.troops.count.toLocaleString("en-US")}`;
    case "stamina":
      return `${segment.current}/${segment.max}`;
    case "next":
      return "›";
    case "divider":
      return "|";
    case "ranked":
      return rankedText(segment.words);
    default:
      return segment.text;
  }
};

const army: ArmyPlate = {
  kind: "army",
  relation: "own",
  owner: "djizus",
  homeName: "Sangsang",
  troops: { type: "paladin", tier: 3, count: 300 },
  stamina: { current: 84, max: 150, perExplore: 20 },
};

const slots: PlateTroops[] = [
  { type: "crossbowman", tier: 1, count: 516 },
  { type: "knight", tier: 2, count: 301 },
  { type: "paladin", tier: 3, count: 638 },
];

const realm: StructurePlate = {
  kind: "structure",
  relation: "enemy",
  owner: "Moonhand",
  name: "Xeswet",
  named: true,
  guards: slots,
  arrivals: [],
  icon: "realm",
};

const rift: StructurePlate = {
  kind: "structure",
  relation: "neutral",
  owner: "The Vanguard",
  name: "Rift",
  named: false,
  place: "Duskmere",
  reward: "1,200 Essence",
  guards: [{ type: "knight", tier: 2, count: 300 }],
  arrivals: [],
  icon: "rift",
};

const camp: StructurePlate = {
  ...rift,
  name: "Camp",
  place: "Orbroar",
  reward: "640 Labor",
  guards: [{ type: "crossbowman", tier: 1, count: 250 }],
  icon: "camp",
};

describe("what a map plate says opened (three rows at most, never an id; at rest a thing is its token)", () => {
  it("never opens a place's first row on an empty half: an unknown owner leaves the name alone", () => {
    expect(read({ ...realm, owner: "", guards: null })).toEqual(["Xeswet"]);
    expect(read({ ...realm, name: "", guards: null })).toEqual(["Moonhand"]);
    expect(read({ ...realm, owner: DEEP_WORDS.gate, name: aspectName(3), guards: null })).toEqual(["Gate | Havoc"]);
  });

  it("opens an army with its player and home, then its troops, then its exact stamina on its own row", () => {
    expect(read(army)).toEqual(["djizus | Sangsang", "T3 300", "84/150"]);
    expect(read({ ...army, stamina: undefined })).toEqual(["djizus | Sangsang", "T3 300"]);
    expect(plateSize(army).height).toBe(3 * 24 + 6);
    expect(plateSize({ ...army, stamina: undefined }).height).toBe(2 * 24 + 6);
  });

  it("writes a player and their realm the same on the realm's plate and on its army's", () => {
    const home = { ...realm, owner: "clientlane", name: "Stolsli" };
    const out = { ...army, owner: "clientlane", homeName: "Stolsli" };
    expect(read(home)[0]).toBe("clientlane | Stolsli");
    expect(read(out)[0]).toBe("clientlane | Stolsli");
    // A home not known leaves the player alone, never an empty name behind a divider.
    expect(read({ ...out, homeName: "" })[0]).toBe("clientlane");
  });

  it("opens a realm on its guard slots in attack order, and the troops on their way, each time before its troops", () => {
    expect(read(realm)).toEqual(["Moonhand | Xeswet", "T3 638 › T2 301 › T1 516"]);
    const reinforced = { ...realm, arrivals: [{ troops: { type: "paladin", tier: 2, count: 300 }, secondsLeft: 780 }] };
    expect(read(reinforced as StructurePlate)).toEqual([
      "Moonhand | Xeswet",
      "T3 638 › T2 301 › T1 516",
      "Arriving 13m T2 300",
    ]);
  });

  it("carries each guard slot's stamina to its stack (owner, 2026-10-19 13:00Z: 'army stamina on structure hover')", () => {
    const rested = { ...slots[0], stamina: { current: 84, max: 120, perExplore: 20 } };
    const tired = { ...slots[2], stamina: { current: 12, max: 120, perExplore: 20 } };
    const troops = plateRows({ ...realm, guards: [rested, tired] })
      .flat()
      .flatMap((segment) => (segment.kind === "troops" ? [segment.troops.stamina ?? null] : []));
    // In attack order: the paladins (slot 2) first.
    expect(troops).toEqual([
      { current: 12, max: 120, perExplore: 20 },
      { current: 84, max: 120, perExplore: 20 },
    ]);
  });

  it("shows a ranked reward as its gem, without a guard or leading divider", () => {
    const ranked: RankedWords = [{ rank: 3 }, " +1"];
    const shrine = { ...rift, owner: "", place: undefined, name: "Shrine", guards: null, reward: ranked };
    expect(read(shrine)).toEqual(["Shrine", "III +1"]);
    expect(plateRows(shrine).at(-1)).toEqual([{ kind: "ranked", words: [{ rank: 3 }, " +1"] }]);
  });

  it("says a site whose place is its kind once, its guard beside what it pays, with no beast name", () => {
    const site = deepSites.find(({ key }) => key === "altar")!.name;
    const deep = {
      ...rift,
      owner: "",
      beast: undefined,
      place: site,
      name: site,
      guards: [{ type: "crossbowman", tier: null, count: 5_000 }] as PlateTroops[],
      reward: DEEP_WORDS.altarPlate,
    };
    expect(plateRows(deep)).toEqual([
      [{ kind: "title", text: site }],
      [{ kind: "troops", troops: deep.guards[0] }, { kind: "divider" }, { kind: "label", text: DEEP_WORDS.altarPlate }],
    ]);
  });

  it("says Undefended in words where nothing guards it", () => {
    expect(read({ ...realm, guards: [] })).toEqual(["Moonhand | Xeswet", "Undefended"]);
  });

  it("gives a realm no guard row in a game with no guard slots (Frontier), and keeps a guarded site's guard", () => {
    const frontierRealm = { ...realm, relation: "own", owner: "djizus", name: "Niziz", guards: null } as const;
    expect(read(frontierRealm)).toEqual(["djizus | Niziz"]);
    expect(plateSize(frontierRealm).height).toBe(24 + 6);
    expect(read({ ...rift, guards: null, reward: undefined })).toEqual(["The Vanguard", "Duskmere Rift"]);
  });

  it("opens a rift or a camp on its owner, its lore name and kind, then its guard and what it holds", () => {
    expect(read(rift)).toEqual(["The Vanguard", "Duskmere Rift", "T2 300 | 1,200 Essence"]);
    expect(read(camp)).toEqual(["The Vanguard", "Orbroar Camp", "T1 250 | 640 Labor"]);
  });

  it("keeps every plate within three rows", () => {
    const busy = {
      ...rift,
      arrivals: [{ troops: { type: "knight", tier: 1, count: 100 }, secondsLeft: 60 }],
    } as StructurePlate;
    for (const plate of [army, realm, rift, camp, busy, { ...realm, arrivals: busy.arrivals }])
      expect(plateRows(plate).length).toBeLessThanOrEqual(3);
  });

  it("standardizes guarded Ruin and Wraith plates as guard beside reward within three rows", () => {
    const relic = { kind: "Antidote", rank: 2 } as const;
    const ruinRelic: StructurePlate = {
      ...rift,
      name: "Ruin",
      place: "Wyrmreach",
      beast: "Minotaur",
      guards: [{ type: "knight", tier: null, count: 9_050, beast: "minotaur" }],
      reward: relicRankedName(relic),
    };
    const ruinCache: StructurePlate = {
      ...ruinRelic,
      reward: formatCount(120, FRAGMENT, FRAGMENTS),
    };
    const wraith: StructurePlate = {
      ...rift,
      name: "Wraith",
      place: "Misthold",
      beast: "Kitsune",
      guards: [{ type: "crossbowman", tier: null, count: 5_930, beast: "kitsune" }],
      reward: SITE_OATH.label,
    };
    expect(read(ruinRelic)).toEqual(["Wyrmreach Ruin", "Minotaur", `Tnull 9,050 | ${relicName(relic)} II`]);
    expect(read(ruinCache)).toEqual([
      "Wyrmreach Ruin",
      "Minotaur",
      `Tnull 9,050 | ${formatCount(120, FRAGMENT, FRAGMENTS)}`,
    ]);
    expect(read(wraith)).toEqual(["Misthold Wraith", "Kitsune", `Tnull 5,930 | ${SITE_OATH.label}`]);
    for (const plate of [ruinRelic, ruinCache, wraith]) {
      expect(plateRows(plate)).toHaveLength(3);
      expect(plateSize(plate).height).toBe(3 * 24 + 6);
    }
  });
});

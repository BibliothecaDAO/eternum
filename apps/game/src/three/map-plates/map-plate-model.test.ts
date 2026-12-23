import { plateRows } from "./map-plate-rows";
import { aspectName, ordersOfAspect, StructureType, siteName } from "@bibliothecadao/types";
import { frontierBeast } from "@/three/structures/frontier-beast";
import { describe, expect, it } from "vitest";

import { HUD_SHEET, SEAT_COLOURS, seatSide } from "@/tokens";
import { homeIcon } from "@/ui/design-system/home-icons";
import { words } from "@/ui/design-system/kit/words";
import { relicRankedName } from "@/ui/features/frontier/relics/relic-catalog";

import { attackOrder, buildArmyPlate, buildStructurePlate, guardsToTell } from "./map-plate-model";

const structure = (fields: Partial<Parameters<typeof buildStructurePlate>[0]> = {}) => ({
  frontier: false,
  entityId: 29,
  structureName: "Epakehamamut",
  structureType: StructureType.Realm,
  level: 0,
  hasWonder: false,
  mineKind: undefined,
  isMine: false,
  isAlly: false,
  owner: { address: 7n, ownerName: "Tamsin", guildName: "" },
  guardArmies: [],
  ...fields,
});

describe("a map plate's facts", () => {
  it("names a realm by its own name, with its owner and its guards in slot order", () => {
    const plate = buildStructurePlate(
      structure({
        guardArmies: [
          { slot: 2, category: "Paladin", tier: 3, count: 638 },
          { slot: 0, category: "Archer", tier: 1, count: 516 },
          { slot: 1, category: "Knight", tier: 2, count: 0 },
        ],
      }),
    );
    expect(plate).toMatchObject({
      name: "Epakehamamut",
      named: true,
      place: undefined,
      owner: "Tamsin",
    });
    expect(plate.guards).toEqual([
      { type: "archer", tier: 1, count: 516 },
      { type: "paladin", tier: 3, count: 638 },
    ]);
  });

  it("keeps a structure with no guard to tell (a game with no guard slots) apart from one that stands undefended", () => {
    expect(buildStructurePlate(structure({ guardArmies: undefined })).guards).toBeNull();
    expect(buildStructurePlate(structure({ guardArmies: [] })).guards).toEqual([]);
    const slot = { slot: 0, category: "Knight", tier: 2, count: 300 };
    expect(guardsToTell([], false)).toBeUndefined();
    expect(guardsToTell([], true)).toEqual([]);
    expect(guardsToTell([slot], false)).toEqual([slot]);
  });

  it("names a nameless thing by its lore name and kind, never its id, nobody's as the Vanguard's, with its reward", () => {
    const camp = buildStructurePlate(
      structure({
        entityId: 129,
        structureName: siteName(129),
        structureType: StructureType.Camp,
        owner: { address: 0n, ownerName: "", guildName: "" },
      }),
      0,
      { amount: 640, unit: "Labor" },
    );
    expect(camp).toMatchObject({
      name: "Camp",
      named: false,
      place: siteName(129),
      owner: "The Vanguard",
      reward: "640 Labor",
    });
    const rift = buildStructurePlate(
      structure({ structureName: siteName(29), structureType: StructureType.Mine, mineKind: 1 }),
      0,
      { amount: 1200.4, unit: "Essence" },
    );
    expect(rift).toMatchObject({ name: "Rift", named: false, reward: "1,200 Essence" });
  });

  it("lists troops on their way to a structure, soonest first, with the time left", () => {
    const arrival = (count: number, arrivesAt: bigint) => ({
      structureEntityId: 29,
      resourceId: 0,
      troopType: "Paladin",
      troopTier: "T2",
      count,
      arrivesAt,
      day: 0,
      slot: 0n,
    });
    const plate = buildStructurePlate(
      structure({ incomingTroopArrivals: [arrival(300, 1_200n), arrival(150, 1_060n)] as never }),
      1_000,
    );
    expect(plate.arrivals).toEqual([
      { troops: { type: "paladin", tier: 2, count: 150 }, secondsLeft: 60 },
      { troops: { type: "paladin", tier: 2, count: 300 }, secondsLeft: 200 },
    ]);
  });

  it("gives an army its owner, the realm it comes from, its troops and its exact stamina, and no id", () => {
    const plate = buildArmyPlate(
      {
        entityId: 21 * 2 ** 32 + 11,
        isMine: true,
        owner: { address: 1n, ownerName: "djizus", guildName: "" },
        category: "Knight",
        tier: "T1",
        troopCount: 1400,
        currentStamina: 60,
        maxStamina: 120,
        frontier: false,
        aspect: null,
      },
      "Ununtutu",
      20,
    );
    expect(plate).toEqual({
      kind: "army",
      relation: "own",
      owner: "djizus",
      homeName: "Ununtutu",
      troops: { type: "knight", tier: 1, count: 1400 },
      stamina: { current: 60, max: 120, perExplore: 20 },
    });
  });

  it("wears the Aspect its home plays for as its crest, and names it beside its owner", () => {
    const plate = buildArmyPlate(
      {
        entityId: 7,
        isMine: false,
        owner: { address: 2n, ownerName: "Astavn", guildName: "" },
        category: "Knight",
        tier: "T1",
        troopCount: 5228,
        currentStamina: 60,
        maxStamina: 120,
        frontier: true,
        aspect: 3,
      },
      "Niziz",
      20,
    );
    expect(plate.crest).toBe(3);
    expect(plateRows(plate)[0]).toEqual([
      { kind: "owner", text: "Astavn" },
      { kind: "team", text: words.ownerAspect(aspectName(3)) },
      { kind: "divider" },
      { kind: "title", text: "Niziz" },
    ]);
  });

  it("tells a Frontier army and guard by count alone: Frontier has no tiers", () => {
    const army = buildArmyPlate(
      {
        entityId: 11,
        isMine: true,
        owner: { address: 1n, ownerName: "djizus", guildName: "" },
        category: "Paladin",
        tier: "T1",
        troopCount: 505,
        currentStamina: 60,
        maxStamina: 120,
        frontier: true,
        aspect: null,
      },
      "Ununtutu",
      20,
    );
    expect(army.troops).toEqual({ type: "paladin", tier: null, count: 505 });
    const guarded = buildStructurePlate(
      structure({ frontier: true, guardArmies: [{ slot: 0, category: "Knight", tier: 1, count: 300 }] }),
    );
    expect(guarded.guards?.map(({ tier }) => tier)).toEqual([null]);
  });

  it("says when an army or a structure is in battle (on its battle cooldown), so the map keeps it in view", () => {
    const army = {
      frontier: false,
      entityId: 7,
      isMine: false,
      owner: { address: 2n, ownerName: "Tamsin", guildName: "" },
      category: "Knight",
      tier: "T1",
      troopCount: 500,
      currentStamina: 60,
      maxStamina: 120,
      aspect: null,
    } as const;
    expect(buildArmyPlate({ ...army, battleTimerLeft: 42 }, "Niziz", 20).inBattle).toBe(true);
    expect(buildArmyPlate({ ...army, battleTimerLeft: undefined }, "Niziz", 20).inBattle).toBeUndefined();
    expect(buildStructurePlate(structure({ battleTimerLeft: 42 })).inBattle).toBe(true);
    expect(buildStructurePlate(structure({ battleTimerLeft: 0 })).inBattle).toBeUndefined();
  });

  it("lists guard slots as an attacker meets them, highest slot first", () => {
    const slot0 = { type: "archer", tier: 1, count: 516 } as const;
    const slot2 = { type: "paladin", tier: 3, count: 638 } as const;
    expect(attackOrder([slot0, slot2])).toEqual([slot2, slot0]);
  });
});

it("names a Frontier guard by its beast while retaining its combat stack and site lore", () => {
  const plate = buildStructurePlate(
    structure({
      structureType: StructureType.Ruin,
      structureName: siteName(29),
      owner: { address: 0n, ownerName: "", guildName: "" },
      frontierBeast: frontierBeast(0),
      guardArmies: [{ slot: 0, category: "Knight", tier: 1, count: 2800 }],
    }),
  );
  expect(plate.beast).toBe("Wyvern");
  expect(plate.icon).toBe("beast-wyvern");
  expect(plate.place).toBe(siteName(29));
  // Opened: its place and kind above, the species as its title (at rest it is its token, the species' portrait).
  expect(plateRows(plate).slice(0, 2)).toEqual([
    [{ kind: "owner", text: `${siteName(29)} Ruin` }],
    [{ kind: "title", text: "Wyvern" }],
  ]);
  expect(plate.guards).toEqual([{ type: "knight", tier: 1, count: 2800, beast: "wyvern" }]);
});

it("carries ranked relic and Oath labels on guarded site plates without a numeric holding", () => {
  const ranked = relicRankedName({ kind: "Antidote", rank: 2 });
  const ruin = buildStructurePlate(
    structure({
      frontier: true,
      structureName: siteName(29),
      structureType: StructureType.Ruin,
      frontierBeast: frontierBeast(0),
      guardArmies: [{ slot: 0, category: "Knight", tier: 1, count: 9_050 }],
      owner: { address: 0n, ownerName: "", guildName: "" },
    }),
    0,
    { label: ranked },
  );
  expect(ruin.reward).toEqual(ranked);
  expect(ruin.holding).toBeUndefined();
  expect(plateRows(ruin)).toEqual([
    [{ kind: "owner", text: `${siteName(29)} Ruin` }],
    [{ kind: "title", text: ruin.beast }],
    [
      { kind: "troops", troops: { type: "knight", tier: null, count: 9_050, beast: ruin.guards![0]!.beast } },
      { kind: "divider" },
      { kind: "ranked", words: ranked },
    ],
  ]);

  const wraith = buildStructurePlate(
    structure({
      frontier: true,
      structureName: siteName(31),
      structureType: StructureType.Beasts,
      frontierBeast: frontierBeast(1),
      guardArmies: [{ slot: 0, category: "Archer", tier: 1, count: 5_930 }],
      owner: { address: 0n, ownerName: "", guildName: "" },
    }),
    0,
    { label: words.siteOath.label },
  );
  expect(wraith.reward).toBe(words.siteOath.label);
  expect(wraith.holding).toBeUndefined();
  expect(plateRows(wraith).at(-1)).toEqual([
    { kind: "troops", troops: { type: "archer", tier: null, count: 5_930, beast: wraith.guards![0]!.beast } },
    { kind: "divider" },
    { kind: "label", text: words.siteOath.label },
  ]);
});

describe("a watched plate (side-colours-4: a watching viewer sees each player's seat)", () => {
  it("carries the player's seat colour and initial, nobody's grey with none, and nothing while the viewer plays", () => {
    const seat = seatSide(3);
    expect(buildStructurePlate({ ...structure(), watched: seat }).watched).toEqual({
      seat: 3,
      colour: SEAT_COLOURS[3],
      mark: { letter: "T", ink: (seat as { ink: "dark" | "light" }).ink },
    });
    const nobody = structure({ owner: { address: 0n, ownerName: "", guildName: "" } });
    expect(buildStructurePlate({ ...nobody, watched: seatSide(null) }).watched).toEqual({
      seat: null,
      colour: HUD_SHEET.neutral,
      mark: null,
    });
    expect(buildStructurePlate({ ...structure(), watched: null }).watched).toBeUndefined();
    expect(buildStructurePlate(structure()).watched).toBeUndefined();
  });

  it("resolves aspect wonder icons identically across modes and falls back to base when unaligned", () => {
    const order = ordersOfAspect(1)[0]!.orderId;
    expect(buildStructurePlate(structure({ frontier: true, hasWonder: true, realmOrder: order })).icon).toBe(
      homeIcon("wonder-prowess", 0),
    );
    expect(buildStructurePlate(structure({ frontier: false, hasWonder: true, realmOrder: order })).icon).toBe(
      homeIcon("wonder-prowess", 0),
    );
    expect(
      buildStructurePlate(structure({ frontier: true, hasWonder: true, realmOrder: 0, realmAspect: 3 })).icon,
    ).toBe(homeIcon("wonder-havoc", 0));
    expect(buildStructurePlate(structure({ frontier: true, hasWonder: true, realmOrder: 0 })).icon).toBe(
      homeIcon("realm", 0),
    );
  });
});

describe("the tier of the owner's eternal Glory on an opened plate", () => {
  it("goes with the player's name alone, never their Aspect or their Realm", () => {
    const plate = buildStructurePlate(structure({ frontier: true, gloryTier: "gold" }));
    expect(plateRows(plate)[0]).toEqual([
      { kind: "owner", text: "Tamsin", gloryTier: "gold" },
      { kind: "divider" },
      { kind: "title", text: "Epakehamamut" },
    ]);
  });

  it("never goes with a beast's title", () => {
    const plate = buildStructurePlate(
      structure({
        structureType: StructureType.Ruin,
        structureName: siteName(29),
        frontierBeast: frontierBeast(0),
        gloryTier: "legend",
      }),
    );
    expect(plateRows(plate)[0]).toEqual([{ kind: "owner", text: `${siteName(29)} Ruin` }]);
  });
});

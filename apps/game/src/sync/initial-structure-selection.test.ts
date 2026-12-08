import { expect, it, vi } from "vitest";
import { nonEmpty } from "@/testing/non-empty";

vi.mock("@bibliothecadao/types", () => ({
  StructureType: {
    Realm: 1,
    Village: 2,
    Bank: 3,
    Mine: 4,
  },
}));

const StructureType = {
  Realm: 1,
  Village: 2,
  Bank: 3,
  Mine: 4,
} as const;

const { resolveInitialStructureSelection } = await import("./initial-structure-selection");

interface SyncedStructureRecord {
  entity_id: number;
  coord_x: number;
  coord_y: number;
  category?: number | string | null;
}

interface InitialStructureSelectionInput {
  ownedStructures: SyncedStructureRecord[];
  globalStructures: SyncedStructureRecord[];
}

const structure = (
  entity_id: number,
  coord_x: number,
  coord_y: number,
  category: number | string = StructureType.Village,
): SyncedStructureRecord => ({
  entity_id,
  coord_x,
  coord_y,
  category,
});

const resolve = (input: Partial<InitialStructureSelectionInput>) =>
  resolveInitialStructureSelection({
    ownedStructures: input.ownedStructures ?? [],
    globalStructures: input.globalStructures ?? [],
  });

it("resolveInitialStructureSelection holds to each of its rules", () => {
  const cases: [string, Parameters<typeof resolve>, unknown][] = [
    [
      "prefers owned realm structure when available and does not spectate",
      [
        {
          ownedStructures: [structure(10, 1, 1, StructureType.Village), structure(22, 9, 9, StructureType.Realm)],
          globalStructures: [structure(99, 5, 5)],
        },
      ],
      {
        selectedStructure: { entity_id: 22, coord_x: 9, coord_y: 9 },
        spectator: false,
      },
    ],
    [
      "falls back to first owned structure when no owned realm exists",
      [
        {
          ownedStructures: [structure(33, 3, 4, StructureType.Village), structure(44, 8, 8, StructureType.Bank)],
          globalStructures: [structure(99, 5, 5)],
        },
      ],
      {
        selectedStructure: { entity_id: 33, coord_x: 3, coord_y: 4 },
        spectator: false,
      },
    ],
    [
      "opens a spectator on the first realm, not on an earlier non-realm structure",
      [
        {
          ownedStructures: [],
          globalStructures: [structure(1, 50, 50, StructureType.Mine), structure(77, 12, 18, StructureType.Realm)],
        },
      ],
      {
        selectedStructure: { entity_id: 77, coord_x: 12, coord_y: 18 },
        spectator: true,
      },
    ],
    [
      "falls back to the first global structure in spectator mode when the game has no realm",
      [
        {
          ownedStructures: [],
          globalStructures: [structure(77, 12, 18, StructureType.Mine)],
        },
      ],
      {
        selectedStructure: { entity_id: 77, coord_x: 12, coord_y: 18 },
        spectator: true,
      },
    ],
    [
      "returns no selection in spectator mode when neither owned nor global structures are available",
      [
        {
          ownedStructures: [],
          globalStructures: [],
        },
      ],
      {
        selectedStructure: null,
        spectator: true,
      },
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(resolve(...input), rule).toEqual(expected);
  }
});

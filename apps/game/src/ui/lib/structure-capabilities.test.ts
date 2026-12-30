import { describe, expect, it } from "vitest";
import { StructureType } from "@bibliothecadao/types";
import {
  categoryCan,
  isVillageLikeStructureCategory,
  resolveStructureUiCapabilities,
  type StructureCapabilityTarget,
} from "./structure-capabilities";

const createStructure = ({
  category,
  entityId,
  guardArmySlots = 0,
  villageRealm,
  realmId,
}: {
  category: StructureType;
  entityId: number;
  guardArmySlots?: number;
  villageRealm?: number;
  realmId?: number;
}): StructureCapabilityTarget => ({
  category,
  owner: 1n,
  entity_id: entityId,
  base: {
    category,
    troop_max_guard_count: guardArmySlots,
  },
  metadata: {
    ...(villageRealm ? { village_realm: villageRealm } : {}),
    ...(realmId ? { realm_id: realmId } : {}),
  },
});

describe("resolveStructureUiCapabilities", () => {
  it("treats camps as construction, production and transfer structures that raise no field army", () => {
    const capabilities = resolveStructureUiCapabilities(
      createStructure({
        category: StructureType.Camp,
        entityId: 7,
        guardArmySlots: 1,
      }),
    );

    expect(capabilities.canCreateFieldArmy).toBe(false);
    expect(capabilities.canManageGuardArmy).toBe(true);
    expect(capabilities.canOpenConstruction).toBe(true);
    expect(capabilities.canOpenTransferInventory).toBe(true);
    expect(capabilities.hasPopulationDetails).toBe(true);
    expect(capabilities.isVillageLike).toBe(true);
  });

  it("lets a realm alone raise a field army", () => {
    const raises = Object.values(StructureType)
      .filter((category): category is StructureType => typeof category === "number")
      .filter(
        (category) => resolveStructureUiCapabilities(createStructure({ category, entityId: 7 })).canCreateFieldArmy,
      );
    expect(raises).toEqual([StructureType.Realm]);
  });

  it("keeps fragment mines and hyperstructures defense-only", () => {
    const fragmentMine = resolveStructureUiCapabilities(
      createStructure({
        category: StructureType.Mine,
        entityId: 9,
        guardArmySlots: 1,
      }),
    );
    const hyperstructure = resolveStructureUiCapabilities(
      createStructure({
        category: StructureType.Hyperstructure,
        entityId: 11,
        guardArmySlots: 4,
      }),
    );

    expect(fragmentMine.canCreateFieldArmy).toBe(false);
    expect(fragmentMine.canManageGuardArmy).toBe(true);
    expect(fragmentMine.canOpenTransferInventory).toBe(true);
    expect(fragmentMine.canOpenConstruction).toBe(false);

    expect(hyperstructure.canCreateFieldArmy).toBe(false);
    expect(hyperstructure.canManageGuardArmy).toBe(true);
    expect(hyperstructure.guardArmySlots).toBe(4);
    expect(hyperstructure.canOpenTransferInventory).toBe(true);
  });
});

describe("structure categories", () => {
  it("treats camps as village-like structures in Blitz UI grouping", () => {
    expect(isVillageLikeStructureCategory(StructureType.Camp)).toBe(true);
    expect(isVillageLikeStructureCategory(StructureType.Village)).toBe(true);
    expect(isVillageLikeStructureCategory(StructureType.Mine)).toBe(false);
  });

  it("lists in the Build window every structure the contract lets build, camps with realms and villages (one table)", () => {
    // construction.cairo's building command and production_domain.cairo take a realm, a village or a camp.
    const categories = Object.values(StructureType).filter((category) => typeof category === "number");
    expect(categories.filter((category) => categoryCan(category, "builds")).sort()).toEqual(
      [StructureType.Realm, StructureType.Village, StructureType.Camp].sort(),
    );
    expect(categoryCan(BigInt(StructureType.Village), "builds")).toBe(true);
    expect(categoryCan(undefined, "builds")).toBe(false);
    expect(categoryCan(99, "builds")).toBe(false);
  });
});

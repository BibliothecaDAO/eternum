interface ReconcileClipTroopArmyRepresentationsInput {
  activeEntityIds: Set<number>;
  readyEntityIds: ReadonlySet<number>;
  setLegacyModelVisible(entityId: number, visible: boolean): void;
}

export function reconcileClipTroopArmyRepresentations(input: ReconcileClipTroopArmyRepresentationsInput): void {
  input.activeEntityIds.forEach((entityId) => {
    if (input.readyEntityIds.has(entityId)) return;
    input.setLegacyModelVisible(entityId, true);
    input.activeEntityIds.delete(entityId);
  });

  input.readyEntityIds.forEach((entityId) => {
    if (input.activeEntityIds.has(entityId)) return;
    input.setLegacyModelVisible(entityId, false);
    input.activeEntityIds.add(entityId);
  });
}

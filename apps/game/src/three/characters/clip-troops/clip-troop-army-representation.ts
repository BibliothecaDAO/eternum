export const CLIP_TROOP_ATTACHMENT_SLOTS: ReadonlySet<string> = new Set(["back", "offhand", "weapon"]);

interface ReconcileClipTroopArmyRepresentationsInput {
  activeEntityIds: Set<number>;
  readyEntityIds: ReadonlySet<number>;
  setLegacyAttachmentsVisible(entityId: number, visible: boolean): void;
  setLegacyModelVisible(entityId: number, visible: boolean): void;
}

export function reconcileClipTroopArmyRepresentations(input: ReconcileClipTroopArmyRepresentationsInput): void {
  input.activeEntityIds.forEach((entityId) => {
    if (input.readyEntityIds.has(entityId)) return;
    setLegacyRepresentationVisible(input, entityId, true);
    input.activeEntityIds.delete(entityId);
  });

  input.readyEntityIds.forEach((entityId) => {
    if (input.activeEntityIds.has(entityId)) return;
    setLegacyRepresentationVisible(input, entityId, false);
    input.activeEntityIds.add(entityId);
  });
}

function setLegacyRepresentationVisible(
  input: ReconcileClipTroopArmyRepresentationsInput,
  entityId: number,
  visible: boolean,
): void {
  input.setLegacyModelVisible(entityId, visible);
  input.setLegacyAttachmentsVisible(entityId, visible);
}

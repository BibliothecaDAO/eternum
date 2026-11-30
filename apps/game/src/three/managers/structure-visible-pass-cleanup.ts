interface CleanupVisibleStructurePassInput<TEntityId extends string | number | bigint> {
  visibleStructureIds: Set<TEntityId>;
  removeStructureCompactLabel: (entityId: TEntityId) => void;
  previousVisibleIds: Set<TEntityId>;
}

export function cleanupVisibleStructurePass<TEntityId extends string | number | bigint>(
  input: CleanupVisibleStructurePassInput<TEntityId>,
): Set<TEntityId> {
  for (const entityId of input.previousVisibleIds) {
    if (input.visibleStructureIds.has(entityId)) {
      continue;
    }

    input.removeStructureCompactLabel(entityId);
  }

  return input.visibleStructureIds;
}

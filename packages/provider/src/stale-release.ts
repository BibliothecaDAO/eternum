export const isStaleReleaseRevert = (revertReason: string | undefined): boolean =>
  revertReason?.includes("stale release") === true;

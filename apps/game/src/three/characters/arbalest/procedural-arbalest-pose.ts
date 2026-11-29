export interface ProceduralArbalestUpperBodyPose {
  actionWeight: number;
  kind: "arbalest";
  lift: number;
  swayRadians: number;
}

export function resolveProceduralArbalestCarryPose(
  elapsedSeconds: number,
  seed: number,
): ProceduralArbalestUpperBodyPose {
  const phase = elapsedSeconds * 1.35 + (seed % 997) * 0.013;
  return {
    actionWeight: 1,
    kind: "arbalest",
    lift: Math.sin(phase * 0.73 + 1.2) * 0.008,
    swayRadians: Math.sin(phase) * 0.018,
  };
}

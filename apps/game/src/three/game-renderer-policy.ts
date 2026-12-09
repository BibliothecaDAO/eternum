type LabelRenderView = "close" | "medium" | "far" | undefined;

interface LabelRenderDecisionInput {
  now: number;
  lastLabelRenderTime: number;
  labelsDirty: boolean;
  lastLabelsActive: boolean;
  labelsActive: boolean;
  intervalMs: number;
}

interface LabelRenderDecision {
  shouldRender: boolean;
  nextLabelsDirty: boolean;
  nextLastLabelsActive: boolean;
  nextLastLabelRenderTime: number;
}

export function resolveLabelRenderIntervalMs(view: LabelRenderView, isMobileDevice: boolean): number {
  const baseInterval = (() => {
    switch (view) {
      case "close":
        return 16;
      case "medium":
        return 33;
      case "far":
        return 100;
      default:
        return 33;
    }
  })();

  if (!isMobileDevice) {
    return baseInterval;
  }

  return Math.round(baseInterval * 1.5);
}

export function resolveLabelRenderDecision(input: LabelRenderDecisionInput): LabelRenderDecision {
  const labelsActiveChanged = input.labelsActive !== input.lastLabelsActive;
  const nextLabelsDirty = input.labelsDirty || labelsActiveChanged;
  const shouldRenderOnInterval = input.labelsActive && input.now - input.lastLabelRenderTime >= input.intervalMs;

  if (nextLabelsDirty || shouldRenderOnInterval) {
    return {
      shouldRender: true,
      nextLabelsDirty: false,
      nextLastLabelsActive: input.labelsActive,
      nextLastLabelRenderTime: input.now,
    };
  }

  return {
    shouldRender: false,
    nextLabelsDirty: nextLabelsDirty,
    nextLastLabelsActive: input.labelsActive,
    nextLastLabelRenderTime: input.lastLabelRenderTime,
  };
}

import type { PartSamples } from "./gallery";

const FACES = ["switch", "check"] as const;

export const switchSamples: PartSamples = ({ kit, hold }) =>
  FACES.flatMap((face) => {
    const [on, change] = hold<boolean>(`switch ${face}`, true);
    return [
      kit.switch({ label: `Press this ${face}`, face, on, change }),
      kit.switch({ label: `The other way, ${face}`, face, on: !on, change: () => change(!on) }),
      ...[false, true].map((still) =>
        kit.switch({ label: `Out of reach, ${face}`, face, on: still, change, disabled: true }),
      ),
    ];
  });

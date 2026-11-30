import type { BeastMotionAction } from "@/three/structures/beast-motion";

/** The actions a rigged beast's clips are grouped under, in the order the lab shows them. */
export const CLIP_ACTIONS: readonly BeastMotionAction[] = ["idle", "attack", "hit", "death"];

/** The clips of one beast, by action, and those that fit no action. */
export interface ClipGroups {
  readonly byAction: Readonly<Record<BeastMotionAction, readonly string[]>>;
  readonly other: readonly string[];
}

/** What a beast plays for a chosen action and variant. */
export interface ClipChoice {
  readonly clip: string | null;
  /** True when the beast lacks the chosen variant and plays the action's base clip instead. */
  readonly fallback: boolean;
}

const VARIANT_PATTERN = /^(idle|attack|hit|death)(?:_(.+))?$/;

/** The action a clip is a variant of: `attack_2` and `attack_jump` are attacks, `roar` is none. */
export function actionOfClip(clip: string): BeastMotionAction | null {
  const match = VARIANT_PATTERN.exec(clip);
  return match ? (match[1] as BeastMotionAction) : null;
}

/** Base clip first, then numbered variants in order, then named ones alphabetically. */
function compareVariants(a: string, b: string): number {
  const rank = (clip: string): [number, number, string] => {
    const suffix = VARIANT_PATTERN.exec(clip)?.[2];
    if (suffix === undefined) return [0, 0, clip];
    const number = Number(suffix);
    return Number.isInteger(number) ? [1, number, clip] : [2, 0, clip];
  };
  const [ra, na, sa] = rank(a);
  const [rb, nb, sb] = rank(b);
  return ra - rb || na - nb || sa.localeCompare(sb);
}

/** Groups clip names by the action they are a variant of; the rest stay in `other`. */
export function groupClipVariants(clips: readonly string[]): ClipGroups {
  const unique = [...new Set(clips)];
  const byAction = Object.fromEntries(
    CLIP_ACTIONS.map((action) => [
      action,
      unique.filter((clip) => actionOfClip(clip) === action).toSorted(compareVariants),
    ]),
  ) as Record<BeastMotionAction, string[]>;
  const other = unique.filter((clip) => actionOfClip(clip) === null).toSorted();
  return { byAction, other };
}

/** Every variant of `action` that at least one beast has, base clip first. */
export function stageVariants(beasts: ReadonlyArray<readonly string[]>, action: BeastMotionAction): string[] {
  const all = beasts.flatMap((clips) => groupClipVariants(clips).byAction[action] ?? []);
  return [...new Set(all)].toSorted(compareVariants);
}

/** Every clip that fits no action, on any beast. */
export function stageOtherClips(beasts: ReadonlyArray<readonly string[]>): string[] {
  return [...new Set(beasts.flatMap((clips) => groupClipVariants(clips).other))].toSorted();
}

/**
 * The clip a beast plays for `action` and `variant` (a clip name, or "" for the action's base clip).
 * A beast without the variant plays the base clip, flagged as a fallback; without the base clip either, idle.
 */
export function resolveClip(clips: readonly string[], action: BeastMotionAction, variant: string): ClipChoice {
  const has = new Set(clips);
  if (variant && has.has(variant)) return { clip: variant, fallback: false };
  const base = has.has(action) ? action : has.has("idle") ? "idle" : null;
  return { clip: base, fallback: variant !== "" && variant !== action };
}

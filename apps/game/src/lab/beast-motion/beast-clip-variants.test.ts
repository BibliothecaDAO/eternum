import { describe, expect, it } from "vitest";
import { actionOfClip, groupClipVariants, resolveClip, stageOtherClips, stageVariants } from "./beast-clip-variants";

const ORC = ["idle", "attack_3", "attack", "death", "attack_2", "hit"];
const GOLEM = ["attack", "death", "idle", "hit"];
const DRAGON = ["idle", "attack", "hit", "death", "roar"];

describe("beast clip variants", () => {
  it("reads the action a clip belongs to", () => {
    expect(actionOfClip("attack")).toBe("attack");
    expect(actionOfClip("attack_2")).toBe("attack");
    expect(actionOfClip("attack_jump")).toBe("attack");
    expect(actionOfClip("roar")).toBeNull();
    expect(actionOfClip("attacker")).toBeNull();
  });

  it("groups a beast's clips by action, base clip first then numbered variants", () => {
    const groups = groupClipVariants(ORC);
    expect(groups.byAction.attack).toEqual(["attack", "attack_2", "attack_3"]);
    expect(groups.byAction.hit).toEqual(["hit"]);
    expect(groups.other).toEqual([]);
  });

  it("keeps clips that fit no action", () => {
    expect(groupClipVariants(DRAGON).other).toEqual(["roar"]);
    expect(stageOtherClips([ORC, DRAGON])).toEqual(["roar"]);
  });

  it("lists every variant any beast of the stage has", () => {
    expect(stageVariants([GOLEM, ORC], "attack")).toEqual(["attack", "attack_2", "attack_3"]);
    expect(stageVariants([GOLEM, DRAGON], "attack")).toEqual(["attack"]);
  });

  it("plays the chosen variant, or the base clip flagged as a fallback", () => {
    expect(resolveClip(ORC, "attack", "attack_2")).toEqual({ clip: "attack_2", fallback: false });
    expect(resolveClip(GOLEM, "attack", "attack_2")).toEqual({ clip: "attack", fallback: true });
    expect(resolveClip(GOLEM, "attack", "")).toEqual({ clip: "attack", fallback: false });
    expect(resolveClip(["idle", "attack"], "hit", "")).toEqual({ clip: "idle", fallback: false });
    expect(resolveClip(DRAGON, "idle", "roar")).toEqual({ clip: "roar", fallback: false });
  });
});

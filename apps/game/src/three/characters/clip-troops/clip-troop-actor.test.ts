import { describe, expect, it, vi } from "vitest";
import { ClipTroopActor, RESTING_CLIP } from "./clip-troop-actor";
import { FAKE_CLIP_SECONDS, fakeClipTroopTemplate } from "./clip-troop-fixtures";

const CLIP_SECONDS = FAKE_CLIP_SECONDS;

function advance(actor: ClipTroopActor, seconds: number): void {
  for (let elapsed = 0; elapsed < seconds; elapsed += 0.1) actor.update(0.1);
}

describe("a clip troop", () => {
  it("makes the renderer forget every part of its clone when it is disposed, its shared template untouched", () => {
    const template = fakeClipTroopTemplate([RESTING_CLIP]);
    const actor = new ClipTroopActor(template);
    const forgotten = new Set<string>();
    const parts: string[] = [];
    actor.object.traverse((part) => {
      parts.push(part.uuid);
      part.addEventListener("dispose" as never, () => forgotten.add(part.uuid));
    });
    let templateForgotten = false;
    template.scene.traverse((part) => part.addEventListener("dispose" as never, () => (templateForgotten = true)));

    actor.dispose();

    expect([...forgotten].sort()).toEqual(parts.sort());
    expect(templateForgotten).toBe(false);
  });

  it("stands at rest at the template's map scale", () => {
    const actor = new ClipTroopActor(fakeClipTroopTemplate([RESTING_CLIP, "walk"]));
    expect(actor.playingClip).toBe(RESTING_CLIP);
    expect(actor.object.scale.x).toBe(0.5);
  });

  it("keeps walking for as long as it is asked", () => {
    const actor = new ClipTroopActor(fakeClipTroopTemplate([RESTING_CLIP, "walk"]));
    actor.play("walk");
    advance(actor, CLIP_SECONDS * 3);
    expect(actor.playingClip).toBe("walk");
  });

  it("plays an attack once, then stands at rest again and says so", () => {
    const onRest = vi.fn();
    const actor = new ClipTroopActor(fakeClipTroopTemplate([RESTING_CLIP, "attack"]), onRest);
    actor.play("attack");
    expect(actor.isResting).toBe(false);
    advance(actor, CLIP_SECONDS * 1.5);
    expect(actor.isResting).toBe(true);
    expect(onRest).toHaveBeenCalledTimes(1);
  });

  it("does not get up from its death", () => {
    const onRest = vi.fn();
    const actor = new ClipTroopActor(fakeClipTroopTemplate([RESTING_CLIP, "death"]), onRest);
    actor.play("death");
    advance(actor, CLIP_SECONDS * 3);
    expect(actor.playingClip).toBe("death");
    expect(onRest).not.toHaveBeenCalled();
  });

  it("stays at rest when its file lacks the clip asked for", () => {
    const actor = new ClipTroopActor(fakeClipTroopTemplate([RESTING_CLIP]));
    actor.play("block");
    expect(actor.isResting).toBe(true);
  });

  it("wears the hood by default and one head piece at a time when its file carries a choice", () => {
    const actor = new ClipTroopActor(fakeClipTroopTemplate([RESTING_CLIP], ["Helmet", "hood"]));
    const shown = () => actor.object.children.filter((child) => child.visible).map((child) => child.name);
    expect(shown()).toEqual(["body", "hood"]);
    actor.wear("helmet");
    expect(shown()).toEqual(["body", "Helmet"]);
  });

  it("keeps the only head piece its file carries", () => {
    const actor = new ClipTroopActor(fakeClipTroopTemplate([RESTING_CLIP], ["hood"]));
    actor.wear("helmet");
    expect(actor.object.getObjectByName("hood")!.visible).toBe(true);
  });

  it("does not move a copy when another copy of the same template plays", () => {
    const shared = fakeClipTroopTemplate([RESTING_CLIP, "walk"]);
    const walker = new ClipTroopActor(shared);
    const stander = new ClipTroopActor(shared);
    walker.play("walk");
    advance(walker, 0.5);
    expect(walker.object.getObjectByName("body")!.position.x).toBeCloseTo(2);
    expect(stander.object.getObjectByName("body")!.position.x).toBe(0);
  });
});

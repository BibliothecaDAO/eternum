import { AmbientLight, Mesh, PerspectiveCamera, Scene } from "three";
import { expect, it } from "vitest";
import { mistPicture } from "../ui/ui-mist-picture";
import { clearingView } from "./clearing";

it("keeps a late Castle upgrade out of the Clearing and shows it when the player leaves", () => {
  const scene = new Scene();
  const camera = new PerspectiveCamera(50, 1, 0.1, 100);
  const sun = new AmbientLight();
  const before = new Mesh();
  const after = new Mesh();
  scene.add(sun, before);
  const visit = clearingView(
    scene,
    [{ id: 1n, kind: 1, looks: 0n, freed: true, family: "test" }],
    false,
    mistPicture().image,
    () => {},
  );
  const visible = () => scene.children.filter((o) => o.visible && camera.layers.test(o.layers));
  visit.view(camera);
  expect(visible()).toContain(sun);
  expect(visible()).not.toContain(before);
  expect(visible().length).toBeGreaterThan(1);
  scene.remove(before);
  scene.add(after);
  expect(visible()).not.toContain(after);
  visit.dispose();
  expect(visible()).toEqual([sun, after]);
  expect(sun.layers.mask).toBe(camera.layers.mask);
});

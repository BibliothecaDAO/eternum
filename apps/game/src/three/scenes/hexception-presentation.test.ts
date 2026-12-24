// @vitest-environment jsdom
import { BoxGeometry, Mesh, MeshStandardMaterial, Scene } from "three";
import { expect, it, vi } from "vitest";

const { default: HexceptionScene } = await import("./hexception");

const casterOfItsOwnKind = () =>
  Object.assign(new Mesh(new BoxGeometry(), new MeshStandardMaterial({ alphaTest: 0.5 })), { castShadow: true });

/** A realm view entering a realm whose grid builds when the test says so. */
const enteringRealm = (...buildings: Mesh[]) => {
  let finishGrid: () => void = () => {};
  const scene = Object.assign(Object.create(HexceptionScene.prototype), {
    activeRealmGeneration: 1,
    gridBuilds: { whenBuilt: () => new Promise<void>((resolve) => (finishGrid = resolve)) },
    scene: new Scene().add(...buildings),
    mainDirectionalLight: { shadow: { needsUpdate: false } },
  });
  scene.prepareLocalPresentation();
  let presentable = false;
  void scene.whenPresentable().then(() => (presentable = true));
  return {
    scene,
    finishGrid: () => finishGrid(),
    gridBuilt: () => vi.waitFor(() => expect(scene.isReadyToRender()).toBe(true)),
    presented: () => vi.waitFor(() => expect(presentable).toBe(true)),
    isPresentable: () => presentable,
  };
};

it("draws the realm once its grid is built, and is presentable only after that first frame is drawn", async () => {
  const realm = enteringRealm();
  expect(realm.scene.isReadyToRender()).toBe(false);

  realm.finishGrid();
  await realm.gridBuilt();
  // The first frame may be drawn behind the held map frame; until it is, the reveal waits.
  expect(realm.isPresentable()).toBe(false);

  realm.scene.onFrameRendered();
  await realm.presented();
});

it("draws one more kind of shadow in each frame before the realm shows", async () => {
  const buildings = [casterOfItsOwnKind(), casterOfItsOwnKind()];
  const realm = enteringRealm(...buildings);
  const shown = () => buildings.filter(({ layers }) => layers.mask !== 0).length;
  realm.finishGrid();
  await realm.gridBuilt();

  for (const kinds of [0, 1, 2]) {
    await vi.waitFor(() => expect(shown()).toBe(kinds));
    expect(realm.isPresentable()).toBe(false);
    realm.scene.onFrameRendered();
  }

  await realm.presented();
});

it("releases whoever waited on a realm another one replaced before its first frame", async () => {
  const realm = enteringRealm();
  realm.finishGrid();
  await realm.gridBuilt();

  realm.scene.prepareLocalPresentation();
  await realm.presented();
});

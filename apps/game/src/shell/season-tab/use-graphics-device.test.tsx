import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";

import { useGraphicsDevice } from "./use-graphics-device";

const started: string[] = [];
let lose: ReturnType<typeof useGraphicsDevice>["replace"];

const Page = () => {
  const { device, replace } = useGraphicsDevice();
  lose = replace;
  useEffect(() => {
    started.push(new URL(device.href).search);
  }, [device]);
  return null;
};

const standPage = (state: DocumentVisibilityState) => {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
  document.dispatchEvent(new Event("visibilitychange"));
};

afterEach(() => {
  started.length = 0;
  standPage("visible");
});

it.each([
  { lost: "webgpu" as const, search: "?rendererMode=webgpu-force-webgl" },
  { lost: "webgl2-fallback" as const, search: "" },
])("starts the page's graphics again after a lost $lost device, once the player is back", async ({ lost, search }) => {
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Page />));
  await act(async () => standPage("hidden"));
  await act(async () => lose(lost));
  expect(started).toEqual([""]);
  await act(async () => standPage("visible"));
  expect(started).toEqual(["", search]);
  await act(async () => root.unmount());
});

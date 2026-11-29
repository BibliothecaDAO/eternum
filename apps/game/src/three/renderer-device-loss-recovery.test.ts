import { afterEach, describe, expect, it, vi } from "vitest";

import { pageNavigation } from "@/utils/page-navigation";

import { rebootAfterDeviceLoss } from "./renderer-device-loss-recovery";

const GAME = "https://play.realms.party/g/0x1/1/map?col=10&row=20";

/** A tab as the recovery sees it: whether it is in view, and where it is sent. */
const tab = (visibilityState: DocumentVisibilityState) => {
  const document = Object.assign(new EventTarget(), { visibilityState });
  const location = { href: GAME };
  const show = () => {
    document.visibilityState = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
  };
  return { page: { document, location } as unknown as Pick<Window, "document" | "location">, show };
};

const restarts = () => vi.spyOn(pageNavigation, "restart").mockImplementation(() => {});

describe("rebootAfterDeviceLoss", () => {
  afterEach(() => vi.restoreAllMocks());

  it("boots a phone's tab again on its own route once it is seen, after its WebGL context was lost in the background", () => {
    const restart = restarts();
    const phone = tab("hidden");

    rebootAfterDeviceLoss("webgl2-fallback", phone.page);
    expect(restart).not.toHaveBeenCalled();

    phone.show();
    expect(restart.mock.calls).toEqual([[GAME, "gpu-lost"]]);
    phone.show();
    expect(restart).toHaveBeenCalledOnce();
  });

  it("boots a tab in view at once, on WebGL after a lost WebGPU device", () => {
    const restart = restarts();
    const desktop = tab("visible");

    rebootAfterDeviceLoss("webgpu", desktop.page);

    expect(restart.mock.calls).toEqual([[`${GAME}&rendererMode=webgpu-force-webgl`, "gpu-lost"]]);
  });
});

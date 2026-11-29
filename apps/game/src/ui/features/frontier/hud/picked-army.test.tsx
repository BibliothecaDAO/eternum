// @vitest-environment jsdom
// @vitest-environment jsdom
// @vitest-environment jsdom
// @vitest-environment jsdom
// @vitest-environment jsdom
// @vitest-environment jsdom
// @vitest-environment jsdom
// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { PickedArmy } from "./picked-army";

it("opens the selected army's details and keeps its refill beside its troops", () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const onDetails = vi.fn();
  act(() =>
    root.render(
      <PickedArmy
        army={{
          explorerId: 1,
          label: "100 Knights",
          number: 1,
          art: "knight-t1",
          stamina: { current: 60, max: 150, perExplore: 20 },
          secondsToFull: 0,
          ethereal: undefined,
        }}
        refill={<button>Refill</button>}
        onDetails={onDetails}
      />,
    ),
  );
  try {
    expect(host.querySelector(".army-tray__name")?.textContent).toBe("100 Knights");
    expect(host.querySelector(".ui-chip")).toBeNull();
    expect(host.querySelector(".army-tray__stamina b")?.textContent).toBe("60/150");
    expect(host.querySelector(".army-tray__stamina b")?.getAttribute("aria-label")).toBe("Stamina 60/150");
    expect(host.textContent).toContain("Refill");
    expect(host.querySelector(".army-tray__verbs")).not.toBeNull();
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label*="100 Knights"]')!.click());
    expect(onDetails).toHaveBeenCalledOnce();
    expect(host.querySelector('[aria-label="Skill points"]')).toBeNull();
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});

it("omits the verbs wrapper when no refill or spire button is shown", () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <PickedArmy
        army={{
          explorerId: 1,
          label: "100 Knights",
          number: 1,
          art: "knight-t1",
          stamina: { current: 60, max: 150, perExplore: 20 },
          secondsToFull: 0,
          ethereal: undefined,
        }}
        oaths={<div data-oath-slots="5" />}
        refill={undefined}
        onDetails={vi.fn()}
      />,
    ),
  );
  try {
    expect(host.querySelector(".army-tray__foot [data-oath-slots]")).not.toBeNull();
    expect(host.querySelector(".army-tray__verbs")).toBeNull();
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { AudioManager } from "@/audio/core/AudioManager";
import { HudButton } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { OathSockets } from "../army/oath-slots";

it("sounds choosing an oath socket and maps Cancel back to a click outside Frontier", () => {
  const audio = AudioManager.getInstance();
  const play = vi.spyOn(audio, "play");
  const host = document.createElement("div"),
    root = createRoot(host);
  act(() =>
    root.render(
      <>
        <OathSockets slots={1} oaths={[]} />
        <HudButton kind="quiet">{words.cancel}</HudButton>
      </>,
    ),
  );
  const [choose, cancel] = host.querySelectorAll("button");
  const leave = audio.mountFrontier();
  act(() => choose.click());
  expect(choose.getAttribute("aria-expanded")).toBe("true");
  act(() => cancel.click());
  leave();
  act(() => cancel.click());
  expect(play.mock.calls).toEqual([["ui.select"], ["ui.cancel"], ["ui.click"]]);
  act(() => root.unmount());
  play.mockRestore();
});

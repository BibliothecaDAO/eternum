import { nameRuleViolation } from "@realms-world/identity";
import { act, type ReactElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { configManager } from "@bibliothecadao/eternum";
import { message } from "@bibliothecadao/types";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";

import { identityClient } from "@/hooks/context/identity-session";
import { useFramePart } from "@/hooks/use-frame-part";
import { drawLayersAtTheirSize } from "@/testing/interface-surface";
import { drawInterfaceFrame } from "@/testing/drawn-frame";
import { openLauncherPage } from "@/testing/launcher-page";
import { InGame } from "@/testing/in-game";
import { giveTestPageAKeyboard, KeyboardReader } from "@/testing/on-screen-keyboard";
import { signInTestPlayer } from "@/testing/realms-wallet";
import { areApart, stoodAt } from "@/testing/stood-at";
import { setViewportWidth } from "@/shell/frame/test-viewport";
import { matchRailTop } from "@/three/game-ui/frame-places";
import { forwardLayers, gameLayers, launcherLayers } from "@/three/game-ui/game-layers";
import { FigureRoll } from "@/three/ui/figure-roll";
import { typingField } from "@/three/ui/ui-kit";
import { column, stack } from "@/three/ui/ui-node";
import type { FrameGroups } from "@/ui/features/frontier/frame/frame-screen";
import { useFrame, useFrameLook } from "@/ui/features/frontier/frame/use-frame";
import { MatchSheetSlot } from "@/ui/layouts/match-sheet-slot";
import { words } from "@/ui/design-system/kit/words";

import { GAME_FAMILIES } from "../../../../config/source/common/native-preset-modes";
import { gameRegistryRow } from "../../../../packages/core/src/test-support/game-registry";
import { ChatCorner } from "./match-chat/chat-corner";
import { useAtLowerRight } from "./windows/chat-frame";
import { DOCKED_CHAT } from "./windows/chat-size";
import { SettingsWindow } from "./windows/settings-window";
import { smallWindow } from "./windows/small-window";
import { useSmallWindow } from "./windows/window-slot";

type Screen = readonly [width: number, height: number];

const useField = (label: string) => {
  const [value, setValue] = useState("");
  return () => typingField({ label, value, onType: setValue });
};
type Field = ReturnType<typeof useField>;
const withItsFieldAtTheFoot = (label: string, field: Field, width: number, height: number) =>
  stack([field()], { width, height, align: "end", element: { tag: "section", label } });
const chatPanel = (field: Field, width: number, height: number) =>
  withItsFieldAtTheFoot("Chat", field, width, Math.min(460, height));

const Letter = () => {
  const words = useField("Words");
  useSmallWindow(
    smallWindow({ title: "Letter", close: () => {}, body: () => [column([], { height: 2_000 }), words()] }),
  );
  return null;
};

const NO_OTHER_PARTS: FrameGroups = {
  stock: null,
  clock: null,
  visitors: null,
  switch: null,
  places: null,
  watching: null,
  armies: null,
  tray: null,
  power: null,
  visit: null,
  realmCard: null,
  menu: null,
};
const drawFrame = () => ({
  form: "desktop" as const,
  coveredByWeb: false,
  picked: "nothing" as const,
  groups: NO_OTHER_PARTS,
  layers: null,
});
const useFrontierFrame = (sheetOpen: boolean) => {
  const [roll] = useState(() => new FigureRoll(() => true));
  useFrame(useFrameLook("frontier", "desktop"), drawFrame, roll, sheetOpen);
};
const useChatPart = (most?: number) => {
  const message = useField("Message");
  useFramePart("chat", { size: "tall", build: ({ width, height }) => chatPanel(message, width, most ?? height) });
};
const FrontierChat = ({ most }: { most?: number }) => {
  useFrontierFrame(false);
  useChatPart(most);
  return null;
};
const BlitzChat = () => {
  useChatPart();
  return <ChatCorner open />;
};
const blitzGame = () => {
  const store = new NativeFactStore();
  store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp: 350 });
  store.applyFacts([
    { model: "GameRegistry", key: "0x3", value: gameRegistryRow({ family: GAME_FAMILIES.blitz }) },
  ] as never);
  return store;
};
const useLetterSheet = () => {
  const words = useField("Words");
  useFramePart("sheet", {
    size: "tall",
    build: ({ width, height }) => withItsFieldAtTheFoot("Letter", words, width, height),
  });
};
const BlitzSheet = () => {
  const [store] = useState(blitzGame);
  useLetterSheet();
  return (
    <InGame store={store}>
      <MatchSheetSlot />
    </InGame>
  );
};
const BlitzBoth = () => (
  <>
    <BlitzChat />
    <BlitzSheet />
  </>
);
const FrontierSheet = () => {
  useFrontierFrame(true);
  useLetterSheet();
  return null;
};
const FrontierBoth = () => {
  useChatPart();
  return <FrontierSheet />;
};
const HomeChat = () => {
  const message = useField("Message");
  useAtLowerRight((width, height) => chatPanel(message, width, height));
  return null;
};

const sizes = { match: { ...gameLayers.pageSize }, launcher: { ...launcherLayers.pageSize } };
let leaveScreen = async () => {};
afterEach(async () => {
  await leaveScreen();
  gameLayers.resize(sizes.match);
  launcherLayers.resize(sizes.launcher);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const sizeWatchers = new Set<() => void>();
class SizeWatcher {
  constructor(private readonly changed: () => void) {}
  observe() {
    sizeWatchers.add(this.changed);
  }
  unobserve() {}
  disconnect() {
    sizeWatchers.delete(this.changed);
  }
}
beforeEach(() => {
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
  vi.stubGlobal("ResizeObserver", SizeWatcher);
});

const sizeWindow = ([width, height]: Screen) => {
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("innerHeight", height);
  setViewportWidth(width);
  window.dispatchEvent(new Event("resize"));
};
/** How far the rows around an element are scrolled. */
const scrolledBy = (element: HTMLElement | null): number =>
  element
    ? Number(/translateY\((-?[\d.]+)px\)/.exec(element.style.transform)?.[1] ?? 0) + scrolledBy(element.parentElement)
    : 0;

const openOn = async (typedIn: ReactElement, layers: typeof gameLayers, [width, height]: Screen) => {
  const keyboard = giveTestPageAKeyboard(height);
  sizeWindow([width, height]);
  let mount = () => {};
  const OnceSized = () => {
    const [isSized, setSized] = useState(false);
    mount = () => setSized(true);
    return isSized && typedIn;
  };
  const { page, leave } = await openLauncherPage(
    {
      "*": (
        <>
          <KeyboardReader />
          <OnceSized />
        </>
      ),
    },
    { at: "/", width, height, land: false },
  );
  const leaveMatch = gameLayers.standIn(page);
  leaveScreen = async () => {
    leaveScreen = async () => {};
    await leave();
    leaveMatch();
    keyboard.putAway();
  };
  drawLayersAtTheirSize(page);
  await act(async () => {
    gameLayers.resize({ width, height });
    forwardLayers.bring(layers);
    mount();
  });
  const settled = async () => {
    await act(async () => {
      gameLayers.advance(10);
      launcherLayers.advance(10);
    });
    drawInterfaceFrame();
  };
  const named = (label: string) => page.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
  await settled();
  return {
    stands: (label: string) => {
      const { top, foot, left, right } = stoodAt(named(label));
      return { top, foot, left, right };
    },
    footOnScreen: (label: string) => (stoodAt(named(label)).foot + scrolledBy(named(label))) * layers.scale,
    press: async (words: string) => {
      const button = [...page.querySelectorAll("button")].find(({ textContent }) => textContent?.includes(words))!;
      await act(async () => button.click());
      await settled();
    },
    /** What shows of a part through the rows it scrolls in: its place on the screen, and where those rows end. */
    inRows: (part: HTMLElement) => {
      let rows = part.parentElement!;
      while (rows.style.overflow !== "clip") rows = rows.parentElement!;
      const [{ top, foot }, seen, slid] = [stoodAt(part), stoodAt(rows), scrolledBy(part)];
      return { top: top + slid, foot: foot + slid, rowsTop: seen.top, rowsFoot: seen.foot };
    },
    type: async (label: string, draft = "half a word") => {
      const input = named(label) as HTMLInputElement;
      await act(async () => {
        input.focus();
        input.value = draft;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      input.setSelectionRange(2, 6);
      await settled();
    },
    typing: () => {
      const input = document.activeElement as HTMLInputElement;
      return {
        in: input.getAttribute("aria-label"),
        draft: input.value,
        from: input.selectionStart,
        to: input.selectionEnd,
      };
    },
    raise: async (px: number) => {
      await keyboard.raise(px);
      await settled();
    },
    resize: async ([width, height]: Screen) => {
      await act(async () => {
        sizeWindow([width, height]);
        gameLayers.resize({ width, height });
        launcherLayers.resize({ width, height });
      });
      await act(async () => sizeWatchers.forEach((changed) => changed()));
      await keyboard.sizePage(height);
      await settled();
    },
  };
};

const COMPUTERS: Screen[] = [
  [1_024, 768],
  [1_180, 820],
  [1_280, 720],
  [1_440, 900],
  [1_920, 1_080],
];
const WITH_A_KEYBOARD = COMPUTERS.flatMap((size) => [0, 300, 400].map((keyboard) => [...size, keyboard] as const));
const PHONE: Screen = [390, 844];
const PLACES = [
  { name: "a match window", typedIn: <Letter />, layers: gameLayers, part: "Letter", typed: "Words" },
  { name: "a launcher window", typedIn: <Letter />, layers: launcherLayers, part: "Letter", typed: "Words" },
  { name: "a Frontier sheet", typedIn: <FrontierSheet />, layers: gameLayers, part: "Letter", typed: "Words" },
  { name: "a Blitz sheet", typedIn: <BlitzSheet />, layers: gameLayers, part: "Letter", typed: "Words" },
  { name: "Frontier's docked chat", typedIn: <FrontierChat />, layers: gameLayers, part: "Chat", typed: "Message" },
  { name: "Blitz's docked chat", typedIn: <BlitzChat />, layers: gameLayers, part: "Chat", typed: "Message" },
  { name: "the launcher's docked chat", typedIn: <HomeChat />, layers: launcherLayers, part: "Chat", typed: "Message" },
];

describe.each(PLACES)("$name, typed in", ({ typedIn, layers, part, typed }) => {
  const screens = part === "Letter" ? [...COMPUTERS, PHONE] : COMPUTERS;

  it.each(screens.flatMap((size) => [300, 400].map((keyboard) => [...size, keyboard] as const)))(
    "ends above the keyboard on %i x %i under %i px, and stands where it stood once it closes",
    async (width, height, keyboard) => {
      const screen = await openOn(typedIn, layers, [width, height]);
      const atRest = screen.stands(part);
      await screen.type(typed);
      expect(screen.stands(part)).toEqual(atRest);
      await screen.raise(keyboard);
      expect(screen.footOnScreen(part)).toBeLessThanOrEqual(height - keyboard);
      expect(screen.stands(part).foot).toBeGreaterThan(screen.stands(part).top);
      await screen.raise(0);
      expect(screen.stands(part)).toEqual(atRest);
    },
  );

  it.each([
    { from: [1_920, 1_080], to: [1_600, 900] },
    { from: [1_600, 900], to: [1_920, 1_080] },
    { from: [1_440, 900], to: [1_024, 768] },
    { from: [1_180, 820], to: [1_280, 720] },
  ] as { from: Screen; to: Screen }[])(
    "keeps the field, its draft and its selection from $from to $to, in sight and placed as if just opened",
    async ({ from, to }) => {
      const typeOn = async (size: Screen) => {
        const screen = await openOn(typedIn, layers, size);
        await screen.type(typed);
        await screen.raise(300);
        return screen;
      };
      const opened = (await typeOn(to)).stands(part);
      await leaveScreen();
      const resized = await typeOn(from);
      const field = document.activeElement;
      expect(resized.stands(part)).not.toEqual(opened);
      await resized.resize(to);
      expect(document.activeElement).toBe(field);
      expect(resized.typing()).toEqual({ in: typed, draft: "half a word", from: 2, to: 6 });
      expect(resized.stands(part)).toEqual(opened);
      expect(resized.footOnScreen(typed)).toBeLessThanOrEqual(to[1] - 300);
    },
  );
});

it.each(COMPUTERS)("keeps a match window clear of the closed chat on %i x %i", async (width, height) => {
  const both = (
    <>
      <FrontierChat most={DOCKED_CHAT.strip} />
      <Letter />
    </>
  );
  const screen = await openOn(both, gameLayers, [width, height]);
  expect(areApart(screen.stands("Letter"), screen.stands("Chat"))).toBe(true);
});

const ROOM_FOR_BOTH = WITH_A_KEYBOARD.filter(([, height, keyboard]) => height - keyboard > 320);

describe.each([
  { mode: "Blitz", both: <BlitzBoth /> },
  { mode: "Frontier", both: <FrontierBoth /> },
])("$mode's sheet and open chat", ({ both }) => {
  it.each(ROOM_FOR_BOTH)("stand apart on %i x %i under %i px", async (width, height, keyboard) => {
    const screen = await openOn(both, gameLayers, [width, height]);
    await screen.type("Message");
    await screen.raise(keyboard);
    expect(areApart(screen.stands("Letter"), screen.stands("Chat"))).toBe(true);
  });
});

it.each(WITH_A_KEYBOARD)(
  "keeps Blitz's open chat under the match's bar and its field above the keyboard on %i x %i under %i px",
  async (width, height, keyboard) => {
    const screen = await openOn(<BlitzChat />, gameLayers, [width, height]);
    await screen.type("Message");
    await screen.raise(keyboard);
    expect(screen.stands("Chat").top).toBeGreaterThanOrEqual(matchRailTop(width / gameLayers.scale));
    expect(screen.footOnScreen("Message")).toBeLessThanOrEqual(height - keyboard);
  },
);

it.each([
  { size: [1_280, 176], sheet: false, tall: 110 },
  { size: [1_280, 280], sheet: true, tall: 260 },
  { size: [1_440, 900], sheet: false, tall: 440 },
] as { size: Screen; sheet: boolean; tall: number }[])(
  "leaves Blitz's open chat its height on $size with the keyboard closed, a sheet open: $sheet",
  async ({ size, sheet, tall }) => {
    const screen = await openOn(sheet ? <BlitzBoth /> : <BlitzChat />, gameLayers, size);
    const { top, foot } = screen.stands("Chat");
    expect(foot - top).toBe(tall);
  },
);

it.each(
  (
    [
      [1_024, 768, 300],
      [1_024, 768, 400],
      [1_280, 720, 400],
      [390, 844, 336],
    ] as const
  ).flatMap((screen) => [
    { screen, name: "ab", why: "a name too short", line: nameRuleViolation("ab")!, role: null },
    { screen, name: "Borrowed", why: "a save refused", line: message("notice.nameTaken"), role: "alert" },
  ]),
)(
  "shows why a name is refused with its field on $screen, $why",
  async ({ screen: [width, height, keyboard], name, line, role }) => {
    const player = signInTestPlayer();
    vi.spyOn(identityClient, "updateUser").mockRejectedValue(new Error("NAME_TAKEN"));
    const screen = await openOn(<SettingsWindow onClose={() => {}} />, launcherLayers, [width, height]);
    await screen.press(words.settings.nameLine);
    await screen.type(words.signIn.yourName, name);
    await screen.raise(keyboard);
    const field = document.activeElement as HTMLInputElement;
    await act(async () => field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    await screen.raise(keyboard);
    const said = [...document.querySelectorAll<HTMLElement>("[role=dialog] *")].findLast(
      ({ children, textContent }) => children.length === 0 && textContent === line,
    )!;
    const [typed, reason] = [screen.inRows(field), screen.inRows(said)];
    expect(typed.top).toBeGreaterThanOrEqual(typed.rowsTop);
    expect(reason.foot).toBeLessThanOrEqual(reason.rowsFoot);
    expect(reason.rowsFoot * launcherLayers.scale).toBeLessThanOrEqual(height - keyboard);
    expect(said.getAttribute("role")).toBe(role);
    player.leave();
  },
);

it.each([
  { next: "ab", why: "a name too short", said: nameRuleViolation("ab")! },
  { next: "Maelis", why: "a name that may be used", said: null },
])("says nothing of a refused name once $why stands in its place", async ({ next, said }) => {
  const player = signInTestPlayer();
  let refuse = (_cause: Error) => {};
  vi.spyOn(identityClient, "updateUser").mockReturnValue(new Promise((_, reject) => (refuse = reject)));
  const screen = await openOn(<SettingsWindow onClose={() => {}} />, launcherLayers, PHONE);
  await screen.press(words.settings.nameLine);
  await screen.type(words.signIn.yourName, "Borrowed");
  const field = document.activeElement as HTMLInputElement;
  await act(async () => field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
  expect(identityClient.updateUser).toHaveBeenCalledWith(expect.objectContaining({ name: "Borrowed" }));
  await screen.type(words.signIn.yourName, next);
  await act(async () => refuse(new Error("NAME_TAKEN")));
  expect(field.value).toBe(next);
  expect(field.getAttribute("aria-description")).toBe(said);
  expect(document.querySelector("[role=dialog]")!.textContent).not.toContain(message("notice.nameTaken"));
  expect(document.querySelector("[role=dialog] [role=alert]")).toBeNull();
  player.leave();
});

it("says done on the return key that saves a name", async () => {
  const player = signInTestPlayer();
  const screen = await openOn(<SettingsWindow onClose={() => {}} />, launcherLayers, PHONE);
  await screen.press(words.settings.nameLine);
  await screen.type(words.signIn.yourName);
  expect(document.activeElement!.getAttribute("enterkeyhint")).toBe("done");
  player.leave();
});

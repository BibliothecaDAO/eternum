import { act } from "react";
import { Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { identityClient, notificationOwnerOf, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { useShortcutStore } from "@/hooks/store/use-shortcut-store";
import { useNotificationPreferenceStore } from "@/hooks/use-notification-preferences";
import { type InstallPrompt, useInstallState } from "@/pwa/install-state";
import { HOW_TO_PLAY_BY_MODE } from "@/shell/community";
import { LabGame } from "@/testing/frontier/lab-game";
import { setTouchScreen } from "@/shell/frame/test-viewport";
import { areApart, stoodAt } from "@/testing/stood-at";
import { settled } from "@/testing/launcher-page";
import { signInTestPlayer } from "@/testing/realms-wallet";
import { DrawnSheet } from "@/testing/frontier/drawn-sheet";
import { openWindowInTestPage } from "@/testing/small-window";
import { BACKEND_LOOKS } from "@/three/backend-looks";
import { settleGraphics } from "@/three/render-profile";
import { SceneName } from "@/three/types/common";
import { SceneShortcutManager } from "@/three/utils/shortcuts";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";
import { pageNavigation } from "@/utils/page-navigation";
import { sharedWords } from "@bibliothecadao/types";

import { MatchSettingsWindow } from "./match-settings-window";
import { SettingsWindow } from "./settings-window";

const MATCH = "/g/0x1ab9/1/map";
const RESTED = sharedWords.alerts.settings["army-rested"];
const UNAVAILABLE = failureLine("notifications");

let page: Awaited<ReturnType<typeof openWindowInTestPage>>;
let player: ReturnType<typeof signInTestPlayer>;
const onClose = vi.fn();

const owner = () => notificationOwnerOf(useIdentitySessionStore.getState().session!)!;
const device = ({ touch, vibrates = false }: { touch: boolean; vibrates?: boolean }) => {
  setTouchScreen(touch);
  Object.defineProperty(navigator, "vibrate", { configurable: true, value: vibrates ? vi.fn(() => true) : undefined });
};
const openInMatch = async () => {
  page = await openWindowInTestPage(
    <>
      <DrawnSheet />
      <LabGame mode="frontier">{() => <MatchSettingsWindow onClose={onClose} />}</LabGame>
    </>,
    MATCH,
  );
};
const openAtHome = async () => {
  page = await openWindowInTestPage(<SettingsWindow onClose={onClose} />);
};
const switchNamed = (label: string) =>
  page.dialog()!.querySelector<HTMLButtonElement>(`[role="switch"][aria-label="${label}"]`);
const isOn = (label: string) => switchNamed(label)?.getAttribute("aria-checked");
const MATCH_ONLY = [words.settings.shortcuts, words.settings.leaveGame];
const BY_DEVICE = [words.settings.shortcuts, words.profile.install];
const offered = (names: readonly string[]) => names.filter((name) => page.button(name) !== undefined);
const notices = () =>
  [...page.dialog()!.querySelectorAll('[role="alert"], [role="status"]')].map((notice) => notice.textContent);
const chosenQuality = () => page.dialog()!.querySelector('[role="tab"][aria-selected="true"]')?.textContent;

beforeEach(() => {
  localStorage.clear();
  player = signInTestPlayer();
  useNotificationPreferenceStore.setState({ owner: undefined, status: "loading", saved: null, error: null });
});

afterEach(async () => {
  await page.close();
  player.leave();
  onClose.mockClear();
  setTouchScreen(false);
  Reflect.deleteProperty(navigator, "serviceWorker");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  useInstallState.setState({ installed: false, prompt: null });
  useShortcutStore.getState().clearAllShortcuts();
});

it("leaves the game for home without loading the page again", async () => {
  const open = vi.spyOn(pageNavigation, "open").mockImplementation(() => {});
  page = await openWindowInTestPage(
    <Routes>
      <Route path="/" element={<output>home</output>} />
      <Route
        path="/g/*"
        element={
          <>
            <DrawnSheet />
            <LabGame mode="frontier">{() => <MatchSettingsWindow onClose={onClose} />}</LabGame>
          </>
        }
      />
    </Routes>,
    MATCH,
  );
  await page.press(words.settings.leaveGame);
  expect(document.querySelector("output")?.textContent).toBe("home");
  expect(open).not.toHaveBeenCalled();
});

it("offers Leave game and the keys in a match alone, the guide its own mode's", async () => {
  const opened = vi.spyOn(window, "open").mockReturnValue(null);
  await openInMatch();
  expect(offered(MATCH_ONLY)).toEqual(MATCH_ONLY);
  const guide = page.dialog()!.querySelector<HTMLAnchorElement>("a")!;
  expect([guide.textContent, guide.getAttribute("href"), guide.target, guide.rel]).toEqual([
    words.profile.guide,
    HOW_TO_PLAY_BY_MODE.frontier,
    "_blank",
    "noopener noreferrer",
  ]);
  await page.click(guide);
  expect(opened.mock.calls[0]![0]).toBe(HOW_TO_PLAY_BY_MODE.frontier);
  await page.close();
  await openAtHome();
  expect(offered(MATCH_ONLY)).toEqual([]);
});

it("offers no keys on a touch screen, and Install until the app is installed", async () => {
  device({ touch: true });
  useInstallState.setState({ prompt: new Event("beforeinstallprompt") as InstallPrompt });
  await openInMatch();
  expect(offered(BY_DEVICE)).toEqual([words.profile.install]);
  await page.close();
  useInstallState.setState({ installed: true });
  await openInMatch();
  expect(offered(BY_DEVICE)).toEqual([]);
});

it("lists each key under the view it works in, and folds away", async () => {
  const action = () => {};
  const leave = {
    key: "Escape",
    description: words.hud.leaveLocalView,
    sceneRestriction: SceneName.Hexception,
    action,
  };
  const backOut = { key: "Escape", description: words.hud.backOut, sceneRestriction: SceneName.WorldMap, action };
  new SceneShortcutManager("hexception").registerShortcut({ id: "leave", ...leave });
  new SceneShortcutManager("worldmap").registerShortcut({ id: "back", ...backOut });
  await openInMatch();
  await page.press(words.settings.shortcuts);
  expect(page.dialog()!.textContent).toContain(
    [
      `Enter${words.hud.openChat}`,
      `${words.mapView}Esc${words.hud.backOut}`,
      `${words.realm}Esc${words.hud.leaveLocalView}`,
    ].join(""),
  );
  await page.press(words.settings.shortcuts);
  expect(page.text()).not.toContain(words.hud.backOut);
  expect(onClose).not.toHaveBeenCalled();
});

const webgl = { look: BACKEND_LOOKS["webgl2-fallback"], compilesShadersSynchronously: true, isPhone: true };

it("shows the renderer's choice when Settings opened first and only asks to reload for an unapplied change", async () => {
  await openAtHome();
  act(() => void settleGraphics(webgl));
  await settled(() => expect(chosenQuality()).toBe(words.settings.qualities.balanced));
  expect(page.text()).not.toContain(words.settings.appliesAfterReload);
  await page.press(words.settings.qualities.high);
  expect(page.text()).toContain(words.settings.appliesAfterReload);
  await page.close();
  await openAtHome();
  expect(chosenQuality()).toBe(words.settings.qualities.high);
  expect(page.text()).toContain(words.settings.appliesAfterReload);
  act(() => void settleGraphics(webgl));
  await settled(() => expect(page.text()).not.toContain(words.settings.appliesAfterReload));
  expect(chosenQuality()).toBe(words.settings.qualities.high);
});

it("saves a quality at once, says it applies after a reload until undone, and reloads the page as it is", async () => {
  settleGraphics(webgl);
  const reload = vi.spyOn(pageNavigation, "reload").mockImplementation(() => {});
  await openInMatch();
  const before = chosenQuality()!;
  await page.press(words.settings.qualities.low);
  expect(JSON.parse(localStorage.getItem("eternum-graphics")!)).toEqual({ quality: "low", shadows: true });
  expect(page.text()).toContain(words.settings.appliesAfterReload);
  await page.press(before);
  expect(page.text()).not.toContain(words.settings.appliesAfterReload);
  await page.click(switchNamed(words.settings.shadows)!);
  expect(page.text()).toContain(words.settings.appliesAfterReload);
  await page.press(words.settings.reload);
  expect(reload).toHaveBeenCalledOnce();
});

it("applies Reduced motion with nothing to reload, and offers Haptics only where the device vibrates", async () => {
  settleGraphics(webgl);
  device({ touch: true, vibrates: true });
  await openInMatch();
  const before = isOn(words.settings.reducedMotion);
  await page.click(switchNamed(words.settings.reducedMotion)!);
  expect(isOn(words.settings.reducedMotion)).not.toBe(before);
  expect(page.text()).not.toContain(words.settings.appliesAfterReload);
  await page.click(switchNamed(words.settings.reducedMotion)!);
  expect(switchNamed(words.settings.haptics)).not.toBeNull();
  await page.close();
  device({ touch: true });
  await openInMatch();
  expect(switchNamed(words.settings.haptics)).toBeNull();
});

it.each([openInMatch, openAtHome])("separates the Alerts disclosure from the device switch %#", async (open) => {
  await open();
  const toggle = switchNamed(words.profile.notifications)!;
  const disclosure = page.button(words.profile.notifications)!;
  expect(areApart(stoodAt(disclosure), stoodAt(toggle))).toBe(true);
  expect(disclosure.getAttribute("aria-expanded")).toBe("false");
  await page.click(disclosure);
  expect(switchNamed(RESTED)).not.toBeNull();
});

it("offers Try again on a failed read of the alerts, then saves the next switch pressed", async () => {
  const saved = { owner: owner(), choices: { "army-rested": false }, revision: 3 };
  const read = vi
    .spyOn(identityClient, "getNotificationPreferences")
    .mockRejectedValueOnce(new Error("temporary failure"))
    .mockResolvedValue(saved);
  const save = vi
    .spyOn(identityClient, "saveNotificationPreferences")
    .mockResolvedValue({ ...saved, choices: {}, revision: 4 });
  await openInMatch();
  await page.press(words.profile.notifications);
  await settled(() => expect(notices()).toEqual([`${UNAVAILABLE}${words.tryAgain}`]));
  expect(switchNamed(RESTED)!.disabled).toBe(true);
  await page.press(words.tryAgain);
  await settled(() => expect(isOn(RESTED)).toBe("false"));
  expect(read).toHaveBeenCalledTimes(2);
  await page.click(switchNamed(RESTED)!);
  expect(save).toHaveBeenCalledWith({ owner: owner(), choices: { "army-rested": true }, revision: 3 });
});

it("says a device the browser blocks once", async () => {
  vi.stubGlobal("isSecureContext", true);
  vi.stubGlobal("Notification", { permission: "denied" });
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: new EventTarget() });
  vi.spyOn(identityClient, "getNotificationPreferences").mockResolvedValue({
    owner: owner(),
    choices: {},
    revision: 1,
  });
  await openInMatch();
  await page.press(words.profile.notifications);
  await settled(() => expect(notices()).toEqual([words.profile.blockedLine]));
});

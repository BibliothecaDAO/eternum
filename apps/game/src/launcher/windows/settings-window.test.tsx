import { nonEmpty } from "@/testing/non-empty";
import { languages, LANGUAGE_NAMES } from "@bibliothecadao/types";
import { chooseLanguage, openLanguage } from "@/language";
import japanese from "../../../../../packages/types/src/words/locales/ja.json";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const balanceAt = vi.hoisted(() => vi.fn<(token: string) => Promise<bigint>>());
const chain = vi.hoisted(() => ({
  callContract: async ({ contractAddress }: { contractAddress: string }) => [
    String(await balanceAt(contractAddress)),
    "0",
  ],
  waitForTransaction: async () => ({ isReverted: () => false }),
}));
vi.mock("@/runtime/l2-rpc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/l2-rpc")>()),
  l2Provider: () => chain,
}));
import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { COMMUNITY, HOW_TO_PLAY_BY_MODE } from "@/shell/community";
import { LEGAL_TEXTS } from "@/shell/legal";
import { LAB_WALLET_STANDINGS } from "@/shell/lab/app-lab-fixtures";
import { WALLET_TOKENS } from "@/shell/value/token-balance";
import { pressEscape, settled } from "@/testing/launcher-page";
import { signInTestPlayer } from "@/testing/realms-wallet";
import { stoodAt } from "@/testing/stood-at";
import { DrawnSheet } from "@/testing/frontier/drawn-sheet";
import { openWindowInTestPage } from "@/testing/small-window";
import { words } from "@/ui/design-system/kit/words";

import { toggleAbout } from "./about-open";
import { AboutOverPlaces } from "./about-window";
import { AppChatWindow } from "./chat-window";
import { settingsSheet } from "./settings-sheet";
import { SettingsWindow } from "./settings-window";
import { useSmallWindow } from "./window-slot";

const LORDS = WALLET_TOKENS.find(({ key }) => key === "lords")!;
const FIVE_LORDS = 5n * 10n ** 18n;

let page: Awaited<ReturnType<typeof openWindowInTestPage>>;
let player: ReturnType<typeof signInTestPlayer>;
const onClose = vi.fn();
const openSettings = async (opensAt?: "deletion") => {
  page = await openWindowInTestPage(<SettingsWindow opensAt={opensAt} onClose={onClose} />);
};
const visitor = () => {
  player = signInTestPlayer({ linked: null, hasWallet: false });
  useIdentitySessionStore.setState({ status: "anonymous", session: null });
};
const signInAgain = () => act(async () => player.signIn());
const holdsLords = (held: bigint) =>
  balanceAt.mockImplementation(async (token) => (BigInt(token) === BigInt(LORDS.address) ? held : 0n));

beforeEach(() => holdsLords(0n));

afterEach(async () => {
  await page.close();
  player.leave();
  onClose.mockClear();
  balanceAt.mockReset();
});

it("keeps the island visible to the left of desktop Settings", async () => {
  visitor();
  page = await openWindowInTestPage(<SettingsWindow onClose={onClose} />, "/", 1440);
  expect(page.title()).toBe(words.profile.settings);
  expect(stoodAt(page.dialog()!).left).toBeGreaterThan(1440 / 2);
});

it("offers a visitor sign-in, and nothing of an account", async () => {
  visitor();
  await openSettings();
  expect(page.title()).toBe(words.profile.settings);
  expect(page.button(words.app.signIn)?.disabled).toBe(false);
  for (const accountRow of [words.profile.signOut, words.accountDeletion.title, words.profile.devices])
    expect(page.text()).not.toContain(accountRow);
});

it("retries a failed identity read from Account and shows sign-in for a guest", async () => {
  visitor();
  const read = vi.spyOn(identityClient, "getSession").mockRejectedValue(new Error("503"));
  useIdentitySessionStore.setState({ status: "loading", session: null, error: new Error("503") });
  await openSettings();
  read.mockResolvedValue(null);
  await page.press(words.tryAgain);
  await settled(() => expect(page.button(words.app.signIn)?.disabled).toBe(false));
  expect(page.button(words.tryAgain)).toBeUndefined();
});

it("offers recovery after an identity failure, then opens the part its address asked for", async () => {
  player = signInTestPlayer();
  vi.spyOn(identityClient, "getSession").mockRejectedValue(new Error("503"));
  useIdentitySessionStore.setState({ status: "loading", session: null, error: new Error("503") });
  await openSettings("deletion");
  expect(page.button(words.app.signIn)).toBeUndefined();
  expect(page.dialog()?.querySelectorAll("[data-loading]")).toHaveLength(0);
  expect(page.button(words.tryAgain)?.disabled).toBe(false);
  await signInAgain();
  expect(page.button(words.accountDeletion.sendCode)).toBeDefined();
});

it.each([
  ["Settings on a phone", 390, <SettingsWindow onClose={onClose} />],
  ["About on a computer", 1440, <AboutOverPlaces />],
])("opens every link of the footer beside the game from %s", async (_, width, place) => {
  visitor();
  if (width === 1440) toggleAbout();
  const opened = vi.spyOn(window, "open").mockReturnValue(null);
  page = await openWindowInTestPage(place, "/", width);
  const { terms, privacy, credits } = words.footer.short;
  expect(document.querySelectorAll("[data-cut-words]")).toHaveLength(0);
  if (width === 390) await page.press(words.settings.aboutRealms);
  const title = page.title();
  const isOwnPage = (link: HTMLAnchorElement) => link.getAttribute("href")!.startsWith("/");
  const links = [...page.dialog()!.querySelectorAll("a")];
  for (const link of links.filter((link) => !isOwnPage(link))) await page.click(link);
  const pressed = opened.mock.calls.map(([address]) => address);
  expect(new Set(pressed)).toEqual(
    new Set([HOW_TO_PLAY_BY_MODE.frontier, ...COMMUNITY.map(({ href }) => href), "https://realms.world"]),
  );
  expect(pressed).toHaveLength(COMMUNITY.length + 2);
  expect(links.filter(isOwnPage)).toHaveLength(3);
  for (const [word, read] of [
    [terms, LEGAL_TEXTS.terms.title],
    [privacy, LEGAL_TEXTS.privacy.title],
    [credits, LEGAL_TEXTS.credits.title],
  ] as const) {
    await page.press(word);
    await settled(() => expect(page.title()).toBe(read));
    if (width === 390) await page.press(words.close);
    else await pressEscape();
    expect(page.title()).toBe(title);
  }
  expect(opened).toHaveBeenCalledTimes(pressed.length);
  expect(page.text()).toContain(words.footer.guide.word);
  opened.mockRestore();
});

it("leaves the links to About on a computer, and holds them there in a match, which has no About", async () => {
  visitor();
  page = await openWindowInTestPage(<SettingsWindow onClose={onClose} />, "/", 1440);
  expect(page.button(words.settings.aboutRealms)).toBeUndefined();
  await page.close();
  page = await openWindowInTestPage(
    <>
      <DrawnSheet />
      <SettingsWindow match={{ guide: HOW_TO_PLAY_BY_MODE.frontier, leave: vi.fn() }} onClose={onClose} />
    </>,
    "/",
    1440,
  );
  await page.press(words.settings.aboutRealms);
  expect(page.text()).not.toContain(words.settings.aboutLine);
  expect(page.text()).toContain(words.profile.guide);
  expect(page.text()).not.toContain(words.footer.guide.word);
});

it("asks before it signs a player out, and keeps them signed in when they stay", async () => {
  player = signInTestPlayer();
  const signOut = vi.spyOn(identityClient, "signOut").mockResolvedValue();
  await openSettings();
  await page.press(words.profile.signOut);
  expect(page.title()).toBe(words.profile.signOutAsk);
  await page.press(words.keep);
  expect(page.title()).toBe(words.profile.settings);
  expect(signOut).not.toHaveBeenCalled();
  await page.press(words.profile.signOut);
  await page.press(words.profile.signOut);
  expect(signOut).toHaveBeenCalledOnce();
  expect(useIdentitySessionStore.getState().status).toBe("anonymous");
});

it("opens on its menu for a player who signs in again after signing out in it", async () => {
  player = signInTestPlayer();
  vi.spyOn(identityClient, "signOut").mockResolvedValue();
  await openSettings();
  await page.press(words.profile.signOut);
  await page.press(words.profile.signOut);
  expect(page.button(words.app.signIn)).toBeDefined();
  await signInAgain();
  expect(page.title()).toBe(words.profile.settings);
  expect(page.text()).toContain(words.profile.signOut);
});

it("never opens on the deletion for who signs in after an account was deleted in it", async () => {
  player = signInTestPlayer();
  vi.spyOn(identityClient, "deleteAccount").mockResolvedValue();
  await openSettings("deletion");
  await page.press(words.accountDeletion.sendCode);
  await page.type(words.wallet.stepCode, "482913");
  expect(page.button(words.app.signIn)).toBeDefined();
  await signInAgain();
  expect(page.dialog()?.querySelectorAll('[aria-expanded="true"]')).toHaveLength(0);
});

it("shows what the wallet still holds before an account goes, and deletes it with the emailed code alone", async () => {
  player = signInTestPlayer();
  holdsLords(FIVE_LORDS);
  const remove = vi.spyOn(identityClient, "deleteAccount").mockResolvedValue();
  await openSettings("deletion");
  await settled(() =>
    expect(page.dialog()?.querySelector('[data-wallet-holding="lords"]')?.textContent).toBe("LORDS5"),
  );
  expect(page.button(words.wallet.send)?.disabled).toBe(false);
  await page.press(words.accountDeletion.sendCode);
  expect(remove).not.toHaveBeenCalled();
  await page.type(words.wallet.stepCode, "482913");
  expect(remove).toHaveBeenCalledWith("482913");
  expect(useIdentitySessionStore.getState().status).toBe("anonymous");
});

it("tells a player with a backup wallet that it can still open the wallet after the account goes", async () => {
  player = signInTestPlayer();
  const readStanding = vi.spyOn(identityClient, "readWalletStanding").mockResolvedValue(LAB_WALLET_STANDINGS.held);
  await openSettings("deletion");
  const [withBackup] = words.accountDeletion.staysWithBackup;
  const [without] = words.accountDeletion.stays;
  await settled(() => expect(page.text()).toContain(withBackup));
  expect(page.text()).not.toContain(without);
  expect(readStanding).toHaveBeenCalledOnce();
});

it("says the wallet could not be read before an account goes, never that it is empty", async () => {
  player = signInTestPlayer();
  vi.spyOn(console, "error").mockImplementation(() => {});
  balanceAt.mockRejectedValue(new Error("rpc_429"));
  await openSettings("deletion");
  await settled(() => expect(page.text()).toContain(words.wallet.walletUnread));
  expect(page.button(words.wallet.tryAgain)?.disabled).toBe(false);
  expect(page.button(words.accountDeletion.sendCode)?.disabled).toBe(false);
});

it("asks a visitor to sign in to chat", async () => {
  visitor();
  page = await openWindowInTestPage(<AppChatWindow onClose={onClose} />);
  expect(page.title()).toBe(words.chat.chat);
  expect(page.text()).toContain(words.chat.signInToChat);
  expect(page.button(words.app.signIn)?.disabled).toBe(false);
});

it("names the build it runs, and opens that build's own page", async () => {
  visitor();
  const open = vi.fn();
  const build = { name: "91fa88f", address: "https://github.com/BibliothecaDAO/eternum/commit/91fa88f", open };
  const Sheet = () => {
    useSmallWindow(
      settingsSheet({
        language: { choice: undefined, choose: vi.fn() },
        player: null,
        sound: () => null,
        graphics: () => [],
        links: null,
        build,
        hasShortcuts: false,
        open: null,
        toggle: vi.fn(),
        signIn: vi.fn(),
        install: null,
        close: onClose,
      }),
    );
    return null;
  };
  page = await openWindowInTestPage(<Sheet />);
  expect(page.text()).toContain(build.name);
  await page.press(words.settings.version);
  expect(open.mock.calls).toEqual([[build.address]]);
});

it.each([
  [390, 844],
  [1440, 900],
])("keeps all language choices and settings legible at %ix%i", async (width, height) => {
  visitor();
  page = await openWindowInTestPage(<SettingsWindow onClose={onClose} />, "/", width, false, height);
  await page.press(words.settings.language);
  try {
    for (const code of nonEmpty([...languages.slice(1), languages[0]!])) {
      const name = LANGUAGE_NAMES[code];
      expect(page.button(name)?.disabled, name).toBe(false);
      await page.press(name);
      await settled(() => expect(document.documentElement.lang).toBe(code));
      expect(page.title()).toBe(words.profile.settings);
      expect(page.text()).toContain(words.settings.language);
      expect(page.text()).toContain(words.settings.sound);
      expect(
        Array.from(page.dialog()!.querySelectorAll("[data-cut-words]"), (node) => node.textContent),
        code,
      ).toEqual([]);
      const selected = page.button(name)!;
      expect(selected.getAttribute("aria-label")).toBe(name);
      expect(selected.getAttribute("aria-pressed")).toBe("true");
      expect(selected.textContent).toBe("");
      expect(page.dialog()!.querySelectorAll('button[aria-pressed="true"][lang]')).toHaveLength(1);
      const bounds = stoodAt(selected);
      expect(bounds.left).toBeGreaterThanOrEqual(0);
      expect(bounds.right).toBeLessThanOrEqual(width);
    }
  } finally {
    await act(() => chooseLanguage("en"));
    localStorage.removeItem("eternum-language");
  }
});

it("keeps the previous language when a locale fails and lets the player retry", async () => {
  visitor();
  await openSettings();
  await page.press(words.settings.language);
  const title = page.title();
  const failure = new Error("offline");
  const report = vi.spyOn(console, "error").mockImplementation(() => {});
  const language = vi.spyOn(document.documentElement, "lang", "set").mockImplementationOnce(() => {
    throw failure;
  });
  try {
    await page.press(LANGUAGE_NAMES.ja);
    const retry = words.tryAgain + " · " + LANGUAGE_NAMES.ja;
    await settled(() => expect(page.button(retry)).toBeDefined());
    expect(page.title()).toBe(title);
    expect(report).toHaveBeenCalledWith("language_load_failed", failure);
    await page.press(retry);
    await settled(() => expect(page.title()).toBe(japanese["kit.PROFILE.settings"]));
  } finally {
    language.mockRestore();
    report.mockRestore();
    await act(() => chooseLanguage("en"));
    localStorage.removeItem("eternum-language");
  }
});

it("changes the language of the open sheet and remembers it across visits", async () => {
  visitor();
  await openSettings();
  await page.press(words.settings.language);

  const before = page.title();
  try {
    await page.press(LANGUAGE_NAMES.ja);
    await settled(() => expect(page.title()).toBe(japanese["kit.PROFILE.settings"]));
    expect(page.title()).not.toBe(before);
    expect(document.documentElement.lang).toBe("ja");
    expect(page.text()).toContain(japanese["kit.SETTINGS.language"]);
    expect(page.text()).toContain(japanese["kit.SETTINGS.sound"]);
    const choice = localStorage.getItem("eternum-language");
    expect(choice).toBe("ja");
    await act(() => chooseLanguage("en"));
    expect(page.title()).toBe(before);
    localStorage.setItem("eternum-language", choice!);
    await act(() => openLanguage().then(() => undefined));
    expect(page.title()).toBe(japanese["kit.PROFILE.settings"]);
  } finally {
    await act(() => chooseLanguage("en"));
    localStorage.removeItem("eternum-language");
  }
});

import { IDENTITY_PORTRAITS, IdentityRequestError, type Session, type SocialProvider } from "@realms-world/identity";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The identity client binds fetch when its module loads; nothing in these tests reaches the network.
vi.hoisted(() => vi.stubGlobal("fetch", async () => new Response(null, { status: 401 })));

/** The app the client runs in; the web unless a test is about the iOS app. */
const app = vi.hoisted(() => ({ channel: "web" as "web" | "play" | "app-store" }));
vi.mock("@/runtime/distribution-channel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/distribution-channel")>()),
  distributionChannel: () => app.channel,
  opensThirdPartySignIn: () => app.channel !== "app-store",
}));

import { identityClient, useIdentitySession, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { pageNavigation } from "@/utils/page-navigation";
import { setViewportWidth } from "../frame/test-viewport";
import { useRequestSignIn, useConnectStore } from "./connect";
import { TabBar } from "../frame/tabs";
import { accountAnswers, leaveThePage } from "../standing-prompts-fixture";
import { ConnectFlow } from "./connect-flow";
import { APP_WAIT_MS, discordAndroidIntent, discordAppUrl } from "./discord-app";
import { forgetSocialStart, pendingSocialStart, rememberSocialStart } from "./social-pending";
import { words } from "@/ui/design-system/kit/words";
import { standGameInterfaceInTestPage } from "@/testing/game-interface";

const NEXT = "/g/0x5245414c4d53/1/map?col=4&row=9&spectate=true";

const sessionOf = (user: Partial<Session["user"]>): Session => ({
  session: { id: "s", expiresAt: "2099-01-01T00:00:00.000Z", userId: "u" },
  // A payout wallet unless a test is about the account without one.
  user: {
    id: "u",
    realmsId: "0x7",
    name: "u",
    email: "you@mail.test",
    suggestedName: "Ysolde",
    image: null,
    address: "0x4a1",
    ...user,
  },
});

/** A page with a surface that asks to connect, sending the player on to `next` once connected. */
const Page = ({ next }: { next?: string }) => {
  const { pathname, search } = useLocation();
  const requestSignIn = useRequestSignIn();
  return (
    <>
      <p data-testid="where">{`${pathname}${search}`}</p>
      <button type="button" data-testid="ask" onClick={() => requestSignIn(next)}>
        Ask
      </button>
      <ConnectFlow />
    </>
  );
};

const mount = async (path: string, next?: string, bar = false) => {
  standGameInterfaceInTestPage();
  setViewportWidth(390);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>
          {bar && <TabBar />}
          <Page next={next} />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  // The page and Connect's window, which opens over it at the body's end.
  const query = <T extends Element>(selector: string) => document.body.querySelector<T>(selector);
  const type = (selector: string, value: string) =>
    act(async () => {
      const input = query<HTMLInputElement>(selector)!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  const pressIn = (label: string) =>
    act(async () => [...document.body.querySelectorAll("button")].find((each) => each.textContent === label)!.click());
  const unmount = () =>
    act(async () => {
      root.unmount();
      container.remove();
    });
  const ask = () => act(async () => query<HTMLButtonElement>('[data-testid="ask"]')!.click());
  const where = () => query('[data-testid="where"]')?.textContent;
  const window = () => query('[role="dialog"]');
  // What a player sees: the page and Connect's window over it, at the body's end.
  return { container: document.body, query, type, pressIn, ask, where, window, unmount };
};

const saveButton = () =>
  [...document.body.querySelectorAll("button")].find((each) => each.textContent === words.profile.save);

/** The identity Worker's answer to a sent code: when it stops working, seconds from now. */
const sentCode = (seconds: number) => ({ success: true as const, expires_at: Date.now() / 1000 + seconds });

const FirstSessionLoad = () => {
  useIdentitySession();
  return null;
};

beforeAll(async () => {
  const read = vi.spyOn(identityClient, "getSession").mockResolvedValue(null);
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<FirstSessionLoad />));
  await act(async () => root.unmount());
  read.mockRestore();
});

let answers = accountAnswers();
beforeEach(() => {
  answers = accountAnswers();
  vi.spyOn(identityClient, "addOpeningProgress").mockImplementation((additions) => answers.add(additions));
  useIdentitySessionStore.setState({ status: "anonymous", session: null });
});

afterEach(async () => {
  await leaveThePage("another");
  vi.restoreAllMocks();
  app.channel = "web";
  useIdentitySessionStore.setState({ status: "anonymous", session: null });
  useConnectStore.setState({ request: null, nameDismissed: false });
  forgetSocialStart();
});

describe("Connect", () => {
  it("shows a long address whole beside the code, and leads back to it when it is wrong", async () => {
    const long = "rowan.of.the.long.northern.marches@mail.test";
    vi.spyOn(identityClient, "sendSignInCode").mockResolvedValue(sentCode(300));
    const ui = await mount("/");
    try {
      await ui.ask();
      await ui.type('input[autocomplete="email"]', long);
      await ui.pressIn(words.signIn.sendCode);
      expect(ui.window()!.textContent).toContain(long);
      expect(ui.window()!.querySelectorAll("[data-cut-words]")).toHaveLength(0);
      await act(async () =>
        [...document.body.querySelectorAll("button")].find((each) => each.textContent?.includes(long))!.click(),
      );
      expect(ui.query('input[autocomplete="email"]')).not.toBeNull();
    } finally {
      await ui.unmount();
    }
  });

  it("asks a new player from an emailed code for their name, suggesting nothing, then takes them where the asker sends them", async () => {
    useIdentitySessionStore.setState({ status: "anonymous", session: null });
    const sendCode = vi.spyOn(identityClient, "sendSignInCode").mockResolvedValue(sentCode(300));
    // An email sign-up is suggested no name (the identity service suggests only a Discord name).
    vi.spyOn(identityClient, "signInWithCode").mockResolvedValue(sessionOf({ suggestedName: null }));
    const save = vi.spyOn(identityClient, "updateUser").mockResolvedValue();
    vi.spyOn(identityClient, "getSession").mockResolvedValue(sessionOf({ name: "Ysolde", image: "04", address: null }));
    const ui = await mount("/", NEXT);
    try {
      expect(ui.window()).toBeNull();
      await ui.ask();
      expect(ui.window()?.getAttribute("aria-label")).toBe(words.app.signIn);
      await ui.type('input[autocomplete="email"]', "you@mail.test");
      await ui.pressIn(words.signIn.sendCode);
      expect(sendCode).toHaveBeenCalledWith("you@mail.test");
      expect(ui.container.textContent).toContain("you@mail.test");

      await ui.type('input[autocomplete="one-time-code"]', "481927");
      await act(async () => {});
      // Nothing is saved by itself: the name step opens empty, saying what to put in it, nothing from the email.
      expect(save).not.toHaveBeenCalled();
      expect(ui.window()?.getAttribute("aria-label")).toBe("Your name");
      const name = ui.query<HTMLInputElement>('input[autocomplete="nickname"]')!;
      expect(name.value).toBe("");
      expect(name.getAttribute("aria-invalid")).toBeNull();
      expect(ui.window()?.textContent).toContain(words.signIn.pickName);
      expect(saveButton()!.disabled).toBe(true);

      await ui.type('input[autocomplete="nickname"]', "Ysolde");
      await ui.pressIn(words.profile.save);
      expect(save).toHaveBeenCalledTimes(1);
      const saved = save.mock.calls[0][0] as { name: string; image: string };
      expect(saved.name).toBe("Ysolde");
      expect(IDENTITY_PORTRAITS).toContain(saved.image);
      expect(ui.where()).toBe(NEXT);
      expect(ui.window()).toBeNull();
    } finally {
      await ui.unmount();
    }
  });

  it("asks an unnamed account back from Discord with its old suggestion taken off for a name, saving nothing by itself", async () => {
    // The session identity.test.ts reads after 0031 for an email account linked to Discord later: unnamed (its name is
    // its id), suggested nothing.
    useIdentitySessionStore.setState({ status: "signed-in", session: sessionOf({ suggestedName: null }) });
    const save = vi.spyOn(identityClient, "updateUser").mockResolvedValue();
    const ui = await mount("/");
    try {
      await act(async () => {});
      expect(save).not.toHaveBeenCalled();
      expect(ui.window()?.getAttribute("aria-label")).toBe("Your name");
      expect(ui.query<HTMLInputElement>('input[autocomplete="nickname"]')!.value).toBe("");
    } finally {
      await ui.unmount();
    }
  });

  it("names a Discord sign-up by its Discord name by itself and goes straight on", async () => {
    useIdentitySessionStore.setState({ status: "signed-in", session: sessionOf({ suggestedName: "nelly_b" }) });
    const save = vi.spyOn(identityClient, "updateUser").mockResolvedValue();
    vi.spyOn(identityClient, "getSession").mockResolvedValue(sessionOf({ name: "nelly_b", image: "04" }));
    const ui = await mount("/g/0x5245414c4d53/1/map");
    try {
      await act(async () => {});
      expect(save).toHaveBeenCalledTimes(1);
      expect((save.mock.calls[0][0] as { name: string }).name).toBe("nelly_b");
      expect(ui.query('input[autocomplete="nickname"]')).toBeNull();
    } finally {
      await ui.unmount();
    }
  });

  it("tries the suggestion with a number after it when the name is taken", async () => {
    useIdentitySessionStore.setState({ status: "signed-in", session: sessionOf({ suggestedName: "ysolde" }) });
    const save = vi
      .spyOn(identityClient, "updateUser")
      .mockRejectedValueOnce(new Error("NAME_TAKEN"))
      .mockResolvedValue();
    vi.spyOn(identityClient, "getSession").mockResolvedValue(sessionOf({ name: "ysolde2", image: "04" }));
    const ui = await mount("/g/0x5245414c4d53/1/map");
    try {
      await act(async () => {});
      expect(save.mock.calls.map(([fields]) => (fields as { name: string }).name)).toEqual(["ysolde", "ysolde2"]);
      expect(ui.window()).toBeNull();
    } finally {
      await ui.unmount();
    }
  });

  it("asks for a name, with the rule and a portrait, only when no default name could be saved", async () => {
    useIdentitySessionStore.setState({ status: "signed-in", session: sessionOf({}) });
    const save = vi.spyOn(identityClient, "updateUser").mockRejectedValue(new Error("NAME_TAKEN"));
    vi.spyOn(identityClient, "getSession").mockResolvedValue(sessionOf({ name: "Ysolde", image: "04" }));
    const ui = await mount("/", NEXT);
    try {
      await act(async () => {});
      // The suggestion and its four numbered forms were all taken.
      expect(save).toHaveBeenCalledTimes(5);
      expect(ui.window()?.getAttribute("aria-label")).toBe("Your name");
      const name = () => ui.query<HTMLInputElement>('input[autocomplete="nickname"]')!;
      expect(name().value).toBe("Ysolde");
      const picked = ui.query('[role="radio"][aria-checked="true"]')!.getAttribute("aria-label")!;
      expect(IDENTITY_PORTRAITS.map((id) => `Portrait ${id}`)).toContain(picked);

      await ui.type('input[autocomplete="nickname"]', "Ys@lde");
      expect(name().getAttribute("aria-invalid")).toBe("true");
      expect(saveButton()!.disabled).toBe(true);

      save.mockResolvedValue();
      await ui.type('input[autocomplete="nickname"]', "Ysolde the Bold");
      await ui.pressIn(words.profile.save);
      expect(save).toHaveBeenLastCalledWith({ name: "Ysolde the Bold", image: picked.replace("Portrait ", "") });
    } finally {
      await ui.unmount();
    }
  });

  it("leaves the player on the page they asked from when the asker names nowhere", async () => {
    useIdentitySessionStore.setState({ status: "anonymous", session: null });
    vi.spyOn(identityClient, "sendSignInCode").mockResolvedValue(sentCode(300));
    vi.spyOn(identityClient, "signInWithCode").mockResolvedValue(sessionOf({ name: "Ysolde", image: "04" }));
    const ui = await mount("/season?tab=frontier");
    try {
      await ui.ask();
      await ui.type('input[autocomplete="email"]', "you@mail.test");
      await ui.pressIn(words.signIn.sendCode);
      await ui.type('input[autocomplete="one-time-code"]', "481927");
      await act(async () => {});
      expect(ui.window()).toBeNull();
      expect(ui.where()).toBe("/season?tab=frontier");
    } finally {
      await ui.unmount();
    }
  });

  it("opens from the bar's Connect, which stands for You while no one is signed in", async () => {
    useIdentitySessionStore.setState({ status: "anonymous", session: null });
    const ui = await mount("/season", undefined, true);
    try {
      const connect = ui.query<HTMLButtonElement>('button[data-role="tab"]')!;
      expect(connect.textContent).toBe("Connect");
      await act(async () => connect.click());
      expect(ui.window()?.getAttribute("aria-label")).toBe(words.app.signIn);
      expect(ui.where()).toBe("/season");
    } finally {
      await ui.unmount();
    }
  });

  it("leaves the page under it inert while open, and closes from its cross to leave the page as it was", async () => {
    useIdentitySessionStore.setState({ status: "anonymous", session: null });
    const ui = await mount("/results?game=2", NEXT);
    const inert = () => ui.query('[data-testid="ask"]')!.closest("[inert]") !== null;
    try {
      await ui.ask();
      expect(inert()).toBe(true);
      expect(ui.window()!.closest("[inert]")).toBeNull();
      await act(async () => ui.query<HTMLButtonElement>('button[aria-label="Close"]')!.click());
      expect(inert()).toBe(false);
      expect(ui.window()).toBeNull();
      expect(ui.where()).toBe("/results?game=2");
    } finally {
      await ui.unmount();
    }
  });

  it("clears the boxes and says why when the code is refused", async () => {
    useIdentitySessionStore.setState({ status: "anonymous", session: null });
    vi.spyOn(identityClient, "sendSignInCode").mockResolvedValue(sentCode(300));
    vi.spyOn(identityClient, "signInWithCode").mockRejectedValue(new IdentityRequestError(401, "INVALID_OTP"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const ui = await mount("/results");
    try {
      await ui.ask();
      await ui.type('input[autocomplete="email"]', "you@mail.test");
      await ui.pressIn(words.signIn.sendCode);
      await ui.type('input[autocomplete="one-time-code"]', "111111");
      await act(async () => {});
      expect(ui.container.textContent).toContain("Wrong code.");
      expect(ui.query<HTMLInputElement>('input[autocomplete="one-time-code"]')!.value).toBe("");
    } finally {
      await ui.unmount();
    }
  });

  it("says to wait a minute when many players share the address, on asking for a code and on entering it", async () => {
    const busy = new IdentityRequestError(429, "too_many_sign_ins");
    vi.spyOn(identityClient, "sendSignInCode").mockRejectedValueOnce(busy).mockResolvedValue(sentCode(300));
    vi.spyOn(identityClient, "signInWithCode").mockRejectedValue(busy);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const ui = await mount("/results");
    try {
      await ui.ask();
      await ui.type('input[autocomplete="email"]', "you@mail.test");
      await ui.pressIn(words.signIn.sendCode);
      expect(ui.container.textContent).toContain(words.signIn.networkBusy);
      await ui.pressIn(words.signIn.sendCode);
      expect(ui.container.textContent).not.toContain(words.signIn.networkBusy);
      await ui.type('input[autocomplete="one-time-code"]', "111111");
      await act(async () => {});
      expect(ui.container.textContent).toContain(words.signIn.networkBusy);
    } finally {
      await ui.unmount();
    }
  });

  it.each([
    ["web", "code_not_sent", words.signIn.codeNotSent(["discord", "google"])],
    ["web", "no_codes_today", words.signIn.noCodesToday(["discord", "google"])],
    ["app-store", "code_not_sent", words.signIn.codeNotSent([])],
    ["app-store", "no_codes_today", words.signIn.noCodesToday([])],
  ] as const)("on %s, a code refused with %s names the ways in this app has", async (channel, code, sentence) => {
    app.channel = channel;
    vi.spyOn(identityClient, "availableSignInProviders").mockResolvedValue(["discord", "google"]);
    vi.spyOn(identityClient, "sendSignInCode").mockRejectedValue(new IdentityRequestError(503, code));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const ui = await mount("/results");
    try {
      await ui.ask();
      await ui.type('input[autocomplete="email"]', "you@mail.test");
      await ui.pressIn(words.signIn.sendCode);
      expect(ui.container.textContent).toContain(sentence);
      expect(ui.query('input[autocomplete="one-time-code"]')).toBeNull();
    } finally {
      await ui.unmount();
    }
  });

  it("opens with every way in already there, asked for before the player presses Sign in", async () => {
    const ways = vi.spyOn(identityClient, "availableSignInProviders").mockResolvedValue(["google"]);
    const ui = await mount("/results");
    ways.mockReturnValue(new Promise(() => {}));
    try {
      await ui.ask();
      const offered = [...ui.window()!.querySelectorAll("button")].flatMap(({ textContent }) => textContent || []);
      expect(offered).toEqual([words.signIn.continueWith("google"), words.signIn.sendCode]);
    } finally {
      await ui.unmount();
    }
  });

  it("takes no press until it knows every way in, so none moves under a finger", async () => {
    let answer = (_: SocialProvider[]) => {};
    vi.spyOn(identityClient, "availableSignInProviders").mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const ui = await mount("/results");
    const offered = () =>
      [...ui.window()!.querySelectorAll("button")].flatMap(({ textContent }) => (textContent ? [textContent] : []));
    try {
      await ui.ask();
      expect(offered()).toEqual([]);
      await act(async () => answer(["google"]));
      expect(offered()).toEqual([words.signIn.continueWith("google"), words.signIn.sendCode]);
    } finally {
      await ui.unmount();
    }
  });

  it("takes no press while it asks again for the ways in it could not read before", async () => {
    let answer = (_: SocialProvider[]) => {};
    const ways = vi.spyOn(identityClient, "availableSignInProviders").mockRejectedValue(new Error("offline"));
    const ui = await mount("/results");
    ways.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const offered = () => [...ui.window()!.querySelectorAll("button")].flatMap(({ textContent }) => textContent || []);
    try {
      await ui.ask();
      expect(offered()).toEqual([]);
      await act(async () => answer(["google"]));
      expect(offered()).toEqual([words.signIn.continueWith("google"), words.signIn.sendCode]);
    } finally {
      await ui.unmount();
    }
  });

  it("offers every way in to a player who asks before their account could be read", async () => {
    useIdentitySessionStore.setState({ status: "loading", session: null });
    vi.spyOn(identityClient, "getSession").mockReturnValue(new Promise(() => {}));
    vi.spyOn(identityClient, "availableSignInProviders").mockResolvedValue(["google"]);
    const ui = await mount("/results");
    try {
      await ui.ask();
      const offered = [...ui.window()!.querySelectorAll("button")].flatMap(({ textContent }) => textContent || []);
      expect(offered).toEqual([words.signIn.continueWith("google"), words.signIn.sendCode]);
    } finally {
      await ui.unmount();
    }
  });

  it("offers the emailed code when the ways in cannot be read", async () => {
    vi.spyOn(identityClient, "availableSignInProviders").mockRejectedValue(new Error("offline"));
    const ui = await mount("/results");
    try {
      await ui.ask();
      expect([...ui.window()!.querySelectorAll("button")].at(-1)?.textContent).toBe(words.signIn.sendCode);
    } finally {
      await ui.unmount();
    }
  });

  it("stays shut for a player who already has a name and a payout wallet", async () => {
    useIdentitySessionStore.setState({
      status: "signed-in",
      session: sessionOf({ name: "Ysolde", image: "04", address: "0x4a1" }),
    });
    const ui = await mount("/results");
    try {
      await ui.ask();
      expect(ui.window()).toBeNull();
    } finally {
      await ui.unmount();
    }
  });

  it("shows when the code expires from the Worker's answer, and only New code when it gives none", async () => {
    useIdentitySessionStore.setState({ status: "anonymous", session: null });
    const send = vi.spyOn(identityClient, "sendSignInCode").mockResolvedValue(sentCode(300));
    const sendCodeTo = async (ui: Awaited<ReturnType<typeof mount>>) => {
      await ui.ask();
      await ui.type('input[autocomplete="email"]', "you@mail.test");
      await ui.pressIn(words.signIn.sendCode);
    };
    const newCode = (ui: Awaited<ReturnType<typeof mount>>) =>
      [...ui.container.querySelectorAll("button")].some((button) => button.textContent?.includes("New code"));

    const known = await mount("/results");
    try {
      await sendCodeTo(known);
      expect(known.container.textContent).toMatch(/Expires \d{2}:\d{2} · /);
      expect(newCode(known)).toBe(false);
    } finally {
      await known.unmount();
    }

    // A Worker that predates the expiry answers without it.
    send.mockResolvedValue({ success: true } as unknown as ReturnType<typeof sentCode>);
    const unknown = await mount("/results");
    try {
      await sendCodeTo(unknown);
      expect(unknown.container.textContent).not.toContain("Expires");
      expect(newCode(unknown)).toBe(true);
    } finally {
      await unknown.unmount();
    }
  });
});

describe("Your wallet", () => {
  const named = (user: Partial<Session["user"]> = {}) =>
    useIdentitySessionStore.setState({
      status: "signed-in",
      session: sessionOf({ name: "Ysolde", address: null, ...user }),
    });

  it("never interrupts a named account without a payout wallet at registration", async () => {
    named();
    vi.spyOn(identityClient, "readDefaultWallet").mockResolvedValue(null);
    const ui = await mount("/");
    try {
      expect(ui.window()).toBeNull();
      expect([...answers.seen]).toEqual([]);
    } finally {
      await ui.unmount();
    }
  });
});

describe("Connect with a provider", () => {
  // Where the test's provider sends the page; the page stays, recording where it was sent.
  const PROVIDER = "https://accounts.google.test/o/oauth2/auth";
  const navigations = () => vi.spyOn(pageNavigation, "open").mockImplementation(() => {});
  const providerButtons = () =>
    [...document.body.querySelectorAll("button")].filter((button) => button.textContent?.startsWith("Continue with"));

  const press = async (ui: Awaited<ReturnType<typeof mount>>, label: string) => {
    await ui.ask();
    await act(async () => {});
    const button = providerButtons().find((each) => each.textContent === label)!;
    await act(async () => button.click());
  };

  it("sends the provider back to where the asker sends the player, or to this page", async () => {
    useIdentitySessionStore.setState({ status: "anonymous", session: null });
    vi.spyOn(identityClient, "availableSignInProviders").mockResolvedValue(["google", "discord"]);
    const start = vi.spyOn(identityClient, "socialSignInUrl").mockResolvedValue(PROVIDER);
    const left = navigations();
    const asked = await mount("/", NEXT);
    try {
      await press(asked, words.signIn.continueWith("google"));
      expect(start).toHaveBeenLastCalledWith("google", NEXT);
      expect(left.mock.calls).toEqual([[PROVIDER]]);
    } finally {
      await asked.unmount();
    }
    // Another visit, the first attempt abandoned.
    useConnectStore.setState({ request: null });
    forgetSocialStart();
    const here = await mount("/season?tab=frontier");
    try {
      await press(here, words.signIn.continueWith("discord"));
      expect(start).toHaveBeenLastCalledWith("discord", "/season?tab=frontier");
    } finally {
      await here.unmount();
    }
  });

  it("signs in with the code another browser shows when the provider finished there, and says why a code is refused", async () => {
    useIdentitySessionStore.setState({ status: "anonymous", session: null });
    vi.spyOn(identityClient, "availableSignInProviders").mockResolvedValue(["google", "twitter"]);
    vi.spyOn(identityClient, "socialSignInUrl").mockResolvedValue(PROVIDER);
    navigations();
    const claim = vi
      .spyOn(identityClient, "claimSocialHandoff")
      .mockRejectedValueOnce(new IdentityRequestError(400, "INVALID_OTP"))
      .mockResolvedValue(sessionOf({ name: "Ysolde", image: "04" }));
    const ui = await mount("/", NEXT);
    try {
      await press(ui, words.signIn.continueWith("twitter"));
      expect(ui.window()?.getAttribute("aria-label")).toBe("X");
      expect(ui.container.textContent).toContain(words.signIn.handoff("twitter"));
      await ui.type('input[autocomplete="one-time-code"]', "111111");
      await act(async () => {});
      expect(ui.container.textContent).toContain("Wrong code.");
      expect(ui.query<HTMLInputElement>('input[autocomplete="one-time-code"]')!.value).toBe("");

      await ui.type('input[autocomplete="one-time-code"]', "482913");
      await act(async () => {});
      expect(claim).toHaveBeenLastCalledWith("482913");
      expect(ui.window()).toBeNull();
      expect(ui.where()).toBe(NEXT);
    } finally {
      await ui.unmount();
    }
  });

  it("comes back on the provider's step after the page reloads while it is out, and the code finishes that attempt", async () => {
    useIdentitySessionStore.setState({ status: "anonymous", session: null });
    vi.spyOn(identityClient, "availableSignInProviders").mockResolvedValue(["google", "apple"]);
    const start = vi.spyOn(identityClient, "socialSignInUrl").mockResolvedValue(PROVIDER);
    navigations();
    const claim = vi
      .spyOn(identityClient, "claimSocialHandoff")
      .mockResolvedValue(sessionOf({ name: "Ysolde", image: "04" }));
    const before = await mount("/", NEXT);
    await press(before, words.signIn.continueWith("apple"));
    await before.unmount();
    // A reload: the page and its memory are gone; only what the browser keeps is left.
    useConnectStore.setState({ request: null, nameDismissed: false });
    const after = await mount("/");
    try {
      expect(after.window()?.getAttribute("aria-label")).toBe("Apple");
      expect(after.container.textContent).toContain("Try Apple again");
      await after.type('input[autocomplete="one-time-code"]', "482913");
      await act(async () => {});
      expect(claim).toHaveBeenCalledWith("482913");
      expect(start).toHaveBeenCalledTimes(1);
      expect(after.window()).toBeNull();
      expect(after.where()).toBe(NEXT);
      expect(pendingSocialStart()).toBeNull();
    } finally {
      await after.unmount();
    }
  });

  it("ends a pending provider sign-in when it comes back failed, when Connect is closed, or once it is too old", async () => {
    useIdentitySessionStore.setState({ status: "anonymous", session: null });
    vi.spyOn(console, "error").mockImplementation(() => {});
    rememberSocialStart("google", NEXT);
    const failed = await mount("/?error=access_denied");
    try {
      await act(async () => {});
      expect(failed.window()?.getAttribute("aria-label")).toBe(words.app.signIn);
      expect(failed.container.textContent).toContain("Sign-in cancelled.");
      expect(pendingSocialStart()).toBeNull();
    } finally {
      await failed.unmount();
    }

    rememberSocialStart("google", NEXT);
    const closed = await mount("/");
    try {
      await act(async () => closed.query<HTMLButtonElement>('button[aria-label="Close"]')!.click());
      expect(closed.window()).toBeNull();
      expect(pendingSocialStart()).toBeNull();
    } finally {
      await closed.unmount();
    }

    rememberSocialStart("google", NEXT, Date.now() - 11 * 60_000);
    const old = await mount("/");
    try {
      expect(old.window()).toBeNull();
    } finally {
      await old.unmount();
    }
  });

  it("opens with the provider's refusal when a sign-in comes back failed, and takes it off the address", async () => {
    useIdentitySessionStore.setState({ status: "anonymous", session: null });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const ui = await mount("/season?tab=frontier&error=access_denied");
    try {
      await act(async () => {});
      expect(ui.window()?.getAttribute("aria-label")).toBe(words.app.signIn);
      expect(ui.container.textContent).toContain("Sign-in cancelled.");
      expect(ui.where()).toBe("/season?tab=frontier");
    } finally {
      await ui.unmount();
    }
  });

  it.each([
    { providers: [], buttons: [] },
    { providers: ["discord"], buttons: ["Continue with Discord"] },
    {
      providers: ["google", "apple", "discord", "twitter"],
      buttons: ["Continue with Google", "Continue with Apple", "Continue with Discord", "Continue with X"],
    },
  ] satisfies { providers: SocialProvider[]; buttons: string[] }[])(
    "offers exactly the configured providers, in the sheet's order: %j",
    async ({ providers, buttons }) => {
      useIdentitySessionStore.setState({ status: "anonymous", session: null });
      vi.spyOn(identityClient, "availableSignInProviders").mockResolvedValue(providers);
      const view = await mount("/");
      try {
        await view.ask();
        await act(async () => {});
        expect(providerButtons().map((button) => button.textContent)).toEqual(buttons);
        expect(view.query('input[autocomplete="email"]')).not.toBeNull();
        // Most visitors from a flyer are new: the one sheet says their first sign-in is their sign-up, whichever way in.
        expect(document.body.textContent).toContain(words.signIn.firstSignIn);
      } finally {
        await view.unmount();
      }
    },
  );

  it.each(["web", "play"] as const)("offers the configured providers in the %s channel", async (channel) => {
    app.channel = channel;
    useIdentitySessionStore.setState({ status: "anonymous", session: null });
    vi.spyOn(identityClient, "availableSignInProviders").mockResolvedValue(["google", "discord"]);
    const view = await mount("/");
    try {
      await view.ask();
      await act(async () => {});
      expect(providerButtons().map((button) => button.textContent)).toEqual([
        words.signIn.continueWith("google"),
        words.signIn.continueWith("discord"),
      ]);
    } finally {
      await view.unmount();
    }
  });

  it("signs in with an emailed code only inside the iOS app: no provider is offered, nor asked for", async () => {
    app.channel = "app-store";
    useIdentitySessionStore.setState({ status: "anonymous", session: null });
    const offered = vi
      .spyOn(identityClient, "availableSignInProviders")
      .mockResolvedValue(["google", "apple", "discord", "twitter"]);
    const send = vi.spyOn(identityClient, "sendSignInCode").mockResolvedValue(sentCode(600));
    const view = await mount("/");
    try {
      await view.ask();
      await act(async () => {});
      expect(offered).not.toHaveBeenCalled();
      expect(providerButtons()).toEqual([]);
      await view.type('input[autocomplete="email"]', "you@mail.test");
      await view.pressIn(words.signIn.sendCode);
      expect(send).toHaveBeenCalledWith("you@mail.test");
      expect(view.window()?.textContent).toContain("Code sent");
    } finally {
      await view.unmount();
    }
  });
});

describe("Connect with Discord on a phone", () => {
  const WEB =
    "https://discord.com/api/oauth2/authorize?scope=identify+email&response_type=code&client_id=42&redirect_uri=https%3A%2F%2Fid.test%2Fapi%2Fauth%2Fcallback%2Fdiscord&state=first&prompt=none";
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";
  const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36";

  /** An authorize answer the test lets through when it chooses, as a slow identity service would. */
  const slowAnswer = () => {
    let send!: (url: string) => void;
    let refuse!: (cause: Error) => void;
    const answer = new Promise<string>((resolve, reject) => {
      send = resolve;
      refuse = reject;
    });
    return {
      answer,
      send: (url: string) => act(async () => send(url)),
      fail: (cause: Error) => act(async () => refuse(cause)),
    };
  };
  const button = (label: string) =>
    [...document.body.querySelectorAll("button")].find((each) => each.textContent === label);
  const press = (label: string) => act(async () => button(label)!.click());
  const wait = (ms: number) => act(async () => vi.advanceTimersByTime(ms));
  const setVisibility = (state: DocumentVisibilityState) =>
    act(async () => {
      vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
      document.dispatchEvent(new Event("visibilitychange"));
    });

  /** Connect asked for on a phone, Discord offered: the window and what the page was sent to. */
  const openOn = async (userAgent: string, start: Promise<string> | string = WEB) => {
    useIdentitySessionStore.setState({ status: "anonymous", session: null });
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
    vi.spyOn(identityClient, "availableSignInProviders").mockResolvedValue(["google", "discord"]);
    vi.spyOn(identityClient, "getSession").mockResolvedValue(null);
    const asked = vi.spyOn(identityClient, "socialSignInUrl").mockImplementation(async () => start);
    const opened = vi.spyOn(pageNavigation, "open").mockImplementation(() => {});
    const ui = await mount("/", NEXT);
    await ui.ask();
    await act(async () => {});
    return { ui, asked, opened };
  };

  afterEach(() => vi.useRealTimers());

  it("asks for the address as soon as Discord is offered, so the tap opens the app inside itself, even after a slow answer", async () => {
    const slow = slowAnswer();
    const { ui, asked, opened } = await openOn(IPHONE, slow.answer);
    try {
      expect(asked.mock.calls).toEqual([["discord", NEXT]]);
      await slow.send(WEB);
      act(() => {
        button(words.signIn.continueWith("discord"))!.click();
        // Inside the tap itself: no wait between the press and the app's address.
        expect(opened.mock.calls).toEqual([[discordAppUrl(WEB)]]);
      });
      await act(async () => {});
      expect(asked).toHaveBeenCalledTimes(1);
      expect(pendingSocialStart()?.next).toBe(NEXT);
    } finally {
      await ui.unmount();
    }
  });

  it.each([
    ["an iPhone", IPHONE],
    ["Android", ANDROID],
  ])(
    "on %s the tap opens the app straight away over the screen it was on; the code step shows only once the page comes back",
    async (_, userAgent) => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
      const { ui, opened } = await openOn(userAgent);
      const codeBoxes = () => ui.query('input[autocomplete="one-time-code"]');
      try {
        await press(words.signIn.continueWith("discord"));
        expect(opened).toHaveBeenCalledTimes(1);
        expect(ui.window()?.getAttribute("aria-label")).toBe(words.app.signIn);
        expect(codeBoxes()).toBeNull();
        // Discord's button waits with the kit's spinner while the app comes up.
        expect(button(words.signIn.continueWith("discord"))).toBeUndefined();
        expect(button("Opening Discord…")?.disabled).toBe(true);
        expect(button("Opening Discord…")?.getAttribute("aria-busy")).toBe("true");
        expect(button(words.signIn.continueWith("google"))?.disabled).toBe(false);

        // In the Discord app: the page behind it is hidden, then the player comes back without a sign-in here.
        await setVisibility("hidden");
        expect(codeBoxes()).toBeNull();
        await setVisibility("visible");
        expect(ui.window()?.getAttribute("aria-label")).toBe("Discord");
        expect(ui.container.textContent).toContain(words.signIn.handoff("discord"));
        expect(codeBoxes()).not.toBeNull();
        expect(button("Try Discord again")).toBeDefined();
        expect(button(words.signIn.continueInBrowser)).toBeDefined();
        expect(button("Opening Discord…")).toBeUndefined();
        expect(opened).toHaveBeenCalledTimes(1);
      } finally {
        await ui.unmount();
      }
    },
  );

  it("while the address is on its way Discord waits, the answer opens nothing by itself, and the next tap opens the app inside itself", async () => {
    const slow = slowAnswer();
    const { ui, asked, opened } = await openOn(ANDROID, slow.answer);
    try {
      expect(button("Preparing…")?.disabled).toBe(true);
      await press("Preparing…");
      await slow.send(WEB);
      expect(opened).not.toHaveBeenCalled();
      expect(pendingSocialStart()).toBeNull();
      expect(button(words.signIn.continueWith("discord"))?.disabled).toBe(false);
      act(() => {
        button(words.signIn.continueWith("discord"))!.click();
        expect(opened.mock.calls).toEqual([[discordAndroidIntent(WEB)]]);
      });
      expect(asked).toHaveBeenCalledTimes(1);
    } finally {
      await ui.unmount();
    }
  });

  it("after a refused ask, a tap asks again and opens nothing; the tap after the answer opens the app inside itself", async () => {
    const slow = slowAnswer();
    const { ui, asked, opened } = await openOn(ANDROID, slow.answer);
    try {
      await slow.fail(new IdentityRequestError(503, "unavailable"));
      asked.mockImplementation(async () => WEB);
      await press(words.signIn.continueWith("discord"));
      expect(asked).toHaveBeenCalledTimes(2);
      expect(opened).not.toHaveBeenCalled();
      act(() => {
        button(words.signIn.continueWith("discord"))!.click();
        expect(opened.mock.calls).toEqual([[discordAndroidIntent(WEB)]]);
      });
      expect(asked).toHaveBeenCalledTimes(2);
    } finally {
      await ui.unmount();
    }
  });

  it("on the Discord step, an address grown too old is asked again by Try Discord again, and only the next tap opens it", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    const { ui, asked, opened } = await openOn(ANDROID);
    const LATER = WEB.replace("state=first", "state=later");
    try {
      await press(words.signIn.continueWith("discord"));
      await setVisibility("hidden");
      await setVisibility("visible");
      await wait(8 * 60_000);
      asked.mockImplementation(async () => LATER);
      await press("Try Discord again");
      expect(asked).toHaveBeenCalledTimes(2);
      expect(opened.mock.calls).toEqual([[discordAndroidIntent(WEB)]]);
      act(() => {
        button("Try Discord again")!.click();
        expect(opened.mock.calls).toEqual([[discordAndroidIntent(WEB)], [discordAndroidIntent(LATER)]]);
      });
    } finally {
      await ui.unmount();
    }
  });

  it("closing Connect before the iPhone's wait ends opens nothing more", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const { ui, opened } = await openOn(IPHONE);
    try {
      await press(words.signIn.continueWith("discord"));
      await wait(APP_WAIT_MS - 1);
      await act(async () => ui.query<HTMLButtonElement>('button[aria-label="Close"]')!.click());
      expect(ui.window()).toBeNull();
      await wait(APP_WAIT_MS * 4);
      expect(opened.mock.calls).toEqual([[discordAppUrl(WEB)]]);
      expect(pendingSocialStart()).toBeNull();
    } finally {
      await ui.unmount();
    }
  });

  it("an iPhone with no app to take it waits on Discord's busy button, then opens the website on Discord's step", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const { ui, asked, opened } = await openOn(IPHONE);
    try {
      await press(words.signIn.continueWith("discord"));
      await wait(1000);
      // The busy button takes no second tap.
      await press("Opening Discord…");
      await wait(APP_WAIT_MS - 1001);
      expect(opened.mock.calls).toEqual([[discordAppUrl(WEB)]]);
      expect(ui.window()?.getAttribute("aria-label")).toBe(words.app.signIn);
      await wait(1);
      expect(opened.mock.calls).toEqual([[discordAppUrl(WEB)], [WEB]]);
      // As every provider's website: its step at once, for a home-screen app whose Safari view leaves the page in front.
      expect(ui.window()?.getAttribute("aria-label")).toBe("Discord");
      expect(ui.query('input[autocomplete="one-time-code"]')).not.toBeNull();
      expect(button("Opening Discord…")).toBeUndefined();
      await wait(APP_WAIT_MS * 4);
      expect(opened).toHaveBeenCalledTimes(2);
      expect(asked).toHaveBeenCalledTimes(1);
      expect(pendingSocialStart()?.next).toBe(NEXT);
    } finally {
      await ui.unmount();
    }
  });

  it("closing Connect while a provider's address is still on its way opens nothing when it comes", async () => {
    const slow = slowAnswer();
    // A computer asks at the tap, as it always has; every provider's website goes the same way.
    useIdentitySessionStore.setState({ status: "anonymous", session: null });
    vi.spyOn(identityClient, "availableSignInProviders").mockResolvedValue(["google", "discord"]);
    const asked = vi.spyOn(identityClient, "socialSignInUrl").mockReturnValue(slow.answer);
    const opened = vi.spyOn(pageNavigation, "open").mockImplementation(() => {});
    const ui = await mount("/", NEXT);
    try {
      await ui.ask();
      await act(async () => {});
      expect(asked).not.toHaveBeenCalled();
      await press(words.signIn.continueWith("google"));
      expect(asked).toHaveBeenCalledTimes(1);
      await act(async () => ui.query<HTMLButtonElement>('button[aria-label="Close"]')!.click());
      await slow.send(WEB);
      expect(opened).not.toHaveBeenCalled();
      expect(pendingSocialStart()).toBeNull();
      expect(ui.window()).toBeNull();
    } finally {
      await ui.unmount();
    }
  });

  it("an iPhone that left and came back without Discord stays on the step, and Continue in browser opens the same attempt", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const { ui, asked, opened } = await openOn(IPHONE);
    try {
      await press(words.signIn.continueWith("discord"));
      await setVisibility("hidden");
      await setVisibility("visible");
      await wait(APP_WAIT_MS * 4);
      expect(opened.mock.calls).toEqual([[discordAppUrl(WEB)]]);
      expect(ui.window()?.getAttribute("aria-label")).toBe("Discord");
      expect(ui.query('input[autocomplete="one-time-code"]')).not.toBeNull();

      await press(words.signIn.continueInBrowser);
      expect(opened.mock.calls).toEqual([[discordAppUrl(WEB)], [WEB]]);
      expect(asked).toHaveBeenCalledTimes(1);
      expect(pendingSocialStart()?.next).toBe(NEXT);
    } finally {
      await ui.unmount();
    }
  });

  it("choosing another provider during the iPhone's wait stops Discord's website", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const GOOGLE = "https://accounts.google.test/o/oauth2/auth?state=g";
    const google = slowAnswer();
    const { ui, asked, opened } = await openOn(IPHONE);
    asked.mockImplementation(async (provider) => (provider === "google" ? google.answer : WEB));
    try {
      await press(words.signIn.continueWith("discord"));
      await wait(1000);
      // Google's address takes longer than the iPhone's wait has left.
      await press(words.signIn.continueWith("google"));
      expect(button("Opening Discord…")).toBeUndefined();
      expect(button(words.signIn.continueWith("discord"))).toBeDefined();
      await wait(APP_WAIT_MS * 4);
      expect(opened.mock.calls).toEqual([[discordAppUrl(WEB)]]);
      await google.send(GOOGLE);
      expect(opened.mock.calls).toEqual([[discordAppUrl(WEB)], [GOOGLE]]);
      expect(pendingSocialStart()?.provider).toBe("google");
    } finally {
      await ui.unmount();
    }
  });

  /** An emailed code asked for, the identity Worker's answer coming at once or when the test lets it through. */
  const emailAnswer = (held: boolean) => {
    let send!: () => void;
    const answer = new Promise<ReturnType<typeof sentCode>>((resolve) => (send = () => resolve(sentCode(300))));
    vi.spyOn(identityClient, "sendSignInCode").mockImplementation(async () => (held ? answer : sentCode(300)));
    return { send: () => act(async () => send()) };
  };
  const sendCode = async (ui: Awaited<ReturnType<typeof mount>>) => {
    await ui.pressIn(words.signIn.sendCode);
  };

  it.each([
    ["answers at once", false],
    ["answers after the iPhone's wait", true],
  ])(
    "an emailed code chosen while the Discord app opens ends Discord's sign-in: the Worker %s, and the code step stays",
    async (_, held) => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
      const email = emailAnswer(held);
      const { ui, asked, opened } = await openOn(IPHONE);
      try {
        await ui.type('input[autocomplete="email"]', "you@mail.test");
        await press(words.signIn.continueWith("discord"));
        await sendCode(ui);
        await wait(APP_WAIT_MS * 4);
        if (held) await email.send();
        expect(opened.mock.calls).toEqual([[discordAppUrl(WEB)]]);
        expect(ui.window()?.getAttribute("aria-label")).toBe("Code sent");
        expect(ui.container.textContent).toContain("you@mail.test");
        expect(ui.container.textContent).not.toContain("Finished with Discord");
        expect(pendingSocialStart()).toBeNull();
        // Discord's address is not asked for again for a sign-in the player left.
        expect(asked).toHaveBeenCalledTimes(1);
      } finally {
        await ui.unmount();
      }
    },
  );

  it("coming back to the page while the chosen email code is on its way never brings Discord's step back", async () => {
    const email = emailAnswer(true);
    const { ui, asked, opened } = await openOn(ANDROID);
    try {
      await ui.type('input[autocomplete="email"]', "you@mail.test");
      await press(words.signIn.continueWith("discord"));
      await sendCode(ui);
      expect(button("Opening Discord…")).toBeUndefined();
      expect(button(words.signIn.continueWith("discord"))).toBeDefined();
      await setVisibility("hidden");
      await setVisibility("visible");
      expect(ui.window()?.getAttribute("aria-label")).toBe(words.app.signIn);
      expect(ui.container.textContent).not.toContain("Finished with Discord");
      await email.send();
      expect(ui.window()?.getAttribute("aria-label")).toBe("Code sent");
      await setVisibility("hidden");
      await setVisibility("visible");
      expect(ui.window()?.getAttribute("aria-label")).toBe("Code sent");
      expect(opened.mock.calls).toEqual([[discordAndroidIntent(WEB)]]);
      expect(pendingSocialStart()).toBeNull();
      expect(asked).toHaveBeenCalledTimes(1);
    } finally {
      await ui.unmount();
    }
  });

  it("on Android, Continue in browser opens the website of the attempt the app was handed", async () => {
    const { ui, asked, opened } = await openOn(ANDROID);
    try {
      await press(words.signIn.continueWith("discord"));
      await setVisibility("hidden");
      await setVisibility("visible");
      await press(words.signIn.continueInBrowser);
      expect(opened.mock.calls).toEqual([[discordAndroidIntent(WEB)], [WEB]]);
      expect(asked).toHaveBeenCalledTimes(1);
    } finally {
      await ui.unmount();
    }
  });

  it("on a phone, another provider still opens its own website, asked for at its tap", async () => {
    const GOOGLE = "https://accounts.google.test/o/oauth2/auth?state=g";
    const { ui, asked, opened } = await openOn(ANDROID);
    asked.mockImplementation(async (provider) => (provider === "google" ? GOOGLE : WEB));
    try {
      await press(words.signIn.continueWith("google"));
      expect(asked.mock.calls).toEqual([
        ["discord", NEXT],
        ["google", NEXT],
      ]);
      expect(opened.mock.calls).toEqual([[GOOGLE]]);
      expect(ui.window()?.getAttribute("aria-label")).toBe("Google");
      expect(button(words.signIn.continueInBrowser)).toBeUndefined();
      expect(pendingSocialStart()?.provider).toBe("google");
    } finally {
      await ui.unmount();
    }
  });

  it("an idle start screen asks for Discord's address again before it grows old, and the tap opens the new one", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    const { ui, asked, opened } = await openOn(ANDROID);
    const RENEWED = WEB.replace("state=first", "state=renewed");
    asked.mockImplementation(async () => RENEWED);
    try {
      await wait(8 * 60_000);
      expect(asked.mock.calls).toEqual([
        ["discord", NEXT],
        ["discord", NEXT],
      ]);
      act(() => {
        button(words.signIn.continueWith("discord"))!.click();
        expect(opened.mock.calls).toEqual([[discordAndroidIntent(RENEWED)]]);
      });
    } finally {
      await ui.unmount();
    }
  });

  it("Discord's renewal never replaces the provider the player chose: Google asked just before it still opens, once", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    const GOOGLE = "https://accounts.google.test/o/oauth2/auth?state=g";
    const google = slowAnswer();
    const { ui, asked, opened } = await openOn(ANDROID);
    asked.mockImplementation(async (provider) => (provider === "google" ? google.answer : WEB));
    try {
      await wait(8 * 60_000 - 1000);
      await press(words.signIn.continueWith("google"));
      await wait(2000);
      await google.send(GOOGLE);
      expect(asked.mock.calls).toEqual([
        ["discord", NEXT],
        ["google", NEXT],
      ]);
      expect(opened.mock.calls).toEqual([[GOOGLE]]);
      expect(pendingSocialStart()?.provider).toBe("google");
      expect(ui.window()?.getAttribute("aria-label")).toBe("Google");
    } finally {
      await ui.unmount();
    }
  });

  it("a computer opens the identity service's address as it is, with no browser choice to add", async () => {
    useIdentitySessionStore.setState({ status: "anonymous", session: null });
    vi.spyOn(identityClient, "availableSignInProviders").mockResolvedValue(["google", "discord"]);
    vi.spyOn(identityClient, "socialSignInUrl").mockResolvedValue(WEB);
    const opened = vi.spyOn(pageNavigation, "open").mockImplementation(() => {});
    const ui = await mount("/", NEXT);
    try {
      await ui.ask();
      await act(async () => {});
      await press(words.signIn.continueWith("discord"));
      expect(opened.mock.calls).toEqual([[WEB]]);
      expect(button(words.signIn.continueInBrowser)).toBeUndefined();
    } finally {
      await ui.unmount();
    }
  });

  it("opens Connect immediately on an explicit request while session is unsettled, while holding background OAuth resume until settled", async () => {
    let answerRead: (session: Session | null) => void = () => {};
    vi.spyOn(identityClient, "getSession").mockImplementation(() => new Promise((resolve) => (answerRead = resolve)));
    vi.spyOn(identityClient, "availableSignInProviders").mockResolvedValue(["discord"]);
    useIdentitySessionStore.setState({ status: "loading", session: null });
    rememberSocialStart("discord", NEXT);
    const ui = await mount("/", NEXT);
    try {
      expect(ui.window()).toBeNull();
      await ui.ask();
      expect(ui.window()?.getAttribute("aria-label")).toBe("Discord");
      await act(async () => {
        useConnectStore.getState().close();
      });
      expect(ui.window()).toBeNull();
      await act(async () => {
        useIdentitySessionStore.getState().applySession(null);
      });
      expect(ui.window()?.getAttribute("aria-label")).toBe("Discord");
    } finally {
      answerRead(null);
      await ui.unmount();
    }
  });
});

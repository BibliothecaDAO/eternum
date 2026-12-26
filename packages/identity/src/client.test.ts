import { describe, expect, it, vi } from "vitest";

import { createIdentityClient, IdentityInvalidResponse, IdentityRequestError } from "./client";
import { PURCHASE_RAILS } from "./revenue";
import { encodeFirstTouch, FIRST_TOUCH_HEADER } from "./first-touch";

describe("identity client", () => {
  it("uses the credentialed identity transport for preference reads and conditional saves", async () => {
    const preferences = { owner: "0x1", choices: { mention: false }, revision: 2 };
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => Response.json(preferences));
    const client = createIdentityClient({ apiUrl: "https://realms.test/api", fetch });
    expect(await client.getNotificationPreferences()).toEqual(preferences);
    expect(fetch.mock.calls[0]).toEqual([
      "https://realms.test/api/notifications/preferences",
      expect.objectContaining({ credentials: "include", cache: "no-store", method: "GET" }),
    ]);
    await client.saveNotificationPreferences({ owner: "0x1", choices: { mention: false }, revision: 1 });
    expect(fetch.mock.calls[1]?.[1]).toMatchObject({
      credentials: "include",
      method: "POST",
      body: JSON.stringify({ owner: "0x1", choices: { mention: false }, revision: 1 }),
    });
    fetch.mockResolvedValueOnce(Response.json({ error: "preference_conflict" }, { status: 409 }));
    await expect(client.saveNotificationPreferences({ owner: "0x1", choices: {}, revision: 1 })).rejects.toThrow(
      "another device",
    );
  });
  it("gives every request a deadline, so one that never answers fails and can be tried again", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => Response.json({ wallet: null }));
    const client = createIdentityClient({ apiUrl: "https://realms.test/api", fetch });
    await client.readDefaultWallet();
    expect(fetch.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    await client
      .saveNotificationPreferences({ owner: "0x1", choices: { mention: false }, revision: 1 })
      .catch(() => undefined);
    expect(fetch.mock.calls[1]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });
  it("signs the server nonce and returns the resulting session", async () => {
    const session = {
      session: { id: "session-1", expiresAt: "2026-08-26T00:00:00.000Z", userId: "0x123" },
      user: { id: "0x123", realmsId: "0x123", name: "0x123", email: "0x123@realms.test" },
    };
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json({ nonce: "nonce-1" }))
      .mockResolvedValueOnce(Response.json({ token: "token-1" }))
      .mockResolvedValueOnce(Response.json(session));
    const signTypedData = vi.fn().mockResolvedValue(["0x1", "0x2"]);
    const client = createIdentityClient({ apiUrl: "https://realms.test/api", fetch });

    await expect(
      client.signIn({
        address: "0x123",
        chainId: "SN_MAIN",
        domain: "realms.test",
        uri: "https://realms.test",
        signTypedData,
      }),
    ).resolves.toEqual(session);

    expect(signTypedData).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(fetch.mock.calls[0]?.[0]).toBe("https://realms.test/api/auth/siws/nonce");
    expect(fetch.mock.calls[0]?.[1]).toMatchObject({ credentials: "include", method: "POST" });
  });

  it("posts the sign-out with credentials so the play client can end the session", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({ success: true }));
    const client = createIdentityClient({ apiUrl: "https://realms.test/api", fetch });

    await expect(client.signOut()).resolves.toBeUndefined();

    expect(fetch.mock.calls[0]?.[0]).toBe("https://realms.test/api/auth/sign-out");
    expect(fetch.mock.calls[0]?.[1]).toMatchObject({ credentials: "include", method: "POST" });
  });

  it("returns null when no session exists", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response(null, { status: 401 }));
    const client = createIdentityClient({ apiUrl: "https://realms.test/api", fetch });

    await expect(client.getSession()).resolves.toBeNull();
  });

  it("carries the browser's first touch on every session read, the one a code sign-in makes among them", async () => {
    const touch = encodeFirstTouch({ referrerHost: "t.co", tags: { utm_source: "x" }, channel: "web", at: 1 });
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(null, { status: 401 }));
    const touched = createIdentityClient({ apiUrl: "https://realms.test/api", fetch, firstTouch: () => touch });
    const plain = createIdentityClient({ apiUrl: "https://realms.test/api", fetch });

    fetch.mockResolvedValueOnce(Response.json({ status: true }));
    await touched.signInWithCode("player@realms.test", "123456").catch(() => undefined);
    await touched.getSession();
    await plain.getSession();

    const sessionReads = fetch.mock.calls.filter(([url]) => String(url).endsWith("/auth/get-session"));
    expect(sessionReads.map(([, init]) => new Headers(init?.headers).get(FIRST_TOUCH_HEADER))).toEqual([
      touch,
      touch,
      null,
    ]);
  });
});

it("uses credentialed identity routes for push setup and a device capability for post-logout revocation", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => Response.json({ enabled: false }));
  const client = createIdentityClient({ apiUrl: "https://realms.test/api", fetch });
  await client.getPushConfiguration();
  expect(fetch.mock.calls.at(-1)?.[0]).toBe("https://realms.test/api/notifications/push/config");
  const id = "11111111-1111-4111-8111-111111111111";
  const registration = {
    owner: "0x1",
    id,
    token: id,
    subscription: { endpoint: "https://web.push.apple.com/test", keys: { p256dh: "key", auth: "secret" } },
  };
  fetch.mockResolvedValueOnce(Response.json({ id }));
  await client.registerPushSubscription(registration);
  expect(fetch.mock.calls.at(-1)).toEqual([
    "https://realms.test/api/notifications/push/subscribe",
    expect.objectContaining({ method: "POST", credentials: "include", body: JSON.stringify(registration) }),
  ]);
  fetch.mockResolvedValueOnce(Response.json({ registered: true, gameAlerts: true, directMessages: true }));
  await client.getPushSubscriptionStatus("0x1", id);
  expect(fetch.mock.calls.at(-1)?.[0]).toBe("https://realms.test/api/notifications/push/status");
  fetch.mockResolvedValueOnce(Response.json({ foreground: true }));
  await client.setPushGameForeground("0x1", id, true, "Asia/Kolkata");
  expect(fetch.mock.calls.at(-1)).toEqual([
    "https://realms.test/api/notifications/push/foreground",
    expect.objectContaining({
      method: "POST",
      keepalive: true,
      body: JSON.stringify({ owner: "0x1", id, foreground: true, timeZone: "Asia/Kolkata" }),
    }),
  ]);
  fetch.mockResolvedValueOnce(Response.json({ status: "accepted" }));
  await client.sendAlertsOn("0x1", id);
  expect(fetch.mock.calls.at(-1)).toEqual([
    "https://realms.test/api/notifications/push/alerts-on",
    expect.objectContaining({ method: "POST", body: JSON.stringify({ owner: "0x1", id }) }),
  ]);
  fetch.mockResolvedValueOnce(Response.json({ revoked: true }));
  await client.revokePushSubscription(id, id);
  expect(fetch.mock.calls.at(-1)?.[1]?.body).toBe(JSON.stringify({ id, token: id }));
  expect(fetch.mock.calls.at(-1)?.[0]).toBe("https://realms.test/api/notifications/push/revoke");
});

it("bounds a stalled push request with an abort signal", async () => {
  const controller = new AbortController();
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
  try {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason), { once: true });
        }),
    );
    const client = createIdentityClient({ apiUrl: "https://realms.test/api", fetch });
    const request = client.getPushSubscriptionStatus("0x1", "device");
    const rejected = expect(request).rejects.toMatchObject({
      _tag: "IdentityUnavailable",
      cause: new Error("Timed out"),
    });
    expect(timeout).toHaveBeenCalledWith(10_000);
    controller.abort(new Error("Timed out"));
    await rejected;
  } finally {
    timeout.mockRestore();
  }
});

it("bounds a stalled guardian approval, the account join's write, with an abort signal", async () => {
  const controller = new AbortController();
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
  try {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason), { once: true });
        }),
    );
    const client = createIdentityClient({ apiUrl: "https://realms.test/api", fetch });
    const change = { chainId: "0x1", account: "0x2", action: "ADD" as const, deviceKey: "0x3", counter: 1 };
    const approval = client.approveDeviceChange(change);
    const rejected = expect(approval).rejects.toMatchObject({
      _tag: "IdentityUnavailable",
      cause: new Error("Timed out"),
    });
    expect(timeout).toHaveBeenCalledWith(30_000);
    controller.abort(new Error("Timed out"));
    await rejected;
  } finally {
    timeout.mockRestore();
  }
});

it("reads the account's invite with its Aspect, with none, or with one not known now, and throws a refusal", async () => {
  const before = { code: "INVT2345", aspect: null };
  const invite = { code: "INVT2345", aspect: 2 };
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(Response.json(before))
    .mockResolvedValueOnce(Response.json(invite))
    .mockResolvedValueOnce(Response.json({ code: "INVT2345" }))
    .mockResolvedValueOnce(Response.json({ error: "unauthorized" }, { status: 401 }));
  const client = createIdentityClient({ apiUrl: "https://realms.test/api", fetch });

  await expect(client.createInvite()).resolves.toEqual(before);
  await expect(client.createInvite()).resolves.toEqual(invite);
  await expect(client.createInvite()).resolves.toEqual({ code: "INVT2345" });
  await expect(client.createInvite()).rejects.toMatchObject({ status: 401, code: "unauthorized" });
  expect(fetch).toHaveBeenCalledWith(
    "https://realms.test/api/shares/invite",
    expect.objectContaining({ method: "POST" }),
  );
});

it("returns the service's code expiry to the device", async () => {
  const expiry = { success: true, expires_at: 1800000300.125 };
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json(expiry));
  const client = createIdentityClient({ apiUrl: "https://realms.test/api", fetch });
  expect(await client.sendSignInCode("lord@realms.test")).toEqual(expiry);
});

it("binds wallet links to the server's Realms id and carries the email code for link and unlink", async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(Response.json({ nonce: "nonce-1", realmsId: "0xabc" }))
    .mockResolvedValueOnce(Response.json({ address: "0x123" }))
    .mockResolvedValueOnce(Response.json({ address: null }));
  const signTypedData = vi.fn().mockResolvedValue(["0x1", "0x2"]);
  const client = createIdentityClient({ apiUrl: "https://realms.test/api", fetch });
  await client.linkWallet({
    address: "0x123",
    chainId: "SN_MAIN",
    domain: "realms.test",
    uri: "https://realms.test",
    signTypedData,
    code: "123456",
  });
  expect(signTypedData.mock.calls[0]![0].message.statement).toBe("Link this payout wallet to Realms account 0xabc");
  expect(JSON.parse(String(fetch.mock.calls[1]![1]!.body))).toMatchObject({ otp: "123456" });
  await client.unlinkWallet("654321");
  expect(JSON.parse(String(fetch.mock.calls[2]![1]!.body))).toEqual({ otp: "654321" });
});

it("deletes the account with its emailed code, and keeps a wrong code's refusal typed", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(Response.json({ deleted: true }));
  const client = createIdentityClient({ apiUrl: "https://realms.test/api", fetch });
  await client.deleteAccount("123456");
  expect(fetch.mock.calls[0]).toMatchObject([
    "https://realms.test/api/account",
    { credentials: "include", method: "DELETE", body: JSON.stringify({ otp: "123456" }) },
  ]);
  fetch.mockResolvedValueOnce(Response.json({ code: "INVALID_OTP", message: "Invalid OTP" }, { status: 400 }));
  await expect(client.deleteAccount("654321")).rejects.toMatchObject({ status: 400, code: "INVALID_OTP" });
});

it("carries deployment data alongside the account-bound SIWS signature and email code when linking", async () => {
  const deployment = { classHash: "0x1", salt: "0x2", constructorCalldata: ["0x3"] };
  const requests: { url: string; body: unknown }[] = [];
  const client = createIdentityClient({
    apiUrl: "/api",
    fetch: async (url, init) => {
      const body = JSON.parse(String(init?.body));
      requests.push({ url, body });
      return Response.json(url.endsWith("/nonce") ? { nonce: "n", realmsId: "0x2" } : { address: "0x123" });
    },
  });
  await client.linkWallet({
    address: "0x123",
    chainId: "SN_MAIN",
    domain: "play.realms.party",
    uri: "https://play.realms.party",
    code: "123456",
    deployment,
    signTypedData: async () => ["1", "2"],
  });
  expect(requests.at(-1)?.body).toMatchObject({ address: "0x123", signature: ["1", "2"], otp: "123456", deployment });
});

describe("decoded identity boundary", () => {
  it.each([
    null,
    {
      session: { id: "s", userId: "u", expiresAt: "2026-10-14T00:00:00Z" },
      user: { id: "u", realmsId: "0x1", name: "name", email: "a@b.test", image: null, emailVerified: true },
    },
  ])("preserves a valid session response", async (session) => {
    const client = createIdentityClient({ apiUrl: "/api", fetch: async () => Response.json(session) });
    expect(await client.getSession()).toEqual(session);
  });
  it.each([
    {},
    { user: {} },
    { session: null, user: null },
    { session: { id: "s", userId: "u", expiresAt: 123 }, user: {} },
  ])("rejects malformed sessions instead of signing out", async (payload) => {
    const client = createIdentityClient({ apiUrl: "/api", fetch: async () => Response.json(payload) });
    await expect(client.getSession()).rejects.toBeInstanceOf(IdentityInvalidResponse);
  });
  it("keeps transport, HTTP failure, invalid JSON, and anonymous separate", async () => {
    const cause = new TypeError("offline");
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockRejectedValueOnce(cause)
      .mockResolvedValueOnce(Response.json({ error: "unavailable" }, { status: 503 }))
      .mockResolvedValueOnce(new Response("bad json"))
      .mockResolvedValueOnce(new Response(null, { status: 401 }));
    const client = createIdentityClient({ apiUrl: "/api", fetch });
    await expect(client.getSession()).rejects.toMatchObject({ _tag: "IdentityUnavailable", cause });
    await expect(client.getSession()).rejects.toMatchObject({
      _tag: "IdentityRequestError",
      status: 503,
      code: "unavailable",
    });
    await expect(client.getSession()).rejects.toBeInstanceOf(IdentityInvalidResponse);
    expect(await client.getSession()).toBeNull();
  });
  it("keeps refusals typed even with malformed error bodies", async () => {
    const client = createIdentityClient({
      apiUrl: "/api",
      fetch: async () => new Response("proxy failure", { status: 502 }),
    });
    await expect(client.updateUser({ name: "name" })).rejects.toMatchObject({
      _tag: "IdentityRequestError",
      status: 502,
      code: undefined,
    });
    await expect(client.signOut()).rejects.toBeInstanceOf(IdentityRequestError);
  });
  it("does not call the signer or link route when a linking nonce lacks the account id", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({ nonce: "n" }));
    const signTypedData = vi.fn();
    const client = createIdentityClient({ apiUrl: "/api", fetch });
    await expect(
      client.linkWallet({
        code: "123456",
        address: "0x1",
        chainId: "SN_MAIN",
        domain: "test",
        uri: "https://test",
        signTypedData,
      }),
    ).rejects.toBeInstanceOf(IdentityInvalidResponse);
    expect(signTypedData).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("lists the offered sign-in providers in the sheet's order, and refuses one it does not know", async () => {
    const answering = (providers: string[]) =>
      createIdentityClient({ apiUrl: "/api", fetch: async () => Response.json({ providers }) });
    expect(await answering(["twitter", "discord", "google"]).availableSignInProviders()).toEqual([
      "discord",
      "google",
      "twitter",
    ]);
    expect(await answering([]).availableSignInProviders()).toEqual([]);
    await expect(answering(["facebook"]).availableSignInProviders()).rejects.toBeInstanceOf(IdentityInvalidResponse);
  });
  it("starts a provider's sign-in with that provider and the page to come back to", async () => {
    const fetch = vi.fn(async () => Response.json({ url: "https://accounts.google.com/o/oauth2/auth?state=s" }));
    const client = createIdentityClient({ apiUrl: "/api", fetch });
    expect(await client.socialSignInUrl("apple", "/play")).toBe("https://accounts.google.com/o/oauth2/auth?state=s");
    expect(JSON.parse(String((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toEqual({
      provider: "apple",
      callbackURL: "/play",
      errorCallbackURL: "/play",
    });
  });
  it.each([
    "getPushConfiguration",
    "getNotificationPreferences",
    "availableSignInProviders",
    "listSignInProviders",
    "shopPaymentMethods",
  ] as const)("rejects invalid %s data", async (method) => {
    const client = createIdentityClient({ apiUrl: "/api", fetch: async () => Response.json({}) });
    await expect(client[method]()).rejects.toBeInstanceOf(IdentityInvalidResponse);
  });

  it("reads payment methods, Ethereum LORDS quotes/payments, and Stripe payment intents", async () => {
    const methods = {
      starknet: true,
      evm: {
        chainId: 1 as const,
        tokens: [{ key: "lords" as const, symbol: "LORDS", decimals: 18 }],
        privyAppId: "privy-app",
      },
      stripe: { publishableKey: "pk_test_123" },
      layerswap: { families: ["evm" as const, "solana" as const], privyAppId: "privy-app" },
    };
    const externalQuote = {
      fragments: 500,
      cents: 500,
      quote: {
        id: "q-ext",
        rail: "evm" as const,
        chainId: 1,
        token: "0x686f2404e77Ab0d9070a46cdfb0B7feCDD2318b0",
        symbol: "LORDS",
        decimals: 18,
        treasury: "0x7a57925fAbDD81fc3Ac7e858d45fe9C364ab7688",
        units: "250000000000000000000",
        memo: "11111111222243338444555555555555",
        expiresAt: 1_600,
      },
    };
    const stripeIntent = {
      intentId: "pi_123",
      clientSecret: "pi_123_secret_abc",
      fragments: 500,
      cents: 500,
    };
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json(methods))
      .mockResolvedValueOnce(Response.json(externalQuote))
      .mockResolvedValueOnce(Response.json({ state: "delivering" }))
      .mockResolvedValueOnce(Response.json({ state: "delivered", fragments: 500 }))
      .mockResolvedValueOnce(Response.json(stripeIntent))
      .mockResolvedValueOnce(Response.json({ state: "delivered", fragments: 500 }));
    const client = createIdentityClient({ apiUrl: "https://realms.test/api", fetch });
    expect(await client.shopPaymentMethods()).toEqual(methods);
    expect(
      await client.quoteExternalPayment({
        chainId: "0x1",
        gameId: 7,
        fragments: 500,
        rail: "evm",
        token: "lords",
        networkChainId: 1,
      }),
    ).toEqual(externalQuote);
    expect(await client.payExternalPayment("q-ext", "0x" + "aa".repeat(32))).toEqual({ state: "delivering" });
    expect(await client.externalQuoteStatus("q-ext")).toEqual({ state: "delivered", fragments: 500 });
    expect(await client.createStripeIntent({ chainId: "0x1", gameId: 7, fragments: 500 })).toEqual(stripeIntent);
    expect(await client.stripePayment("pi_123")).toEqual({ state: "delivered", fragments: 500 });
  });

  it("asks for a Layerswap quote by wallet family and address, reads its deposit actions, and posts a gasless deposit's signature", async () => {
    const signAction = {
      type: "sign" as const,
      network: { name: "BASE_MAINNET", chain_id: "8453" },
      typed_data: { primaryType: "ReceiveWithAuthorization" },
    };
    const transferAction = {
      type: "transfer" as const,
      network: { name: "ARBITRUM_MAINNET", chain_id: "42161" },
      to_address: "0x08b00ceee2fb66029b53d76110b19eeaabfd1e65",
      amount_in_base_units: "700000000000000",
      call_data: "0xc8d430a1",
      token: { contract: null, symbol: "ETH", decimals: 18 },
      fee_token: { symbol: "ETH" },
    };
    const quote = {
      fragments: 0,
      cents: 299,
      target: { kind: "pack" as const, packId: "expedition" },
      quote: {
        id: "q-ls",
        rail: "layerswap" as const,
        swapId: "swap-1",
        source: { network: "BASE_MAINNET", token: "USDC" },
        receiveUnits: "2900000",
        depositActions: [signAction, transferAction],
        expiresAt: 1_600,
      },
    };
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json(quote))
      .mockResolvedValueOnce(Response.json({ state: "awaiting" }));
    const client = createIdentityClient({ apiUrl: "https://realms.test/api", fetch });

    expect(
      await client.quoteLayerswapPayment({
        chainId: "0x1",
        gameId: 7,
        target: { kind: "pack", packId: "expedition" },
        family: "evm",
        sourceAddress: "0x2222222222222222222222222222222222222222",
        source: { network: "BASE_MAINNET", token: "USDC" },
      }),
    ).toEqual(quote);
    expect(await client.authorizeLayerswapDeposit("q-ls", "0x5c")).toEqual({ state: "awaiting" });
    const [[quoteUrl, quoteInit], [authorizeUrl, authorizeInit]] = fetch.mock.calls as [string, RequestInit][];
    expect(quoteUrl).toBe("https://realms.test/api/shop/external/quote");
    expect(JSON.parse(String(quoteInit.body))).toEqual({
      chain: "0x1",
      game: 7,
      target: { kind: "pack", packId: "expedition" },
      rail: "layerswap",
      family: "evm",
      sourceAddress: "0x2222222222222222222222222222222222222222",
      source: { network: "BASE_MAINNET", token: "USDC" },
    });
    expect(authorizeUrl).toBe("https://realms.test/api/shop/layerswap/authorize");
    expect(JSON.parse(String(authorizeInit.body))).toEqual({ quoteId: "q-ls", signature: "0x5c" });
  });

  it("lists the tokens a wallet can pay with, by wallet family and address, and refuses a token the shop does not name", async () => {
    const sources = [
      { rail: "layerswap", network: "BASE_MAINNET", token: "USDC", held: "12400000", decimals: 6, gasless: true },
      {
        rail: "evm",
        key: "lords",
        network: "ETHEREUM_MAINNET",
        token: "LORDS",
        held: "1",
        decimals: 18,
        gasless: false,
      },
    ];
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json({ sources }))
      .mockResolvedValueOnce(Response.json({ sources: [{ ...sources[0], token: "DOGE" }] }));
    const client = createIdentityClient({ apiUrl: "https://realms.test/api", fetch });
    const purchase = {
      chainId: "0x1",
      gameId: 7,
      fragments: 100,
      family: "evm",
      sourceAddress: "0x2222222222222222222222222222222222222222",
    } as const;

    expect(await client.walletSources(purchase)).toEqual(sources);
    const [[url, init]] = fetch.mock.calls as [string, RequestInit][];
    expect(url).toBe("https://realms.test/api/shop/external/sources");
    expect(JSON.parse(String(init.body))).toEqual({
      chain: "0x1",
      game: 7,
      fragments: 100,
      rail: "layerswap",
      family: "evm",
      sourceAddress: "0x2222222222222222222222222222222222222222",
    });
    await expect(client.walletSources(purchase)).rejects.toBeInstanceOf(IdentityInvalidResponse);
  });

  it("reads an account history holding a purchase paid on each rail, and refuses a rail it does not know", async () => {
    const history = {
      purchases: PURCHASE_RAILS.map((rail, index) => ({
        id: `paid-${rail}`,
        rail,
        target: { kind: "fragments", fragments: 100 },
        cents: 100,
        paidAt: 1_800_000_000 + index,
        refunded: false,
      })),
      credits: [],
      gifts: [
        { credit: "seal", chainId: "0x1", gameId: 7, past: false, reason: { kind: "friend", friend: null } },
        { credit: "00ab", chainId: null, gameId: null, past: true, reason: { kind: "label", label: "Giveaway" } },
        {
          credit: "00cd",
          chainId: "0x1",
          gameId: 7,
          past: false,
          reason: { kind: "friend", friend: "Mira" },
          fragments: { amount: 600, sentAt: 1_800_000_000 },
        },
      ],
      redeemed: [],
    };
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json(history))
      .mockResolvedValueOnce(
        Response.json({ ...history, purchases: [{ ...history.purchases[0], rail: "carrier-pigeon" }] }),
      );
    const client = createIdentityClient({ apiUrl: "https://realms.test/api", fetch });

    expect(await client.accountHistory()).toEqual(history);
    await expect(client.accountHistory()).rejects.toBeInstanceOf(IdentityInvalidResponse);
  });

  it("posts a partner check's proof and reads its verdict, and refuses a partner the game does not know", async () => {
    const tag = { wallet: "0x19e7e376e7c213b7e7e7e46cc70a5dd086daff2a", verifiedAt: 1_800_000_000 };
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json({ verdict: "verified", ...tag }))
      .mockResolvedValueOnce(Response.json({ verdict: "wallet_taken" }))
      .mockResolvedValueOnce(Response.json({ verdict: "unproven" }))
      .mockResolvedValueOnce(
        Response.json({ privyAppId: null, partners: [{ partner: "clash-of-coins", invited: true, tag }] }),
      )
      .mockResolvedValueOnce(
        Response.json({ privyAppId: null, partners: [{ partner: "other-game", invited: false, tag: null }] }),
      );
    const client = createIdentityClient({ apiUrl: "https://realms.test/api", fetch });

    expect(await client.checkPartnerWallet("clash-of-coins", { wallet: tag.wallet, signature: "0x01" })).toEqual({
      verdict: "verified",
      ...tag,
    });
    expect(fetch.mock.calls[0]?.[0]).toBe("https://realms.test/api/partners/clash-of-coins/check");
    expect(fetch.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ wallet: tag.wallet, signature: "0x01" }));
    expect(await client.checkPartnerWallet("clash-of-coins", { wallet: tag.wallet, signature: "0x01" })).toEqual({
      verdict: "wallet_taken",
    });
    expect(await client.checkPartnerWallet("clash-of-coins", { wallet: tag.wallet, signature: "0x01" })).toEqual({
      verdict: "unproven",
    });
    expect(await client.accountPartners()).toEqual({
      privyAppId: null,
      partners: [{ partner: "clash-of-coins", invited: true, tag }],
    });
    await expect(client.accountPartners()).rejects.toBeInstanceOf(IdentityInvalidResponse);
  });

  it("offers the pay tokens it knows, drops one a newer server lists, and refuses an EVM chain it does not pay on", async () => {
    const lords = { key: "lords" as const, symbol: "LORDS", decimals: 18 };
    const unknown = { key: "doge", symbol: "DOGE", decimals: 8 };
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        Response.json({
          starknet: true,
          evm: { chainId: 1, tokens: [unknown, lords], privyAppId: "privy-app" },
          stripe: null,
          layerswap: null,
        }),
      )
      .mockResolvedValueOnce(Response.json({ starknet: true, evm: { chainId: 8453 }, stripe: null, layerswap: null }));
    const client = createIdentityClient({ apiUrl: "https://realms.test/api", fetch });
    expect(await client.shopPaymentMethods()).toEqual({
      starknet: true,
      evm: { chainId: 1, tokens: [lords], privyAppId: "privy-app" },
      stripe: null,
      layerswap: null,
    });
    await expect(client.shopPaymentMethods()).rejects.toBeInstanceOf(IdentityInvalidResponse);
  });

  it("reads the signed-in buyer's gifted Seal codes with optional game filtering and no-store caching", async () => {
    const gifts = {
      gifts: [
        {
          eventId: "gift:0x1:7:1",
          chainId: "0x1",
          gameId: 7,
          purchaseId: "1",
          redeemed: false,
          redeemedAt: null,
          code: "CHAR-M234",
        },
        {
          eventId: "gift:0x1:7:2",
          chainId: "0x1",
          gameId: 7,
          purchaseId: "2",
          redeemed: true,
          redeemedAt: 1_795_856_000,
          code: null,
        },
      ],
    };
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => Response.json(gifts));
    const client = createIdentityClient({ apiUrl: "https://realms.test/api", fetch });

    expect(await client.giftedSealCodes()).toEqual(gifts);
    expect(fetch.mock.calls[0]).toEqual([
      "https://realms.test/api/seal-code/gifted",
      expect.objectContaining({ credentials: "include", cache: "no-store", method: "GET" }),
    ]);

    expect(await client.giftedSealCodes({ chainId: "0x1", gameId: 7 })).toEqual(gifts);
    expect(fetch.mock.calls[1]).toEqual([
      "https://realms.test/api/seal-code/gifted?chain=0x1&game=7",
      expect.objectContaining({ credentials: "include", cache: "no-store", method: "GET" }),
    ]);
  });
});

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { APP_ADDRESS, DOCS_ADDRESS, isRealmsSite, STAGING_ORIGIN } from "../../game/src/config/app-address";
import { allowsPermission, communityLinks, entryUrl, isReturn, navigation, userAgent } from "./policy";

test("the selected host always starts at the desktop root", () => {
  assert.equal(entryUrl([]).href, APP_ADDRESS + "/?channel=desktop");
  assert.equal(entryUrl(["--dev"]).href, STAGING_ORIGIN + "/?channel=desktop");
  assert.equal(entryUrl(["--dev"], APP_ADDRESS + "/").href, entryUrl([]).href);
  assert.equal(entryUrl([], STAGING_ORIGIN).href, entryUrl(["--dev"]).href);
});

test("loopback needs explicit opt-in and exact host, scheme and port", () => {
  for (const origin of ["http://localhost:3000", "https://127.0.0.1:5173"]) {
    assert.throws(() => entryUrl([], origin));
    const local = entryUrl(["--local"], origin);
    assert.equal(local.href, origin + "/?channel=desktop");
    assert.equal(navigation(origin + "/game", local.origin), "game");
  }
  for (const target of [
    "https://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost",
    "http://localhost:65536",
    APP_ADDRESS + ".evil.example",
    APP_ADDRESS + "/?channel=egs",
    APP_ADDRESS + "/login",
    "https://user@play.realms.party",
    "file:///tmp/game",
    "https://play.dev",
    "http://localhost:3000@evil.example",
  ])
    assert.throws(() => entryUrl(["--local"], target));
});

test("only the chosen game origin stays inside", () => {
  assert.equal(navigation(APP_ADDRESS + "/map#1", APP_ADDRESS), "game");
  assert.equal(navigation(STAGING_ORIGIN, APP_ADDRESS), "browser");
  assert.equal(navigation(APP_ADDRESS, STAGING_ORIGIN), "browser");
});

test("approved provider and browser links leave the game", () => {
  for (const host of ["accounts.google.com", "appleid.apple.com", "discord.com", "twitter.com", "x.com"]) {
    assert.equal(navigation("https://" + host + "/oauth2/authorize?state=abc", APP_ADDRESS), "browser");
  }
  for (const address of [
    DOCS_ADDRESS,
    "https://account.realms.world/",
    "https://status.realms.world/",
    "https://realms.market/",
  ]) {
    assert.equal(isRealmsSite(new URL(address)), true);
    assert.equal(navigation(address, APP_ADDRESS), "browser");
  }
  for (const link of communityLinks) assert.equal(navigation(link, APP_ADDRESS), "browser");
});

test("unknown hosts, credentials, other ports, nested origins and non-web schemes are denied", () => {
  for (const value of [
    "file:///etc/passwd",
    "javascript://x.com",
    "data:text/html,test",
    "blob:" + APP_ADDRESS + "/abc",
    "http://discord.com",
    "https://discord.com:8443",
    "https://discord.com.evil.example",
    "https://discord.com@evil.example",
    "https://user@discord.com",
    "https://example.org",
    "https://github.com/example",
    "https://status.realms.world.evil.example",
    "https://status.realms.world:9000",
    "realms://return",
    "//x.com",
    "",
    null,
    {},
    42,
  ])
    assert.equal(navigation(value, APP_ADDRESS), "deny");
});

test("only the literal wake URL is accepted", () => {
  assert.equal(isReturn("realms://return"), true);
  for (const value of [
    "realms://return/",
    "realms://return?token=x",
    "realms://return#x",
    "realms://return.evil",
    "realms://return/path",
    "realms://RETURN",
    "realms://return\n",
  ]) {
    assert.equal(isReturn(value), false);
  }
});

test("the Chromium agent keeps its identity and advertises the shell version", () => {
  assert.equal(userAgent("Chrome/140", "1.2.3"), "Chrome/140 RealmsDesktop/1.2.3");
});

test("only the chosen game can copy text and it cannot read the clipboard", () => {
  assert.equal(allowsPermission("clipboard-sanitized-write", APP_ADDRESS + "/game", APP_ADDRESS), true);
  assert.equal(allowsPermission("clipboard-sanitized-write", STAGING_ORIGIN, APP_ADDRESS), false);
  assert.equal(allowsPermission("clipboard-read", APP_ADDRESS, APP_ADDRESS), false);
  assert.equal(allowsPermission("media", APP_ADDRESS, APP_ADDRESS), false);
});

test("every HTTPS link in the shipped game has a desktop destination", () => {
  const root = "../game/src/";
  const destinations = new Set<string>();
  for (const file of readdirSync(root, { recursive: true, encoding: "utf8" })) {
    if (!/\.tsx?$/.test(file) || /(^|[/\\])(lab|testing)[/\\]|\.test[.-]/.test(file)) continue;
    const source = readFileSync(root + file, "utf8");
    for (const [, href] of source.matchAll(/["'](https:\/\/[^"'\s]+)["']/g)) destinations.add(href);
  }
  assert.ok(destinations.has(DOCS_ADDRESS));
  const nonLinks = new Set([APP_ADDRESS, STAGING_ORIGIN, "https://js.stripe.com/v3/", "https://realms.invalid"]);
  for (const href of destinations) {
    if (!nonLinks.has(href)) assert.equal(navigation(href, APP_ADDRESS), "browser", href);
  }
});

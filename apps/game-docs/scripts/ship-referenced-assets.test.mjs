import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const script = new URL("./ship-referenced-assets.mjs", import.meta.url);
/** The asset step, as the build runs it. */
const { localReferences } = await import(script.href);

test("every same-site link, image, video, srcset and CSS reference is read, relative ones against the page", () => {
  const html = `<img src="/images/a.png"><img srcset="/icons/b.webp 1x, /icons/c.webp 2x"><video poster="/v/p.jpg">
    <div style="background:url(&quot;/images/d.webp&quot;)"></div><a href="/frontier/expedition#start">x</a>
    <img src="https://example.com/e.png"><img src="/images/f%20g.png?v=1"><a href="/gifs/h.gif">gif</a>
    <img src="/images/loot-chests/Chest- Blitz - v4.png"><img src="/images/no-extension"><a href="../realm">up</a>
    <img src="pictures/i.png"><a href="mailto:x@y.z">m</a><a href="//cdn.example.com/j.png">c</a><img src="data:x">
    <a href="#section">here</a>`;
  assert.deepEqual([...localReferences(html, "blitz/realms/buildings/index.html")].sort(), [
    "/blitz/realms/buildings/",
    "/blitz/realms/buildings/pictures/i.png",
    "/blitz/realms/realm",
    "/frontier/expedition",
    "/gifs/h.gif",
    "/icons/b.webp",
    "/icons/c.webp",
    "/images/a.png",
    "/images/d.webp",
    "/images/f g.png",
    "/images/loot-chests/Chest- Blitz - v4.png",
    "/images/no-extension",
    "/v/p.jpg",
  ]);
});

/** Runs the step on a built site holding one page with this body. */
const run = (body, redirects = "", docsMediaFiles = []) => {
  const dist = mkdtempSync(join(tmpdir(), "docs-assets-"));
  const docsMedia = mkdtempSync(join(tmpdir(), "docs-media-check-"));
  try {
    mkdirSync(join(dist, "page"));
    writeFileSync(join(dist, "page", "index.html"), `<html><body>${body}</body></html>`);
    for (const rel of docsMediaFiles) {
      const target = join(docsMedia, rel);
      mkdirSync(join(target, ".."), { recursive: true });
      writeFileSync(target, "x");
    }
    const redirectsFile = join(dist, "..", `${dist.split("/").pop()}-redirects`);
    writeFileSync(redirectsFile, redirects);
    const result = spawnSync(process.execPath, [script.pathname, dist, redirectsFile, docsMedia], { encoding: "utf8" });
    rmSync(redirectsFile);
    return {
      status: result.status,
      stderr: result.stderr,
      redirectsShipped: existsSync(join(dist, "_redirects")),
      shipped: existsSync(join(dist, "images/buildings/construction/farm.png")),
    };
  } finally {
    rmSync(dist, { recursive: true, force: true });
    rmSync(docsMedia, { recursive: true, force: true });
  }
};

test("an asset the game ships is copied into the build", () => {
  const { status, shipped } = run('<img src="/images/buildings/construction/farm.png">');
  assert.equal(status, 0);
  assert.equal(shipped, true);
});

test("a reference to an asset that exists nowhere fails, naming it and its page", () => {
  const { status, stderr } = run('<img src="/images/resources/3.png">');
  assert.equal(status, 1);
  assert.match(stderr, /\/images\/resources\/3\.png: no such page or file, named by page\/index\.html/);
});

test("a link to a page the site has passes; a link to a page it lacks fails, naming it", () => {
  assert.equal(run('<a href="/page">self</a><a href="/page/#top">top</a><a href="#here">here</a>').status, 0);
  const { status, stderr } = run('<a href="/page/">self</a><a href="/blitz/military/troops">gone</a>');
  assert.equal(status, 1);
  assert.match(stderr, /^\/blitz\/military\/troops: no such page or file, named by page\/index\.html$/m);
  assert.doesNotMatch(stderr, /^\/page\/:/m);
});

test("a redirect ships with the build when its target is a page and its old address is not", () => {
  const { status, redirectsShipped } = run("", "# moved\n/old-page /page 301\n/old-page/ /page 301\n");
  assert.equal(status, 0);
  assert.equal(redirectsShipped, true);
});

test("a redirect to a page the site lacks, or from a page it still has, fails", () => {
  const { status, stderr } = run("", "/old-page /gone 301\n/page /elsewhere 301\n");
  assert.equal(status, 1);
  assert.match(stderr, /^\/gone: no such page or file, named by _redirects \(from \/old-page\)$/m);
  assert.match(stderr, /^\/page: redirected in _redirects, but the site still has this page$/m);
});

test("an unreferenced file in docs-media fails the build, naming it", () => {
  const ok = run('<img src="/docs-media/frontier/hud.webp">', "", ["frontier/hud.webp"]);
  assert.equal(ok.status, 0);
  const bad = run('<img src="/docs-media/frontier/hud.webp">', "", ["frontier/hud.webp", "frontier/stale.webp"]);
  assert.equal(bad.status, 1);
  assert.match(
    bad.stderr,
    /^\/docs-media\/frontier\/stale\.webp: unused docs-media file, referenced by no built page$/m,
  );
});

/** Runs the step on a built site with nothing in it, with a game fonts folder holding these texts. */
const runWithTexts = (texts) => {
  const root = mkdtempSync(join(tmpdir(), "docs-fonts-"));
  const [dist, docsMedia, fonts] = ["dist", "docs-media", "fonts"].map((name) => join(root, name));
  try {
    for (const folder of [dist, docsMedia, fonts]) mkdirSync(folder);
    for (const [name, text] of Object.entries(texts)) writeFileSync(join(fonts, name), text);
    writeFileSync(join(root, "redirects"), "");
    const { status, stderr } = spawnSync(
      process.execPath,
      [script.pathname, dist, join(root, "redirects"), docsMedia, fonts],
      { encoding: "utf8" },
    );
    const shipped = readdirSync(join(dist, "assets"));
    return {
      status,
      stderr,
      shipped: Object.fromEntries(shipped.map((file) => [file, readFileSync(join(dist, "assets", file), "utf8")])),
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

const LETTERPRESS_TEXTS = {
  "realms-letterpress-sc-regular.OFL.txt": "the licence",
  "realms-letterpress-sc-regular.NOTICES.txt": "the notices",
};

test("every build ships the Letterpress licence and notices, whatever its files are called", () => {
  const { status, shipped } = runWithTexts(LETTERPRESS_TEXTS);
  assert.equal(status, 0);
  assert.deepEqual(shipped, LETTERPRESS_TEXTS);
});

test("every build fails when either Letterpress text is missing, naming it", () => {
  for (const missing of Object.keys(LETTERPRESS_TEXTS)) {
    const { [missing]: _, ...held } = LETTERPRESS_TEXTS;
    const { status, stderr } = runWithTexts(held);
    assert.equal(status, 1);
    assert.equal(stderr, `${missing}: missing, and the site may not ship Letterpress without it\n`);
  }
});

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, readdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import sharp from "sharp";
import { validateIconFiles } from "./files.mjs";
import { normalizeMaster, deliverIcon } from "./normalize.mjs";
import { readHistoricalArtwork } from "./resource-history.mjs";

const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
test("Farm, Workers Hut and Workshop icons follow their in-game models and appear in the model comparison", async () => {
  const game = fileURLToPath(new URL("../../apps/game/", import.meta.url));
  const { icons } = JSON.parse(await readFile(`${game}/asset-sources/facets/catalog.json`, "utf8"));
  const tiers = JSON.parse(await readFile(`${game}/src/three/structures/frontier-painted-buildings.json`, "utf8"));
  const thumbnails = JSON.parse(await readFile(`${game}/asset-sources/building-thumbnails.json`, "utf8"));
  const study = JSON.parse(await readFile(`${game}/asset-sources/rss-icons/catalog.json`, "utf8"));
  for (const id of ["farm", "workers-hut", "workshop"]) {
    const model =
      tiers.find((tier) => tier.id === id + "-1")?.path ??
      thumbnails[`/images/buildings/construction/${id.replaceAll("-", "_")}.png`].model;
    const icon = icons.find((icon) => icon.id === id);
    assert.equal(icon.source?.model, model, `${id} must render its shipped model`);
    assert.equal(icon.source.kind, "painting");
    assert.ok(Object.keys(icon.source.inputs).length);
    assert.ok(study.changes.some((entry) => entry.meaning === id && entry.group === "Models"));
    assert.ok(!study.kept.includes(id));
    for (const size of [64, 128]) {
      const before = await readFile(`${game}/asset-sources/rss-icons/before/${size}/${id}.webp`);
      assert.equal(hash(before), study.beforeHashes[id][size]);
    }
  }
});

test("lab comparisons and historical masters stay outside the deployable public directory", async () => {
  const game = fileURLToPath(new URL("../../apps/game/", import.meta.url));
  await assert.rejects(readdir(`${game}/public/lab`), { code: "ENOENT" });
  const { icons } = JSON.parse(await readFile(`${game}/asset-sources/facets/catalog.json`, "utf8"));
  for (const icon of icons.filter((icon) => icon.source?.committedPath))
    assert.ok(icon.source.committedPath.startsWith("apps/game/asset-sources/"), icon.source.committedPath);
});

test("all 18 production relics and Season 1 item paintings use their pinned approved Facets masters", async () => {
  const repo = fileURLToPath(new URL("../../", import.meta.url));
  const source = `${repo}/apps/game/asset-sources`;
  const { icons } = JSON.parse(await readFile(`${source}/facets/catalog.json`, "utf8"));
  const meanings = JSON.parse(await readFile(`${source}/facets/semantic-map.json`, "utf8"));
  const history = JSON.parse(await readFile(`${source}/rss-icons/history.json`, "utf8"));
  const relicMeanings = JSON.parse(await readFile(`${source}/facets/relic-meanings.json`, "utf8"));
  const seasonOneRelicIds = new Set([...Object.values(relicMeanings), "exploration-reward-relic-2"]);
  const relics = icons.filter(({ id }) => id.includes("-relic-"));
  assert.equal(relics.length, 18);
  for (const icon of relics) {
    assert.equal(meanings[icon.id].art, icon.id);
    if (seasonOneRelicIds.has(icon.id)) {
      assert.equal(icon.source.revision, undefined);
      assert.equal(icon.source.path, undefined);
    } else {
      assert.equal(icon.source.revision, "d79d9985eea0d6fe63990a3f8be8f4c93ecb2c89");
      assert.equal(icon.source.path, `apps/game/asset-sources/rss-icons/relics/masters/${icon.id}.png`);
    }
    assert.equal(icon.source.committedPath, undefined, "Do not restore the retired relic selection");
    const master = await readFile(`${source}/facets/masters/${icon.id}.png`);
    assert.equal(hash(master), icon.source.sha256);
    assert.notEqual(hash(master), history.entries[icon.id].sha256);
    for (const size of [64, 128, 256])
      await assert.rejects(readFile(`${repo}/apps/game/asset-sources/rss-icons/relics/${size}/${icon.id}.webp`), {
        code: "ENOENT",
      });
  }
  for (const id of seasonOneRelicIds) {
    if (id.includes("-relic-")) continue;
    const icon = icons.find((entry) => entry.id === id);
    assert.ok(icon, `Missing Season 1 relic Facets entry: ${id}`);
    assert.equal(meanings[id].art, id);
    assert.equal(meanings[id].family, "Relics");
    assert.equal(icon.source.kind, "painting");
    assert.equal(icon.source.committedPath, undefined);
    const master = await readFile(`${source}/facets/masters/${id}.png`);
    assert.equal(hash(master), icon.source.sha256);
  }
  for (const id of ["final-seal", "fragment"]) {
    const icon = icons.find((entry) => entry.id === id);
    assert.ok(icon, `Missing Season 1 Facets entry: ${id}`);
    assert.equal(meanings[id].art, id);
    assert.equal(meanings[id].family, "Resources");
    assert.equal(icon.source.kind, "painting");
    assert.equal(icon.source.committedPath, undefined);
    const master = await readFile(`${source}/facets/masters/${id}.png`);
    assert.equal(hash(master), icon.source.sha256);
  }
});

test("every archived resource still in production matches its pinned master", async () => {
  const repo = fileURLToPath(new URL("../../", import.meta.url));
  const source = `${repo}/apps/game/asset-sources`;
  const { icons } = JSON.parse(await readFile(`${source}/facets/catalog.json`, "utf8"));
  const history = JSON.parse(await readFile(`${source}/rss-icons/history.json`, "utf8"));
  const selected = Object.entries(history.entries).filter(([, entry]) => entry.id <= 22);
  assert.equal(selected.length, 22);
  for (const [id, entry] of selected) {
    const icon = icons.find((icon) => icon.id === id);
    if (id === "essence") {
      const current = await readFile(`${source}/facets/masters/essence.png`);
      assert.equal(icon.source.kind, "painting");
      assert.equal(hash(current), icon.source.sha256);
      assert.notEqual(hash(current), entry.sha256);
      continue;
    }
    assert.equal(icon.source.revision, "638fd7fb410");
    assert.equal(icon.source.committedPath, `apps/game/asset-sources${entry.url}`);
    assert.deepEqual(await readFile(`${source}/facets/masters/${id}.png`), await readHistoricalArtwork(entry));
  }
});

test("production validation rejects a changed model, master or stale delivery", async () => {
  const root = await mkdtemp(join(tmpdir(), "icon-source-"));
  const source = `${root}/apps/game/asset-sources/facets`;
  const output = `${root}/out`;
  try {
    await mkdir(`${source}/masters`, { recursive: true });
    const model = Buffer.from("model source");
    await writeFile(`${root}/model.glb`, model);
    const master = await sharp({ create: { width: 20, height: 20, channels: 4, background: "#00000000" } })
      .composite([
        {
          input: Buffer.from('<svg width="20" height="20"><rect x="3" y="3" width="14" height="14" fill="red"/></svg>'),
        },
      ])
      .png()
      .toBuffer();
    const file = `${source}/masters/farm.png`;
    await writeFile(file, master);
    const icons = [{ id: "farm", source: { sha256: hash(master), inputs: { "model.glb": hash(model) } } }];
    const normalized = await normalizeMaster(file);
    for (const size of [64, 128, 256]) {
      await mkdir(`${output}/${size}`, { recursive: true });
      await writeFile(`${output}/${size}/farm.webp`, await deliverIcon(normalized, size, "farm"));
    }
    await validateIconFiles(icons, source, output);
    await writeFile(`${root}/model.glb`, "replacement model");
    await assert.rejects(validateIconFiles(icons, source, output), /Model changed; rerender farm/);
    await writeFile(`${root}/model.glb`, model);
    await writeFile(file, "replacement master");
    await assert.rejects(validateIconFiles(icons, source, output), /Source master changed: farm/);
    await writeFile(file, master);
    const drifted = await sharp(await deliverIcon(normalized, 64, "farm"))
      .webp({ quality: 60 })
      .toBuffer();
    await writeFile(`${output}/64/farm.webp`, drifted);
    await assert.rejects(validateIconFiles(icons, source, output), /Stale production delivery/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("historical source validation rejects changed committed bytes", async () => {
  const root = await mkdtemp(join(tmpdir(), "icon-history-"));
  try {
    await mkdir(`${root}/asset-sources/rss-icons/history`, { recursive: true });
    const entry = { url: "/rss-icons/history/relic.png", sha256: hash(Buffer.from("pinned original")) };
    await writeFile(`${root}/asset-sources/rss-icons/history/relic.png`, "pinned original");
    assert.deepEqual(await readHistoricalArtwork(entry, root), Buffer.from("pinned original"));
    await writeFile(`${root}/asset-sources/rss-icons/history/relic.png`, "wrong artwork");
    await assert.rejects(readHistoricalArtwork(entry, root), /Historical artwork hash differs/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

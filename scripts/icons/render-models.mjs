import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { renderBuildingModel } from "../../apps/game/scripts/render-building-thumbnails.mjs";
import { withDevClient } from "../../apps/game/scripts/lib/dev-client.mjs";
import { runProof } from "../../apps/game/scripts/prove-run.mjs";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const root = `${repo}/apps/game/asset-sources/facets`;
const file = `${root}/catalog.json`;
const catalog = JSON.parse(readFileSync(file, "utf8"));
const [base, parentArg, ...selected] = process.argv.slice(2);
const parent = resolve(parentArg ?? ".context/icon-models");
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const needsRender = ({ source }) =>
  !source.sha256 ||
  !source.inputs ||
  Object.entries(source.inputs).some(([input, sha]) => hash(readFileSync(`${repo}/${input}`)) !== sha);
const models = catalog.icons.filter(
  (icon) =>
    icon.source?.kind !== "painting" &&
    icon.source?.model &&
    (selected.length ? selected.includes(icon.id) : needsRender(icon)),
);
if (selected.length && models.length !== selected.length)
  throw new Error(`Model-backed icons missing among: ${selected.join(", ")}`);
const renderModels = (baseUrl) =>
  runProof(
    {
      parent,
      name: "icon-models",
      baseUrl,
      where: (r) => ({ name: r.name }),
    },
    async (b, out, records) => {
      await b.run("open", `${baseUrl}/lab/biomes`, "--ignore-https-errors");
      await b.run(
        "wait",
        "--fn",
        "document.querySelector('[data-debug-route=biomes]')?.dataset.ready === 'true'",
        "--timeout",
        "180000",
      );
      for (const { id, source } of models) {
        const data = await b.evaluate(`(${renderBuildingModel.toString()})(${JSON.stringify(source.model)},1024)`);
        const bytes = Buffer.from(data.split(",")[1], "base64");
        writeFileSync(`${root}/masters/${id}.png`, bytes);
        writeFileSync(`${out}/${id}.png`, bytes);
        source.sha256 = hash(bytes);
        for (const input of Object.keys(source.inputs ?? {}))
          source.inputs[input] = hash(readFileSync(`${repo}/${input}`));
        records.push({ name: id, ready: true, presses: [], model: source.model });
      }
      writeFileSync(file, JSON.stringify(catalog, null, 2) + "\n");
      await b.run("open", "about:blank");
    },
  );

mkdirSync(parent, { recursive: true });
if (models.length) await withDevClient({ base: base || null, out: parent }, renderModels);

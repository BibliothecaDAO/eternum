import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { hash } from "starknet";

const PINNED_IN = "37c168b4743bc91db3654870896212ac4691acad";
const WORLD = "contracts/l3/world-native";

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const checkout = mkdtempSync(join(tmpdir(), "older-games-"));

try {
  extractContracts();
  execFileSync("bash", [join(checkout, "contracts/l3/check-native.sh"), "build"], { stdio: "inherit" });
  writeFixture(builtGames());
} finally {
  rmSync(checkout, { recursive: true, force: true });
}

function extractContracts(): void {
  const archive = join(checkout, "contracts.tar");
  execFileSync("git", ["archive", "--output", archive, PINNED_IN, "contracts/l3"], { cwd: root });
  execFileSync("tar", ["-xf", archive, "-C", checkout]);
}

function builtGames(): Record<string, unknown> {
  const games = readJson(join(checkout, WORLD, "target/dev/world_native_Games.contract_class.json"));
  return { ...games, sierra_program_debug_info: { type_names: [], libfunc_names: [], user_func_names: [] } };
}

function writeFixture(games: Record<string, unknown>): void {
  const built = hash.computeSierraContractClassHash(games as never);
  const { gamesClassHash } = readJson(join(checkout, WORLD, "games-class.json"));
  if (built !== gamesClassHash) throw new Error(`${PINNED_IN} builds Games ${built} and pins ${gamesClassHash}`);
  const fixture = join(root, WORLD, "tests/fixtures", `games-${built.slice(0, 10)}.sierra`);
  writeFileSync(fixture, `${JSON.stringify(games)}\n`);
  console.log(fixture, built);
}

function readJson(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
}

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const SYSTEM = { meminfo: "/proc/meminfo", ownGroup: "/proc/self/cgroup", groups: "/sys/fs/cgroup" };
const BYTES_PER_MB = 1024 * 1024;

export const machineFreeMb = ({ meminfo } = SYSTEM) =>
  Number(/^MemAvailable:\s+(\d+)/m.exec(readFileSync(meminfo, "utf8"))[1]) / 1024;

export const freeMemoryMb = (system = SYSTEM) =>
  Math.floor(Math.min(machineFreeMb(system), ...groupsAbove(system).map(leftUnderCeilingMb)));

function groupsAbove({ ownGroup, groups }) {
  if (!existsSync(ownGroup)) return [];
  const own = /^0::(\/.*)$/m.exec(readFileSync(ownGroup, "utf8"))?.[1] ?? "/";
  const found = [];
  for (let path = own; path !== "/"; path = dirname(path)) found.push(join(groups, path));
  return found.filter((group) => existsSync(join(group, "memory.high")));
}

function leftUnderCeilingMb(group) {
  const read = (file) => readFileSync(join(group, file), "utf8").trim();
  const ceilings = [read("memory.high"), read("memory.max")].filter((limit) => limit !== "max").map(Number);
  if (ceilings.length === 0) return Infinity;
  const droppable = [...read("memory.stat").matchAll(/^(?:in)?active_file (\d+)$/gm)];
  const held = Number(read("memory.current")) - droppable.reduce((total, [, bytes]) => total + Number(bytes), 0);
  return Math.max(0, Math.min(...ceilings) - held) / BYTES_PER_MB;
}

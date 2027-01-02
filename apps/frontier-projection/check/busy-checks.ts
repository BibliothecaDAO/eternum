import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { command, data, root } from "./processes";

export const heraldSource = () => command(["git", "-C", root, "rev-parse", "HEAD:apps/frontier-projection/src"]);

export function countBusyChecks(herald: string, busy: boolean, directory = join(data, "busy-checks")): number {
  const file = join(directory, herald);
  if (!busy) {
    rmSync(file, { force: true });
    return 0;
  }
  const inARow = (existsSync(file) ? Number(readFileSync(file, "utf8")) : 0) + 1;
  mkdirSync(directory, { recursive: true });
  writeFileSync(file, `${inARow}\n`);
  return inARow;
}

export const repeatedlyBusy = (inARow: number): string[] =>
  inARow < 2
    ? []
    : [
        `WARNING: this Herald's load came back busy ${inARow} times in a row; Herald itself may be what makes the machine wait: compare its memory and processor time above with a calm run's`,
      ];

import gamesPin from "../../contracts/l3/world-native/games-class.json";
import releasePins from "../../contracts/l3/world-native/release-classes.json";

interface BuiltRelease {
  releaseId: number;
  classes: { games: string; logic: Record<string, string> };
}

interface ReleasePin {
  release: number;
  games: string;
  logic: Record<string, string>;
}

export function committedPin(name: keyof typeof releasePins): ReleasePin {
  return { ...releasePins[name], games: gamesPin.gamesClassHash };
}

export function differingClasses(built: Record<string, string>, pinned: Record<string, string>): string[] {
  return Object.keys({ ...built, ...pinned }).filter((name) => !isSameClass(built[name], pinned[name]));
}

export function assertPinnedRelease(name: string, built: BuiltRelease, pin: ReleasePin): void {
  if (built.releaseId !== pin.release)
    throw new Error(`This build makes ${name} release ${built.releaseId}; this commit pins release ${pin.release}.`);
  const differing = differingClasses(
    { ...built.classes.logic, games: built.classes.games },
    { ...pin.logic, games: pin.games },
  );
  if (differing.length > 0)
    throw new Error(
      `This build's ${name} ${differing.join(", ")} differ from the classes this commit pins, so no image is made and nothing is sent to the chain.`,
    );
}

function isSameClass(built: string | undefined, pinned: string | undefined): boolean {
  return built !== undefined && pinned !== undefined && BigInt(built) === BigInt(pinned);
}

type Fiber = {
  tag: number;
  type: unknown;
  elementType: unknown;
  flags: number;
  alternate: Fiber | null;
  child: Fiber | null;
  sibling: Fiber | null;
};

type Named = { name?: string; displayName?: string; type?: Named; render?: Named } | undefined;

const COMPONENT_TAGS = new Set([0, 1, 11, 14, 15]);
const PERFORMED_WORK = 1;
const draws = new Map<string, number>();

const nameOf = (fiber: Fiber): string => {
  const type = (fiber.elementType ?? fiber.type) as Named;
  return type?.displayName ?? type?.name ?? type?.type?.name ?? type?.render?.name ?? "";
};

const countDraws = (root: Fiber) => {
  const pending: Fiber[] = [root];
  while (pending.length > 0) {
    const fiber = pending.pop()!;
    const drew = COMPONENT_TAGS.has(fiber.tag) && fiber.alternate !== null && (fiber.flags & PERFORMED_WORK) !== 0;
    if (drew) draws.set(nameOf(fiber), (draws.get(nameOf(fiber)) ?? 0) + 1);
    if (fiber.sibling) pending.push(fiber.sibling);
    if (fiber.child) pending.push(fiber.child);
  }
};

Object.assign(globalThis, {
  __REACT_DEVTOOLS_GLOBAL_HOOK__: {
    supportsFiber: true,
    renderers: new Map(),
    inject: () => 1,
    checkDCE: () => {},
    onScheduleFiberRoot: () => {},
    onCommitFiberRoot: (_renderer: number, root: { current: Fiber }) => countDraws(root.current),
    onPostCommitFiberRoot: () => {},
    onCommitFiberUnmount: () => {},
  },
});

export const drawsWhile = async (run: () => PromiseLike<void>): Promise<ReadonlyMap<string, number>> => {
  draws.clear();
  await run();
  return new Map(draws);
};

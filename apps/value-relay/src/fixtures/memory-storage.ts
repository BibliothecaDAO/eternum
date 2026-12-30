import type { DurableObjectStorage } from "@cloudflare/workers-types";

export const memoryStorage = () => {
  const data = new Map<string, unknown>();
  const storage = {
    list: async ({
      prefix,
      startAfter,
      end,
      reverse,
      limit = 1000,
    }: {
      prefix: string;
      startAfter?: string;
      end?: string;
      reverse?: boolean;
      limit?: number;
    }) =>
      new Map(
        [...data]
          .filter(([key]) => key.startsWith(prefix) && (!startAfter || key > startAfter) && (!end || key < end))
          .sort(([a], [b]) => (reverse ? b.localeCompare(a) : a.localeCompare(b)))
          .slice(0, limit),
      ),
    get: async (key: string) => data.get(key),
    put: async (key: string, value: unknown) => {
      if (new TextEncoder().encode(JSON.stringify(value)).length > 128 * 1024) throw new Error("record_size_limit");
      data.set(key, value);
    },
    delete: async (key: string) => data.delete(key),
    transaction: async (run: (tx: unknown) => Promise<unknown>): Promise<unknown> => run(storage),
  };
  return { data, storage: storage as unknown as DurableObjectStorage };
};

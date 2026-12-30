const loading = new Set<Promise<unknown>>();

export const lateLoads = {
  load<Module>(load: () => Promise<Module>): Promise<Module> {
    const loaded = load();
    const settle = () => loading.delete(loaded);
    loading.add(loaded);
    loaded.then(settle, settle);
    return loaded;
  },

  async settled(): Promise<void> {
    while (loading.size > 0) await Promise.allSettled([...loading]);
  },
};

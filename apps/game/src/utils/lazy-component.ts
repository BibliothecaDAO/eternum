import { lazy, type ComponentType, type LazyExoticComponent } from "react";

const PAGE_RELOADING: Promise<never> = new Promise(() => {});

export function lazyComponent<Name extends PropertyKey, Module extends Record<Name, ComponentType<any>>>(
  load: () => Promise<Module>,
  name: Name,
): LazyExoticComponent<Module[Name]> {
  return lazy(async () => {
    const module: Module | undefined = await load();
    if (module === undefined) return PAGE_RELOADING;
    return { default: module[name] };
  });
}

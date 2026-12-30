import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import { lateLoads } from "./late-loads";

const PAGE_RELOADING: Promise<never> = new Promise(() => {});

export function lazyComponent<Name extends PropertyKey, Module extends Record<Name, ComponentType<any>>>(
  load: () => Promise<Module>,
  name: Name,
): LazyExoticComponent<Module[Name]> {
  return lazy(async () => {
    const module: Module | undefined = await lateLoads.load(load);
    if (module === undefined) return PAGE_RELOADING;
    return { default: module[name] };
  });
}

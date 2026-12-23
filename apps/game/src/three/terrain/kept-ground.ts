import type { HexPosition } from "@bibliothecadao/types";

import type { PreparedTerrainPage, TerrainPageRequest } from "./terrain-types";

export interface GroundAsked {
  origin: HexPosition;
  request: TerrainPageRequest;
}

interface KeptGround {
  page: PreparedTerrainPage;
  size: number;
}

const STORE = "ground";
const FREE_BYTES_NEEDED = 1_000_000_000;
const LONGEST_OPENING_MS = 1_000;

export class GroundKeeper {
  private opened: Promise<IDBDatabase | null> | null = null;
  private written: Promise<unknown> = Promise.resolve();

  constructor(private readonly maker: string | null) {}

  async keptOrWorkedOut(asked: GroundAsked, workOut: () => PreparedTerrainPage): Promise<PreparedTerrainPage> {
    const mayKeep = this.maker && isWhereEveryLoadStarts(asked.origin);
    const database = mayKeep ? await Promise.race([this.database(), nothingAfter(LONGEST_OPENING_MS)]) : null;
    if (!database) return workOut();
    const key = await this.keyOf(asked.request);
    const kept = await read(database, key).catch(() => null);
    if (kept) return kept;
    const page = workOut();
    this.written = write(database, key, page).catch(() => undefined);
    return page;
  }

  async settled(): Promise<void> {
    await this.written;
  }

  private async keyOf(request: TerrainPageRequest): Promise<string> {
    const asked = new TextEncoder().encode(JSON.stringify(request));
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", asked));
    return `${this.maker}:${Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
  }

  private database(): Promise<IDBDatabase | null> {
    return (this.opened ??= this.open().catch(() => null));
  }

  private async open(): Promise<IDBDatabase | null> {
    const opening = indexedDB.open("realms-kept-ground", 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
    const database = await answerOf(opening);
    const store = database.transaction(STORE, "readwrite").objectStore(STORE);
    const keys = await answerOf(store.getAllKeys());
    for (const key of keys) if (!String(key).startsWith(`${this.maker}:`)) store.delete(key);
    if (await hasRoom()) return database;
    database.transaction(STORE, "readwrite").objectStore(STORE).clear();
    return null;
  }
}

async function read(database: IDBDatabase, key: string): Promise<PreparedTerrainPage | null> {
  const kept = await answerOf<KeptGround | undefined>(database.transaction(STORE).objectStore(STORE).get(key));
  return kept && isWhole(kept) ? kept.page : null;
}

async function write(database: IDBDatabase, key: string, page: PreparedTerrainPage): Promise<void> {
  const kept: KeptGround = { page, size: sizeOf(page) };
  const writing = database.transaction(STORE, "readwrite");
  writing.objectStore(STORE).put(kept, key);
  await new Promise<void>((resolve, reject) => {
    writing.oncomplete = () => resolve();
    writing.onabort = () => reject(writing.error);
  });
}

const isWhereEveryLoadStarts = ({ col, row }: HexPosition): boolean => col === 0 && row === 0;

const isWhole = ({ page, size }: KeptGround): boolean => Boolean(page?.propInstances) && sizeOf(page) === size;

const hasRoom = async (): Promise<boolean> => {
  const { quota = 0, usage = 0 } = await navigator.storage.estimate();
  return quota - usage >= FREE_BYTES_NEEDED;
};

const nothingAfter = (ms: number) => new Promise<null>((resolve) => void setTimeout(() => resolve(null), ms));

const answerOf = <Answer>(asked: IDBRequest<Answer>): Promise<Answer> =>
  new Promise((resolve, reject) => {
    asked.onsuccess = () => resolve(asked.result);
    asked.onerror = () => reject(asked.error);
  });

function sizeOf({ buffers, waterBuffers, borderBuffers, propInstances }: PreparedTerrainPage): number {
  const parts = [buffers, waterBuffers, borderBuffers].flatMap((held) => Object.values(held ?? {}));
  return parts.reduce((sum, part) => sum + (ArrayBuffer.isView(part) ? part.byteLength : 0), propInstances.length);
}

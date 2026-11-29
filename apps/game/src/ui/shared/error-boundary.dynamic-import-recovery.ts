const DYNAMIC_IMPORT_ERROR_PATTERNS = [
  /failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /importing a module script failed/i,
  /failed to load module script/i,
  /loading chunk [\w-]+ failed/i,
];

const buildErrorMessage = (error: unknown): string => {
  if (typeof error === "string") return error;
  if (error instanceof Error) {
    const cause = (error as { cause?: unknown }).cause;
    if (typeof cause === "string") return `${error.message} ${cause}`;
    if (cause instanceof Error) return `${error.message} ${cause.message}`;
    return error.message;
  }
  return String(error ?? "");
};

export const isDynamicImportChunkError = (error: unknown): boolean => {
  if (error instanceof Error && error.name === "ChunkLoadError") {
    return true;
  }
  const message = buildErrorMessage(error);
  return DYNAMIC_IMPORT_ERROR_PATTERNS.some((pattern) => pattern.test(message));
};

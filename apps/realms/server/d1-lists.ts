const D1_BOUND_PARAMETERS = 100;

export const inChunks = <T>(values: readonly T[], size = D1_BOUND_PARAMETERS): T[][] =>
  Array.from({ length: Math.ceil(values.length / size) }, (_, index) => values.slice(index * size, (index + 1) * size));

export const placeholders = (values: readonly unknown[]): string => values.map(() => "?").join(", ");

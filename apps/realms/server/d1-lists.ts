const D1_BOUND_PARAMETERS = 100;

export const inChunks = <T>(values: readonly T[]): T[][] =>
  Array.from({ length: Math.ceil(values.length / D1_BOUND_PARAMETERS) }, (_, index) =>
    values.slice(index * D1_BOUND_PARAMETERS, (index + 1) * D1_BOUND_PARAMETERS),
  );

export const placeholders = (values: readonly unknown[]): string => values.map(() => "?").join(", ");

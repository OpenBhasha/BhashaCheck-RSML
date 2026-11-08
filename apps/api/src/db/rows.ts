export function single<T>(rows: T[]): T {
  const [row] = rows;
  if (row === undefined) throw new Error("Expected exactly one row");
  return row;
}

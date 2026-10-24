// SQL NULL 表示尚未核实；不能通过 Number(null) 转成免费或零坐标。
export function nullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
export function villageCoordinates(longitude: unknown, latitude: unknown) {
  const x = nullableNumber(longitude),
    y = nullableNumber(latitude);
  return x !== null && y !== null && Math.abs(x) <= 180 && Math.abs(y) <= 90
    ? { longitude: x, latitude: y }
    : null;
}

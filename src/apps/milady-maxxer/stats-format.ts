export function formatNumber(value: number): string {
  return Math.round(value).toLocaleString();
}

export function catchRate(caught: number, seen: number): string {
  if (seen <= 0) return "0%";
  const rate = (caught / seen) * 100;
  return `${rate.toFixed(rate >= 10 ? 0 : 1)}%`;
}

export function formatShortDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown date";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** IST date/time parts (Hermes-safe — avoids new Date(toLocaleString)) */
function getISTParts(): { y: number; m: number; d: number; h: number; min: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour"), min: get("minute") };
}

/** Get current shift: Day (8:30-20:30) or Night */
export function getCurrentShift(): "Day" | "Night" {
  const { h, min } = getISTParts();
  const mins = h * 60 + min;
  return mins >= 510 && mins < 1230 ? "Day" : "Night";
}

/** Get production date (before 8:30 AM = previous day) */
export function getProductionDate(): string {
  const { y, m, d, h, min } = getISTParts();
  const date = new Date(y, m - 1, d);
  if (h < 8 || (h === 8 && min < 30)) {
    date.setDate(date.getDate() - 1);
  }
  const yr = date.getFullYear();
  const mo = String(date.getMonth() + 1).padStart(2, "0");
  const da = String(date.getDate()).padStart(2, "0");
  return `${yr}-${mo}-${da}`;
}

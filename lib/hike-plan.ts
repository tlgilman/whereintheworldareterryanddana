// The visit plan lives only in the page address, so a link can be shared and nothing is stored on the server.
// Junk, oversized, or out-of-range values are dropped rather than echoed back.

export const PLAN_LIMITS = {
  maxStars: 20,
  maxSpanDays: 120,
  minDate: "2026-01-01",
  maxDate: "2028-12-31",
};

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const ID = /^[a-z0-9-]{1,64}$/;

export type VisitPlan = { from: string; to: string; stars: string[] };

function validDay(value: string): boolean {
  const match = DAY.exec(value);
  if (!match) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return (
    date.getUTCFullYear() === Number(match[1]) &&
    date.getUTCMonth() + 1 === Number(match[2]) &&
    date.getUTCDate() === Number(match[3]) &&
    value >= PLAN_LIMITS.minDate &&
    value <= PLAN_LIMITS.maxDate
  );
}

function spanDays(from: string, to: string): number {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000;
}

/** Read a plan from a query string. Returns null when the address is not a usable plan. */
export function readPlan(search: string): VisitPlan | null {
  if (search.length > 500) return null;
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const keys = [...params.keys()];
  if (keys.some((key) => key !== "from" && key !== "to" && key !== "star")) return null;
  const from = params.get("from") || "";
  const to = params.get("to") || "";
  if (!from && !to && !params.get("star")) return { from: "", to: "", stars: [] };
  if ((from || to) && (!validDay(from) || !validDay(to) || from > to || spanDays(from, to) > PLAN_LIMITS.maxSpanDays)) {
    return null;
  }
  const stars = (params.get("star") || "")
    .split(",")
    .map((id) => id.trim().toLowerCase())
    .filter(Boolean);
  if (stars.length > PLAN_LIMITS.maxStars || stars.some((id) => !ID.test(id))) return null;
  return { from, to, stars: [...new Set(stars)] };
}

export function planSearch(plan: VisitPlan): string {
  const params = new URLSearchParams();
  if (plan.from) params.set("from", plan.from);
  if (plan.to) params.set("to", plan.to);
  if (plan.stars.length) params.set("star", plan.stars.join(","));
  const text = params.toString();
  return text ? `?${text}` : "";
}

/** Trip dates arrive as M/D/YYYY or YYYY-MM-DD. Anything else is ignored. */
export function isoDay(value: string): string {
  const text = value.trim();
  if (DAY.test(text) && validDay(text)) return text;
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (!us) return "";
  const iso = `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
  return validDay(iso) ? iso : "";
}

export function monthsBetween(from: string, to: string): string[] {
  if (!validDay(from) || !validDay(to) || from > to) return [];
  const months: string[] = [];
  let year = Number(from.slice(0, 4));
  let month = Number(from.slice(5, 7));
  const end = to.slice(0, 7);
  while (`${year}-${String(month).padStart(2, "0")}` <= end && months.length < 24) {
    months.push(`${year}-${String(month).padStart(2, "0")}`);
    month += 1;
    if (month === 13) {
      month = 1;
      year += 1;
    }
  }
  return months;
}

export function overlaps(aFrom: string, aTo: string, bFrom: string, bTo: string): boolean {
  return Boolean(aFrom && aTo && bFrom && bTo && aFrom <= bTo && bFrom <= aTo);
}

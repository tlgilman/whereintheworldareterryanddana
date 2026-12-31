import { PLAN_LIMITS } from "@/lib/hike-plan";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[a-z0-9-]{1,64}$/;

export type HikeRequestInput = {
  arrival: string;
  departure: string;
  hikeIds: string[];
  partySize: number;
  note: string;
};

function validDay(value: string): boolean {
  if (!DAY.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return date.toISOString().slice(0, 10) === value && value >= PLAN_LIMITS.minDate && value <= PLAN_LIMITS.maxDate;
}

/** Accept a request body, or return the reason it is refused. */
export function readHikeRequest(body: unknown): { ok: true; value: HikeRequestInput } | { ok: false; error: string } {
  if (!body || typeof body !== "object") return { ok: false, error: "Send the dates, party size, and note." };
  const input = body as Record<string, unknown>;
  const arrival = typeof input.arrival === "string" ? input.arrival.trim() : "";
  const departure = typeof input.departure === "string" ? input.departure.trim() : "";
  if (!validDay(arrival) || !validDay(departure) || arrival > departure) {
    return { ok: false, error: "Choose an arrival and a departure date." };
  }
  const span = (Date.parse(`${departure}T00:00:00Z`) - Date.parse(`${arrival}T00:00:00Z`)) / 86400000;
  if (span > PLAN_LIMITS.maxSpanDays) return { ok: false, error: "Those dates are too far apart." };
  const partySize = typeof input.partySize === "number" ? input.partySize : Number(input.partySize);
  if (!Number.isInteger(partySize) || partySize < 1 || partySize > 12) {
    return { ok: false, error: "Party size must be a whole number from 1 to 12." };
  }
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length > 500) return { ok: false, error: "Keep the note to 500 characters." };
  const rawIds = Array.isArray(input.hikeIds) ? input.hikeIds : [];
  if (rawIds.length > PLAN_LIMITS.maxStars) return { ok: false, error: "Star at most 20 hikes." };
  const hikeIds: string[] = [];
  for (const id of rawIds) {
    if (typeof id !== "string" || !ID.test(id)) return { ok: false, error: "One of the starred hikes is not valid." };
    if (!hikeIds.includes(id)) hikeIds.push(id);
  }
  return { ok: true, value: { arrival, departure, hikeIds, partySize, note } };
}

const hits = new Map<string, number[]>();
const WINDOW_MS = 60 * 60 * 1000;
const LIMIT = 5;

/** Five requests an hour for one signed-in account. */
export function allowHikeRequest(userKey: string): boolean {
  const now = Date.now();
  const recent = (hits.get(userKey) || []).filter((at) => now - at < WINDOW_MS);
  if (recent.length >= LIMIT) {
    hits.set(userKey, recent);
    return false;
  }
  recent.push(now);
  hits.set(userKey, recent);
  return true;
}

function originOf(value: string): string | null {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function hostOf(value: string): string | null {
  const host = value.split(",")[0]?.trim();
  return host || null;
}

/**
 * A browser on this site sends Origin. Accept it when that origin is the public
 * site (NEXTAUTH_URL), or when its host is the Host header or the first
 * x-forwarded-host value. Amplify's compute may see an internal Host, so the
 * public URL has to be enough on its own. A missing or foreign Origin is refused.
 */
export function sameSitePost(request: Request): boolean {
  const originHeader = request.headers.get("origin");
  if (!originHeader) return false;
  const origin = originOf(originHeader);
  if (!origin) return false;

  const site = process.env.NEXTAUTH_URL ? originOf(process.env.NEXTAUTH_URL) : null;
  if (site && origin === site) return true;

  let originHost = "";
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  const host = request.headers.get("host");
  if (host && originHost === host) return true;
  const forwarded = request.headers.get("x-forwarded-host");
  const forwardedHost = forwarded ? hostOf(forwarded) : null;
  return Boolean(forwardedHost && originHost === forwardedHost);
}

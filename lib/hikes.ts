// Public hike rows from the Hikes tab. The site never creates that tab and never writes it.
// Terry and Dana edit the rows; a missing tab is an empty list, not an error that creates one.

export const HIKE_HEADERS = [
  "id",
  "stop",
  "name",
  "area",
  "link",
  "difficulty",
  "distance",
  "gain",
  "drive",
  "bestMonths",
  "dogs",
  "dogNotes",
  "accessNotes",
  "permitLink",
  "permitDeadlineNotes",
  "description",
  "status",
  "plannedDate",
  "visible",
  "permitType",
  "permitIds",
  "driveMinutes",
  "lengthMiles",
  "trailheadLat",
  "trailheadLon",
] as const;

export const PERMIT_TYPES = ["lottery", "reservation", "timed ticket", "ticket", "none"] as const;
export type PermitType = (typeof PERMIT_TYPES)[number];

export const HIKE_STATUSES = ["idea", "planned", "booked", "done"] as const;
export type HikeStatus = (typeof HIKE_STATUSES)[number];

export type Hike = {
  id: string;
  stop: string;
  name: string;
  area: string;
  link: string;
  difficulty: string;
  distance: string;
  gain: string;
  drive: string;
  bestMonths: string[];
  dogs: boolean;
  dogNotes: string;
  accessNotes: string;
  permitLink: string;
  permitDeadlineNotes: string;
  description: string;
  status: HikeStatus;
  plannedDate: string;
  permitType: PermitType | "";
  permitIds: string[];
  driveMinutes: number | null;
  lengthMiles: number | null;
  trailheadLat: number | null;
  trailheadLon: number | null;
};

// Bump this when the public JSON shape changes. Cached copies at the edge can
// keep the previous shape for up to a day, so the client must still render them.
export const HIKE_PUBLIC_VERSION = 3;

const ID = /^[a-z0-9-]{1,64}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const STRING_LIMITS = {
  stop: 80,
  area: 80,
  link: 300,
  difficulty: 20,
  distance: 80,
  gain: 80,
  drive: 40,
  dogNotes: 300,
  accessNotes: 400,
  permitLink: 300,
  permitDeadlineNotes: 500,
  description: 800,
} as const;

const text = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

const yes = (value: string) => /^(yes|true|1|y)$/i.test(value.trim());

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

/** Finite numbers stay. Missing values, NaN, and non-numbers become undefined. */
export function optionalNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** A finite number in range, including a numeric sheet cell. Anything else is null. */
function boundedNumber(value: unknown, min: number, max: number): number | null {
  const raw = typeof value === "number" ? String(value) : text(value, 20);
  if (!raw || !/^-?\d+(\.\d+)?$/.test(raw)) return null;
  const number = Number(raw);
  return Number.isFinite(number) && number >= min && number <= max ? number : null;
}

function stringList(value: unknown, maxItems: number, maxLen: number, keep: (part: string) => boolean): string[] {
  const parts = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  return parts
    .map((part) => (typeof part === "string" ? part.trim() : ""))
    .filter((part) => part.length > 0 && part.length <= maxLen && keep(part))
    .slice(0, maxItems);
}

function dogsFlag(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  return yes(text(value, 12));
}

/** Same test the Dogs OK filter uses. Blank and unknown values are not allowed. */
export function dogsAllowed(hike: { dogs?: unknown }): boolean {
  return hike.dogs === true;
}

/** An https link, or empty. Anything else is dropped so a sheet cell cannot become a javascript: link. */
export function httpsLink(value: string): string {
  if (!value) return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}

export function readHike(get: (column: string) => unknown): Hike | null {
  const id = text(get("id"), 64).toLowerCase();
  if (!ID.test(id)) return null;
  if (!yes(text(get("visible"), 12) || "yes")) return null;
  const statusRaw = text(get("status"), 20).toLowerCase();
  const status = (HIKE_STATUSES as readonly string[]).includes(statusRaw)
    ? (statusRaw as HikeStatus)
    : "idea";
  const planned = text(get("plannedDate"), 10);
  const permitRaw = text(get("permitType"), 20).toLowerCase();
  const permitType = (PERMIT_TYPES as readonly string[]).includes(permitRaw) ? (permitRaw as PermitType) : "";
  const permitIds = text(get("permitIds"), 200)
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter((part) => ID.test(part))
    .slice(0, 12);
  const months = text(get("bestMonths"), 200)
    .split(",")
    .map((part) => part.trim())
    .filter((part) => MONTH.test(part))
    .slice(0, 24);
  return {
    id,
    stop: text(get("stop"), 80),
    name: text(get("name"), 120),
    area: text(get("area"), 80),
    link: httpsLink(text(get("link"), 300)),
    difficulty: text(get("difficulty"), 20),
    distance: text(get("distance"), 80),
    gain: text(get("gain"), 80),
    drive: text(get("drive"), 40),
    bestMonths: months,
    dogs: yes(text(get("dogs"), 12)),
    dogNotes: text(get("dogNotes"), 300),
    accessNotes: text(get("accessNotes"), 400),
    permitLink: httpsLink(text(get("permitLink"), 300)),
    permitDeadlineNotes: text(get("permitDeadlineNotes"), 500),
    description: text(get("description"), 800),
    status,
    plannedDate: DAY.test(planned) || MONTH.test(planned) ? planned : "",
    permitType,
    permitIds,
    driveMinutes: boundedNumber(get("driveMinutes"), 0, 24 * 60),
    lengthMiles: boundedNumber(get("lengthMiles"), 0, 200),
    trailheadLat: boundedNumber(get("trailheadLat"), -90, 90),
    trailheadLon: boundedNumber(get("trailheadLon"), -180, 180),
  };
}

type HikeLike = {
  permitType?: unknown;
  permitIds?: unknown;
  permitLink?: unknown;
  permitDeadlineNotes?: unknown;
  status?: unknown;
};

/** A permit that has to be applied for or bought ahead of the trip. */
export function advancePermit(hike: HikeLike): boolean {
  const permitType = text(hike.permitType, 20).toLowerCase();
  if (permitType && permitType !== "none") return true;
  return stringList(hike.permitIds, 12, 64, (part) => ID.test(part.toLowerCase())).length > 0;
}

export function permitNeeded(hike: HikeLike): boolean {
  const permitType = text(hike.permitType, 20).toLowerCase();
  if (permitType && permitType !== "none") return true;
  if (stringList(hike.permitIds, 12, 64, (part) => ID.test(part.toLowerCase())).length > 0) return true;
  return Boolean(text(hike.permitLink, 300) || text(hike.permitDeadlineNotes, 500));
}

export function permitBadge(hike: HikeLike): string {
  const permitType = text(hike.permitType, 20).toLowerCase();
  if (permitType && permitType !== "none" && (PERMIT_TYPES as readonly string[]).includes(permitType)) {
    return permitType;
  }
  if (permitNeeded(hike)) return "permit";
  return "";
}

export function isPlanned(hike: HikeLike): boolean {
  const status = text(hike.status, 20).toLowerCase();
  return status === "planned" || status === "booked";
}

/**
 * One hike from the public JSON, including a cached copy from before permitIds
 * and permitType existed. Entries without a valid id and name are dropped.
 */
export function normalizeHike(value: unknown): Hike | null {
  const raw = asRecord(value);
  if (!raw) return null;
  const id = text(raw.id, 64).toLowerCase();
  const name = text(raw.name, 120);
  if (!ID.test(id) || !name) return null;

  const statusRaw = text(raw.status, 20).toLowerCase();
  const status = (HIKE_STATUSES as readonly string[]).includes(statusRaw)
    ? (statusRaw as HikeStatus)
    : "idea";
  const planned = text(raw.plannedDate, 10);
  const permitRaw = text(raw.permitType, 20).toLowerCase();
  const permitType = (PERMIT_TYPES as readonly string[]).includes(permitRaw) ? (permitRaw as PermitType) : "";

  const hike: Hike = {
    id,
    stop: "",
    name,
    area: "",
    link: "",
    difficulty: "",
    distance: "",
    gain: "",
    drive: "",
    bestMonths: stringList(raw.bestMonths, 24, 7, (part) => MONTH.test(part)),
    dogs: dogsFlag(raw.dogs),
    dogNotes: "",
    accessNotes: "",
    permitLink: "",
    permitDeadlineNotes: "",
    description: "",
    status,
    plannedDate: DAY.test(planned) || MONTH.test(planned) ? planned : "",
    permitType,
    permitIds: stringList(raw.permitIds, 12, 64, (part) => ID.test(part.toLowerCase())).map((part) => part.toLowerCase()),
    driveMinutes: boundedNumber(raw.driveMinutes, 0, 24 * 60),
    lengthMiles: boundedNumber(raw.lengthMiles, 0, 200),
    trailheadLat: boundedNumber(raw.trailheadLat, -90, 90),
    trailheadLon: boundedNumber(raw.trailheadLon, -180, 180),
  };

  for (const field of Object.keys(STRING_LIMITS) as (keyof typeof STRING_LIMITS)[]) {
    hike[field] = text(raw[field], STRING_LIMITS[field]);
  }
  hike.link = httpsLink(hike.link);
  hike.permitLink = httpsLink(hike.permitLink);

  // Later map or sort fields may be numbers. Keep finite values on the object
  // so a newer payload is not stripped, and leave NaN or missing values unset.
  const extras = hike as Hike & Record<string, unknown>;
  for (const [key, field] of Object.entries(raw)) {
    if (key in hike) continue;
    if (typeof field === "number") {
      const numeric = optionalNumber(field);
      if (numeric !== undefined) extras[key] = numeric;
    }
  }

  return hike;
}

export type PublicHikesRead = {
  hikes: Hike[];
  version: number | null;
  malformed: boolean;
};

/** Read the public list. A body that is not `{ hikes: [...] }` is an empty list. */
export function readPublicHikes(body: unknown): PublicHikesRead {
  const raw = asRecord(body);
  if (!raw || !Array.isArray(raw.hikes)) {
    return { hikes: [], version: optionalNumber(raw?.version) ?? null, malformed: true };
  }
  const hikes = raw.hikes.map(normalizeHike).filter((hike): hike is Hike => hike !== null);
  return { hikes, version: optionalNumber(raw.version) ?? null, malformed: false };
}

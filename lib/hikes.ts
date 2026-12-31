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
};

const ID = /^[a-z0-9-]{1,64}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const text = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

const yes = (value: string) => /^(yes|true|1|y)$/i.test(value.trim());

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
  };
}

export function permitNeeded(hike: Hike): boolean {
  if (hike.permitType && hike.permitType !== "none") return true;
  if (hike.permitIds.length > 0) return true;
  return Boolean(hike.permitLink || hike.permitDeadlineNotes);
}

export function permitBadge(hike: Hike): string {
  if (hike.permitType && hike.permitType !== "none") return hike.permitType;
  if (permitNeeded(hike)) return "permit";
  return "";
}

export function isPlanned(hike: Hike): boolean {
  return hike.status === "planned" || hike.status === "booked";
}

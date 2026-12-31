import type { Hike } from "@/lib/hikes";

export type HomeBase = { name: string; lat: number; lon: number };

export type SortMode = "default" | "drive" | "length";

function milesBetween(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const lat1 = toRad(aLat);
  const lat2 = toRad(bLat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function shortName(location: string): string {
  return location.split(",")[0]?.trim() || location;
}

/** Closest home base by trailhead coordinates, otherwise the hike's own stop. */
export function homeBaseFor(hike: Hike, bases: HomeBase[]): HomeBase | null {
  if (hike.trailheadLat != null && hike.trailheadLon != null && bases.length) {
    return bases.reduce((best, base) =>
      milesBetween(hike.trailheadLat!, hike.trailheadLon!, base.lat, base.lon) <
      milesBetween(hike.trailheadLat!, hike.trailheadLon!, best.lat, best.lon)
        ? base
        : best,
    );
  }
  return bases.find((base) => base.name === hike.stop) || null;
}

export function driveLabel(hike: Hike, bases: HomeBase[]): string {
  const base = homeBaseFor(hike, bases);
  const place = base ? shortName(base.name) : "";
  if (hike.driveMinutes != null && place) return `${hike.driveMinutes} min from ${place}`;
  if (hike.drive && place) return `${hike.drive} from ${place}`;
  return hike.drive;
}

function compareMissingLast(a: number | null, b: number | null): number {
  const left = typeof a === "number" && Number.isFinite(a) ? a : null;
  const right = typeof b === "number" && Number.isFinite(b) ? b : null;
  if (left == null && right == null) return 0;
  if (left == null) return 1;
  if (right == null) return -1;
  return left - right;
}

export function sortHikes(hikes: Hike[], mode: SortMode): Hike[] {
  if (mode === "default") return hikes;
  const copy = [...hikes];
  copy.sort((a, b) => compareMissingLast(mode === "drive" ? a.driveMinutes : a.lengthMiles, mode === "drive" ? b.driveMinutes : b.lengthMiles));
  return copy;
}

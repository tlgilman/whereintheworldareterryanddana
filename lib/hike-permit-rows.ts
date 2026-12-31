import { permitBadge, type Hike } from "@/lib/hikes";
import { PERMIT_WINDOWS, windowState, type PermitWindow } from "@/lib/hike-permits";

export type MonthChip = {
  month: string;
  label: string;
  state: "open" | "upcoming" | "passed" | "undated";
  detail: string;
};

export type PermitRow = {
  hikeId: string;
  hikeName: string;
  kind: string;
  permitLink: string;
  chips: MonthChip[];
  sortDate: string;
};

function monthLabel(month: string): string {
  const [year, num] = month.split("-");
  const name = new Date(Date.UTC(Number(year), Number(num) - 1, 1)).toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  return `${name} ${year}`;
}

function shortDate(day: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return "";
  const date = new Date(`${day}T00:00:00Z`);
  return date.toLocaleString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function windowsFor(hike: Hike): PermitWindow[] {
  const ids = Array.isArray(hike.permitIds) ? hike.permitIds : [];
  return PERMIT_WINDOWS.filter((window) => ids.includes(window.id) || window.hikeIds.includes(hike.id));
}

function chipFor(month: string, window: PermitWindow | undefined, today: string): MonthChip {
  if (!window) {
    return { month, label: monthLabel(month), state: "undated", detail: "No dated window" };
  }
  const state = windowState(window, today);
  if (state === "open") {
    const close = window.closes ? ` · closes ${shortDate(window.closes)}` : "";
    return { month, label: monthLabel(month), state, detail: `Open now${close}` };
  }
  if (state === "upcoming") {
    return { month, label: monthLabel(month), state, detail: `Opens ${shortDate(window.opens)}` };
  }
  if (state === "passed") {
    const missed = window.kind === "lottery";
    const when = window.closes ? ` · ${shortDate(window.closes)}` : "";
    return { month, label: monthLabel(month), state, detail: `${missed ? "Missed" : "Closed"}${when}` };
  }
  return { month, label: monthLabel(month), state: "undated", detail: "No fixed date" };
}

function actionableDate(chip: MonthChip, window: PermitWindow | undefined): string {
  if (!window) return "9999-12-31";
  if (chip.state === "upcoming") return window.opens || "9999-12-31";
  if (chip.state === "open") return window.closes || window.opens || "9999-12-31";
  return "9999-12-31";
}

/** One row per permitted hike. Window dates still come from hike-permits. */
export function permitRows(hikes: Hike[], today: string): PermitRow[] {
  const rows: PermitRow[] = [];
  for (const hike of hikes) {
    const windows = windowsFor(hike);
    const typed = Boolean(hike.permitType && hike.permitType !== "none") || (hike.permitIds || []).length > 0;
    // A note on Scout Lookout mentions Angels Landing, but that hike itself needs no permit.
    if (windows.length === 0 && !typed && !(!hike.permitType && hike.permitLink)) continue;
    const bestMonths = Array.isArray(hike.bestMonths) ? hike.bestMonths : [];
    const months = bestMonths.length
      ? bestMonths
      : [...new Set(windows.flatMap((window) => window.hikeMonths))].sort();
    const chips = months.map((month) => {
      const window = windows.find((item) => item.hikeMonths.includes(month));
      return chipFor(month, window, today);
    });
    const dates = chips.map((chip) => actionableDate(chip, windows.find((item) => item.hikeMonths.includes(chip.month))));
    rows.push({
      hikeId: hike.id,
      hikeName: hike.name,
      kind: permitBadge(hike) || windows[0]?.kind || "permit",
      permitLink: hike.permitLink || windows[0]?.link || "",
      chips,
      sortDate: dates.sort()[0] || "9999-12-31",
    });
  }
  return rows.sort((a, b) => a.sortDate.localeCompare(b.sortDate) || a.hikeName.localeCompare(b.hikeName));
}
